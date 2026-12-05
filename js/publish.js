/* GitHub publish via the Git Data API. The token only ever goes in the
   Authorization header of requests to https://api.github.com. */

const API = 'https://api.github.com';
const enc = new TextEncoder();

export class GhError extends Error {
  constructor(status, message) { super(message); this.name = 'GhError'; this.status = status; }
}

function b64(bytes) {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(s);
}

function hex(buf) {
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function gitBlobSha(bytes) {
  const header = enc.encode('blob ' + bytes.length + '\0');
  const buf = new Uint8Array(header.length + bytes.length);
  buf.set(header);
  buf.set(bytes, header.length);
  return hex(await crypto.subtle.digest('SHA-1', buf));
}

function srcOf(l) {
  const img = l.image && typeof l.image === 'object' ? l.image : l;
  return img.src || l.src || '';
}
function sigOf(l) {
  const ar = l.image && l.image.ar != null ? l.image.ar : l.ar;
  return [l.id, l.map, l.from, l.to, l.stance, l.time, l.desc, srcOf(l), ar, l.marks, l.created];
}

export function linesSig(list) {
  return JSON.stringify((list || []).map(sigOf).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)));
}

export function diffLineups(remote, local) {
  const r = new Map((remote || []).map(l => [l.id, JSON.stringify(sigOf(l))]));
  const l = new Map((local || []).map(x => [x.id, JSON.stringify(sigOf(x))]));
  let added = 0, removed = 0, changed = 0;
  for (const [id, s] of l) {
    if (!r.has(id)) added++;
    else if (r.get(id) !== s) changed++;
  }
  for (const id of r.keys()) if (!l.has(id)) removed++;
  return { added, removed, changed };
}

function ghError(r) {
  if (r.status === 401) return new GhError(401, 'GitHub rejected the token (401). Create a new fine-grained token.');
  if (r.status === 403) {
    const remaining = r.headers.get('x-ratelimit-remaining');
    if (remaining === '0') return new GhError(403, 'GitHub rate limit reached. Wait a few minutes and try again.');
    return new GhError(403, 'The token lacks Contents: read and write access for this repository, or is not allowed to push (403).');
  }
  if (r.status === 404) return new GhError(404, 'Repository or branch not found, or the token cannot see it (404). Check owner/name and branch.');
  if (r.status === 409 || r.status === 422) return new GhError(r.status, 'The branch moved while publishing (409/422). Try again.');
  if (r.status === 429) return new GhError(429, 'GitHub rate limit reached. Wait a few minutes and try again.');
  return new GhError(r.status || 0, 'GitHub API error ' + (r.status || 'network') + '.');
}

async function call(token, path, init = {}) {
  let r;
  try {
    r = await fetch(API + path, {
      ...init,
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
        ...(init.headers || {})
      }
    });
  } catch (e) {
    throw new GhError(0, 'Network error reaching api.github.com.');
  }
  return r;
}

async function apiJson(token, path, init) {
  const r = await call(token, path, init);
  if (!r.ok) throw ghError(r);
  return r.json();
}

export async function publishToGitHub(opts) {
  const { repo, branch, token, lineups, labels, images, expectedSig, allowStale, message, retry } = opts;
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo || '')) throw new GhError(0, 'Repository must look like owner/name.');
  if (!/^[A-Za-z0-9._/-]+$/.test(branch || '')) throw new GhError(0, 'Branch name looks invalid.');
  if (!token) throw new GhError(0, 'Set a fine-grained GitHub token first.');

  const head = await apiJson(token, `/repos/${repo}/git/ref/heads/${branch}`);
  const commit = await apiJson(token, `/repos/${repo}/git/commits/${head.object.sha}`);
  const baseTree = commit.tree.sha;
  const tree = await apiJson(token, `/repos/${repo}/git/trees/${baseTree}?recursive=1`);
  const treeMap = new Map((tree.tree || []).filter(x => x.type === 'blob').map(x => [x.path, x.sha]));

  let remote = [];
  const rr = await call(token, `/repos/${repo}/contents/data/lineups.json?ref=${encodeURIComponent(branch)}`,
    { headers: { Accept: 'application/vnd.github.raw' } });
  if (rr.ok) {
    try { remote = JSON.parse(await rr.text()); } catch (e) { remote = []; }
  } else if (rr.status !== 404) {
    throw ghError(rr);
  }

  const remoteSig = linesSig(remote);
  const diff = diffLineups(remote, lineups);
  if (expectedSig && remoteSig !== expectedSig && !allowStale) return { stale: true, diff };

  const entries = [];
  const lineupsBlob = await apiJson(token, `/repos/${repo}/git/blobs`, {
    method: 'POST',
    body: JSON.stringify({ content: b64(enc.encode(JSON.stringify(lineups, null, 1) + '\n')), encoding: 'base64' })
  });
  entries.push({ path: 'data/lineups.json', mode: '100644', type: 'blob', sha: lineupsBlob.sha });

  const labelsBlob = await apiJson(token, `/repos/${repo}/git/blobs`, {
    method: 'POST',
    body: JSON.stringify({ content: b64(enc.encode(JSON.stringify(labels, null, 1) + '\n')), encoding: 'base64' })
  });
  entries.push({ path: 'data/labels.json', mode: '100644', type: 'blob', sha: labelsBlob.sha });

  for (const im of images || []) {
    const bytes = new Uint8Array(await im.blob.arrayBuffer());
    const sha = await gitBlobSha(bytes);
    if (treeMap.get(im.path) === sha) continue;
    const b = await apiJson(token, `/repos/${repo}/git/blobs`, {
      method: 'POST',
      body: JSON.stringify({ content: b64(bytes), encoding: 'base64' })
    });
    entries.push({ path: im.path, mode: '100644', type: 'blob', sha: b.sha });
  }

  const localPaths = new Set((lineups || []).map(srcOf).filter(Boolean));
  const remotePaths = new Set((remote || []).map(srcOf).filter(Boolean));
  for (const p of remotePaths) {
    if (!localPaths.has(p) && !(images || []).some(i => i.path === p)) {
      entries.push({ path: p, mode: '100644', type: 'blob', sha: null });
    }
  }

  const newTree = await apiJson(token, `/repos/${repo}/git/trees`, {
    method: 'POST',
    body: JSON.stringify({ base_tree: baseTree, tree: entries })
  });
  const newCommit = await apiJson(token, `/repos/${repo}/git/commits`, {
    method: 'POST',
    body: JSON.stringify({
      message: message || ('Update lineups (' + (lineups || []).length + ' lineups, ' + (labels || []).length + ' labels)'),
      tree: newTree.sha,
      parents: [head.object.sha]
    })
  });
  const upd = await call(token, `/repos/${repo}/git/refs/heads/${branch}`, {
    method: 'PATCH',
    body: JSON.stringify({ sha: newCommit.sha, force: false })
  });
  if (!upd.ok) {
    if ((upd.status === 409 || upd.status === 422) && !retry) {
      return publishToGitHub({ ...opts, expectedSig: null, allowStale: true, retry: true });
    }
    throw ghError(upd);
  }
  return { sha: newCommit.sha, commitUrl: `https://github.com/${repo}/commit/${newCommit.sha}`, diff };
}
