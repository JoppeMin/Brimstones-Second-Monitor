/* Pure data, config and validators shared by the app and tests.html. */
const CONFIG = {
  plantR: 0.76,     /* plant icons touching = same spot (2 × 0.38) */
  mollyR: 0.62,     /* molly icons touching = same spot (2 × 0.31) */
  maxMarks: 6,      /* arrows per screenshot */
  imgMaxW: 1440,    /* screenshots are re-encoded to PNG at most this wide */
  fire: 'M13.5.67s.74 2.65.74 4.8c0 2.06-1.35 3.73-3.41 3.73-2.07 0-3.63-1.67-3.63-3.73l.03-.36C5.21 7.51 4 10.62 4 14c0 4.42 3.58 8 8 8s8-3.58 8-8C20 8.61 17.41 3.8 13.5.67zM11.71 19c-1.78 0-3.22-1.4-3.22-3.14 0-1.62 1.05-2.76 2.81-3.12 1.77-.36 3.6-1.21 4.62-2.58.39 1.29.59 2.65.59 4.04 0 2.65-2.15 4.8-4.8 4.8z'
};

const mapImg = {
  abyss: 'img/maps/abyss.png',
  ascent: 'img/maps/ascent.png',
  bind: 'img/maps/bind.png',
  breeze: 'img/maps/breeze.png',
  corrode: 'img/maps/corrode.png',
  fracture: 'img/maps/fracture.png',
  haven: 'img/maps/haven.png',
  icebox: 'img/maps/icebox.png',
  lotus: 'img/maps/lotus.png',
  pearl: 'img/maps/pearl.png',
  split: 'img/maps/split.png',
  summit: 'img/maps/summit.png',
  sunset: 'img/maps/sunset.png'
};

const MAPS = {};
const M = (id, name, ring) => { MAPS[id] = { name, ring }; };
M('abyss', 'Abyss', 3.65);
M('ascent', 'Ascent', 3.15);
M('bind', 'Bind', 2.65);
M('breeze', 'Breeze', 3.15);
M('corrode', 'Corrode', 3.15);
M('fracture', 'Fracture', 3.5);
M('haven', 'Haven', 3.35);
M('icebox', 'Icebox', 3.25);
M('lotus', 'Lotus', 3.25);
M('pearl', 'Pearl', 3.5);
M('split', 'Split', 3.5);
M('summit', 'Summit', 3.35);
M('sunset', 'Sunset', 3.5);

const STANCE = { walk: 'Normal', jump: 'Jump throw', crouch: 'Crouch' };
const ID_RE = /^[a-z0-9]{1,40}$/;
const SRC_RE = /^img\/lineups\/[a-z0-9_-]{1,60}\.(png|webp)$/;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r1 = v => Math.round(v * 10) / 10;
const r4 = v => Math.round(v * 1e4) / 1e4;
const uid = (p = 'l') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function pt(p) {
  if (!Array.isArray(p) || p.length < 2) return null;
  const x = +p[0], y = +p[1];
  if (!isFinite(x) || !isFinite(y)) return null;
  return [r1(clamp(x, 0, 100)), r1(clamp(y, 0, 100))];
}
function cleanMarks(a) {
  const out = [];
  if (!Array.isArray(a)) return out;
  for (const m of a.slice(0, CONFIG.maxMarks)) {
    if (!m || typeof m !== 'object') continue;
    if (m.k === 'circle') continue; /* the circle marker was removed */
    if (m.k === 'arrow' || m.k === 'line') {
      const v = [+m.x1, +m.y1, +m.x2, +m.y2];
      if (v.every(isFinite)) {
        out.push({ k: 'arrow', x1: r4(clamp(v[0], 0, 1)), y1: r4(clamp(v[1], 0, 1)), x2: r4(clamp(v[2], 0, 1)), y2: r4(clamp(v[3], 0, 1)) });
      }
    }
  }
  return out;
}
function cleanText(s, n) {
  return String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n || 30);
}
function cleanTime(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = +v;
  return isFinite(n) && n >= 0 && n <= 30 ? Math.round(n * 100) / 100 : null;
}
function sanitizeLabel(x, strict) {
  if (!x || typeof x !== 'object') return null;
  const map = String(x.map || '');
  if (!MAPS[map]) return null;
  const text = cleanText(x.text, 24);
  if (!text) return null;
  const px = +x.x, py = +x.y;
  if (!isFinite(px) || !isFinite(py)) return null;
  const idOk = typeof x.id === 'string' && ID_RE.test(x.id);
  if (strict && !idOk) return null;
  return {
    id: idOk ? x.id : uid('g'),
    map, text,
    x: r1(clamp(px, 0, 100)),
    y: r1(clamp(py, 0, 100))
  };
}
function sanitize(x, strict) {
  if (!x || typeof x !== 'object') return null;
  const map = String(x.map || '');
  if (!MAPS[map]) return null;
  const from = pt(x.from), to = pt(x.to);
  if (!from || !to) return null;
  const idOk = typeof x.id === 'string' && ID_RE.test(x.id);
  if (strict && !idOk) return null; /* data from disk/db must have a stable id */
  const img = x.image && typeof x.image === 'object' ? x.image : x; /* DB records keep ar/src at the top level */
  const ar = +img.ar;
  const src = typeof img.src === 'string' && SRC_RE.test(img.src) ? img.src : null;
  return {
    id: idOk ? x.id : uid(),
    map,
    from, to,
    stance: STANCE[x.stance] ? x.stance : 'walk',
    time: cleanTime(x.time),
    desc: cleanText(x.desc, 160),
    ar: isFinite(ar) ? clamp(ar, 0.05, 20) : 0.5625,
    src,
    marks: cleanMarks(x.marks),
    created: isFinite(+x.created) ? +x.created : 0
  };
}


function clusters(list, field, radius) {
  const out = [];
  const sorted = list.slice().sort((a, b) => (b.created || 0) - (a.created || 0) || (a.id < b.id ? -1 : 1));
  for (const l of sorted) {
    const p = l[field];
    let best = null, bd = radius;
    for (const c of out) {
      const d = Math.hypot(c.x - p[0], c.y - p[1]);
      if (d <= bd) { bd = d; best = c; }
    }
    if (best) {
      best.items.push(l);
      best.n += 1;
      best.x += (p[0] - best.x) / best.n;
      best.y += (p[1] - best.y) / best.n;
    } else {
      out.push({ x: p[0], y: p[1], n: 1, items: [l] });
    }
  }
  return out;
}
const MAP_ORIENTATION = {
  abyss: 90, ascent: 90, bind: 0, breeze: 0, corrode: 90, fracture: 0,
  haven: 90, icebox: 270, lotus: 0, pearl: 0, split: 90, summit: 0, sunset: 0
};

function isSynthetic(l) {
  return !!(l && l.synthetic === true);
}
function persistable(list) {
  return (list || []).filter(l => !isSynthetic(l));
}
export { CONFIG, MAP_ORIENTATION, mapImg, MAPS, STANCE, ID_RE, SRC_RE, esc, clamp, r1, r4, uid, pt, cleanMarks, cleanText, cleanTime, sanitizeLabel, sanitize, clusters, isSynthetic, persistable };
