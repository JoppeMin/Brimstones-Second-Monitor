import { CONFIG, mapImg, MAPS, STANCE, ID_RE, SRC_RE, esc, clamp, r1, r4, uid, pt, cleanMarks, cleanText, cleanTime, sanitize, sanitizeLabel, clusters } from './data.js';
import { dbAll, dbPut, dbDel, dbAllLabels, dbPutLabel, dbDelLabel, metaGet, metaSet, memoryOnly, markMemoryOnly } from './storage.js';
import { publishToGitHub, linesSig } from './publish.js';

(function () {
'use strict';

/* =====================================================================
   1. CONFIG
   ===================================================================== */

/* =====================================================================
   2. HELPERS
   ===================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

function mapPoint(el, e) {
  const p = new DOMPoint(e.clientX, e.clientY);
  const q = p.matrixTransform(el.getScreenCTM().inverse());
  return [q.x, q.y];
}

let toastTimer = 0;
function toast(msg, err) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'show' + (err ? ' err' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, 3600);
}

/* =====================================================================
   3. VALIDATION — the single gate for anything coming from disk/DB
   ===================================================================== */
/* =====================================================================
   4. STATE + STORAGE (IndexedDB; browser is the working database)
   ===================================================================== */
const S = { map: 'ascent', rot: 0, hover: null, sel: null, preview: null, filter: null, labelMode: false, selLabel: null };
let LINEUPS = [], VIS = [], LABELS = [], dirty = false;
let plantCache = [], mollyCache = [];
let OWNER = false;
let publishedSig = '';
const GH = { repo: 'JoppeMin/Brimstones-Second-Monitor', branch: 'main', token: '', remember: false };
let ghAllowStale = false;
let siteHandle = null;
const byId = new Map(), labelsById = new Map();
const urlCache = new Map();
const shotImgs = new Map();
const SHOT_CACHE_MAX = 24;
let detailToken = 0, panelToken = 0;
let shotKey = null;
let lastPanel = { src: '', w: 0, h: 0, rev: 0 };
let lastDetail = { src: '', u: -1, v: -1, w: 0, h: 0, rev: 0 };
let hoverTimer = 0;

function addRecord(rec) {
  if (!rec || byId.has(rec.id)) return;
  LINEUPS.push(rec);
  byId.set(rec.id, rec);
}
function sortLineups() {
  LINEUPS.sort((a, b) => (b.created || 0) - (a.created || 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
function addLabel(l) {
  if (!l || labelsById.has(l.id)) return;
  LABELS.push(l);
  labelsById.set(l.id, l);
}
function labelsFor(map) {
  return LABELS.filter(l => l.map === map);
}
function exportLabels() {
  return LABELS.slice().sort((a, b) => a.map.localeCompare(b.map) || a.text.localeCompare(b.text));
}
function imgUrl(l) {
  if (l.blob) {
    let u = urlCache.get(l.id);
    if (!u) { u = URL.createObjectURL(l.blob); urlCache.set(l.id, u); }
    return u;
  }
  return l.src || '';
}
function dropUrl(id) {
  const u = urlCache.get(id);
  if (u) { URL.revokeObjectURL(u); urlCache.delete(id); shotImgs.delete(u); }
}
/* decode each screenshot once; panel and detail share the image */
function touchShot(src) {
  const r = shotImgs.get(src);
  if (!r) return;
  shotImgs.delete(src);
  shotImgs.set(src, r);
}
function evictShots() {
  if (shotImgs.size <= SHOT_CACHE_MAX) return;
  for (const [k, r] of shotImgs) {
    if (shotImgs.size <= SHOT_CACHE_MAX) break;
    if (r.ok || r.err) shotImgs.delete(k);
  }
}
function getShotImg(src, cb) {
  const rec = shotImgs.get(src);
  if (rec) {
    touchShot(src);
    if (rec.ok) { cb(rec.img); return; }
    if (rec.err) { cb(null); return; }
    rec.cbs.push(cb);
    return;
  }
  const img = new Image();
  const r = { img, ok: false, err: false, done: false, cbs: [cb] };
  shotImgs.set(src, r);
  evictShots();
  const finish = ok => {
    if (r.done) return;
    r.done = true; r.ok = ok; r.err = !ok;
    const list = r.cbs.splice(0);
    list.forEach(f => f(ok ? img : null));
  };
  img.onload = () => {
    if (img.decode) img.decode().then(() => finish(true), () => finish(true));
    else finish(true);
  };
  img.onerror = () => finish(false);
  img.src = src;
}
function sync() {
  VIS = LINEUPS.filter(l => l.map === S.map);
  plantCache = clusters(VIS, 'to', CONFIG.plantR);
  mollyCache = clusters(VIS, 'from', CONFIG.mollyR);
  const valid = f => {
    if (!f) return false;
    const cache = f.kind === 'plant' ? plantCache : mollyCache;
    return cache.some(c => c.items.some(l => l.id === f.id));
  };
  if (S.filter && !valid(S.filter)) S.filter = null;
  const ids = new Set(VIS.map(l => l.id));
  if (S.preview && !ids.has(S.preview)) S.preview = null;
  if (S.sel && !ids.has(S.sel)) S.sel = null;
  if (S.hover && !ids.has(S.hover)) S.hover = null;
  if (!S.preview) {
    const list = shownList();
    if (list[0]) S.preview = list[0].id;
  }
}
const preview = () => byId.get(S.preview) || null;
function activeFilter() {
  const f = S.filter;
  if (!f) return null;
  const cache = f.kind === 'plant' ? plantCache : mollyCache;
  const cluster = cache.find(c => c.items.some(l => l.id === f.id));
  return cluster ? { kind: f.kind, id: f.id, cluster } : null;
}
function shownList() {
  const a = activeFilter();
  return a ? a.cluster.items : VIS;
}

/* =====================================================================
   5. MAP VIEW
   ===================================================================== */
const VB = { x: 0, y: 0, w: 100 };

function base(id) {
  const src = mapImg[id];
  return '<rect width="100" height="100" fill="#141b22"/>' +
    (src ? '<image href="' + esc(src) + '" width="100" height="100" preserveAspectRatio="none"/>' : '');
}
function gridSvg() {
  let h = '<g class="grid">';
  for (let i = 10; i < 100; i += 10) {
    h += '<line x1="' + i + '" y1="0" x2="' + i + '" y2="100"/>';
    h += '<line x1="0" y1="' + i + '" x2="100" y2="' + i + '"/>';
  }
  return h + '</g>';
}
function lineHtml(l) {
  const a = l.from, b = l.to;
  const xy = 'x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '"';
  return '<g class="ln ' + l.stance + '" data-l="' + esc(l.id) + '">' +
    '<line class="vis" ' + xy + '/>' +
    '<line class="hit" ' + xy + '/>' +
    '</g>';
}
function spotHtml(c, kind, i) {
  const anti = S.rot ? ' transform="rotate(' + (-S.rot) + ' 0.9 -0.7)"' : '';
  const n = c.n > 1 ? '<text class="cnt" x="0.9" y="-0.7"' + anti + '>' + c.n + '</text>' : '';
  const shape = kind === 'plant'
    ? '<path class="dot" d="M0 -0.38 L0.38 0 L0 0.38 L-0.38 0 Z"/>'
    : '<circle class="dot" r="0.31"/>';
  const label = (kind === 'plant' ? 'Plant spot' : 'Molly spot') + ' · ' + c.n + ' lineup' + (c.n === 1 ? '' : 's');
  return '<g class="spot ' + kind + '" role="img" aria-label="' + esc(label) + '" data-kind="' + kind + '" data-ci="' + i + '" transform="translate(' + c.x + ' ' + c.y + ')">' +
    shape + n + '<circle class="hit" r="3.2"/></g>';
}
function labelHtml(l) {
  const w = Math.max(7, l.text.length * 1.4 + 3);
  const cls = 'lab' + (S.labelMode ? ' edit' : '') + (S.selLabel === l.id ? ' sel' : '');
  const anti = S.rot ? ' transform="rotate(' + (-S.rot) + ')"' : '';
  return '<g class="' + cls + '" data-lb="' + esc(l.id) + '" transform="translate(' + l.x + ' ' + l.y + ')">' +
    '<rect class="lbhit" x="' + (-w / 2).toFixed(1) + '" y="-2" width="' + w.toFixed(1) + '" height="4"' + anti + '/>' +
    '<text class="labtext" y="0"' + anti + '>' + esc(l.text) + '</text>' +
    '</g>';
}
function labelText(l) {
  const anti = S.rot ? ' transform="rotate(' + (-S.rot) + ' ' + l.x + ' ' + l.y + ')"' : '';
  return '<text class="labtext" x="' + l.x + '" y="' + l.y + '"' + anti + '>' + esc(l.text) + '</text>';
}


function applyVB() {
  VB.x = clamp(VB.x, 0, 100 - VB.w);
  VB.y = clamp(VB.y, 0, 100 - VB.w);
  $('#map').setAttribute('viewBox', VB.x + ' ' + VB.y + ' ' + VB.w + ' ' + VB.w);
  $('#rz').style.visibility = VB.w < 99.9 ? 'visible' : 'hidden';
}
function resetVB() { VB.x = 0; VB.y = 0; VB.w = 100; applyVB(); }
function invRot(p) {
  if (!S.rot) return p;
  const a = (-S.rot) * Math.PI / 180;
  const dx = p[0] - 50, dy = p[1] - 50;
  return [50 + dx * Math.cos(a) - dy * Math.sin(a), 50 + dx * Math.sin(a) + dy * Math.cos(a)];
}
function setRot(delta) {
  S.rot = ((S.rot + delta) % 360 + 360) % 360;
  try { localStorage.setItem('bs_rot', String(S.rot)); } catch (e) { /* ignore */ }
  drawMap();
  if (location.hash === '#add') drawForm();
}

function drawMap() {
  let h = '<g class="maproot" transform="rotate(' + S.rot + ' 50 50)">';
  h += base(S.map);
  h += '<g class="focus"></g>';
  h += '<g class="lines">' + VIS.map(lineHtml).join('') + '</g>';
  h += '<g class="mollys">' + mollyCache.map((c, i) => spotHtml(c, 'molly', i)).join('') + '</g>';
  h += '<g class="plants">' + plantCache.map((c, i) => spotHtml(c, 'plant', i)).join('') + '</g>';
  const labs = labelsFor(S.map);
  if (labs.length) h += '<g class="labels">' + labs.map(labelHtml).join('') + '</g>';
  h += '</g>';
  $('#map').innerHTML = h;
  applyVB();
  applyFilter();
  paint();
}

/* =====================================================================
   6. SIDE PANEL
   ===================================================================== */
function marksSvg(marks, ar) {
  const H = 1000 * ar;
  return marks.map(m => {
    const x1 = m.x1 * 1000, y1 = m.y1 * H, x2 = m.x2 * 1000, y2 = m.y2 * H;
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const ah = Math.min(9, len * 0.17);
    const bx = x2 - ux * ah, by = y2 - uy * ah;
    const px = -uy * ah * 0.36, py = ux * ah * 0.36;
    return '<g class="mk"><line class="halo" x1="' + x1 + '" y1="' + y1 + '" x2="' + bx + '" y2="' + by + '"/>' +
      '<line class="ln" x1="' + x1 + '" y1="' + y1 + '" x2="' + bx + '" y2="' + by + '"/>' +
      '<path class="arrow" d="M' + x2 + ' ' + y2 + ' L' + (bx + px) + ' ' + (by + py) + ' L' + (bx - px) + ' ' + (by - py) + ' Z"/></g>';
  }).join('');
}
function metaHtml(l) {
  const badges = ['walk', 'jump', 'crouch'].map(k => {
    const cur = l.stance === k;
    const cls = 'badge ' + k + (cur ? '' : ' ghost');
    if (OWNER) {
      return '<button class="' + cls + '" data-stance="' + k + '" aria-pressed="' + cur + '">' + STANCE[k] + '</button>';
    }
    return '<span class="' + cls + '">' + STANCE[k] + '</span>';
  }).join('');
  return '<div class="stancebadges">' + badges + '</div>' +
    '<span class="grow"></span>' +
    (OWNER
      ? '<button class="btn sm" data-edit>Edit</button>' +
        '<button class="btn sm ghost" data-del>Delete</button>'
      : '');
}
function drawShot() {
  const l = preview();
  const key = l ? [l.id, l.ar, l.stance, l.time, l.desc, l.rev || 0, l.src || '', OWNER ? 1 : 0,
    (l.marks || []).map(m => [m.x1, m.y1, m.x2, m.y2].join(',')).join(';')].join('|') : '';
  if (key === shotKey) return;
  shotKey = key;
  const cv = $('#shotCv'), mk = $('#shotMk'), empty = $('#shotEmpty'), tm = $('#shotTime');
  const dsc = $('#shotDesc');
  if (!l) {
    cv.hidden = true;
    mk.hidden = true;
    tm.hidden = true;
    dsc.hidden = true;
    empty.hidden = false;
    $('#detailBar').hidden = true;
    lastPanel = { src: '', w: 0, h: 0, rev: 0 };
    lastDetail = { src: '', u: -1, v: -1, w: 0, h: 0, rev: 0 };
    empty.innerHTML = VIS.length
      ? '<div><b>Hover a line</b> on the map to see its reference shot.</div>'
      : '<div><b>No lineups on ' + esc(MAPS[S.map].name) + ' yet.</b><br><br><button class="btn primary sm" data-add>+ Add one</button></div>';
    $('#pmeta').innerHTML = '';
    return;
  }
  empty.hidden = true;
  mk.hidden = false;
  mk.setAttribute('viewBox', '0 0 1000 ' + (1000 * l.ar).toFixed(2));
  mk.innerHTML = marksSvg(l.marks, l.ar);
  if (l.time != null) { tm.textContent = l.time + 's'; tm.hidden = false; }
  else tm.hidden = true;
  if (l.desc) { dsc.textContent = l.desc; dsc.hidden = false; }
  else dsc.hidden = true;
  $('#pmeta').innerHTML = metaHtml(l);
  drawDetail(l);
  drawPanelImage(l);
}
/* draw the screenshot into a canvas so switching previews doesn't re-decode an <img> */
function drawPanelImage(l) {
  const box = $('#shotbox'), cv = $('#shotCv');
  const src = imgUrl(l);
  if (!src) { cv.hidden = true; lastPanel.src = ''; return; }
  const cw = box.clientWidth, ch = box.clientHeight;
  if (!cw || !ch) return;
  const rev = l.rev || 0;
  if (lastPanel.src === src && lastPanel.w === cw && lastPanel.h === ch && lastPanel.rev === rev) return;
  const token = ++panelToken;
  cv.hidden = false;
  getShotImg(src, img => {
    if (token !== panelToken) return;
    if (!img) { cv.hidden = true; lastPanel.src = ''; return; }
    if (!cv.getContext) { lastPanel.src = ''; return; }
    const ctx = cv.getContext('2d');
    if (!ctx) { lastPanel.src = ''; return; }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.max(1, Math.round(cw * dpr)), H = Math.max(1, Math.round(ch * dpr));
    if (cv.width !== W) cv.width = W;
    if (cv.height !== H) cv.height = H;
    const s = Math.min(cw / img.naturalWidth, ch / img.naturalHeight);
    const dw = img.naturalWidth * s, dh = img.naturalHeight * s;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(img, Math.round((cw - dw) / 2 * dpr), Math.round((ch - dh) / 2 * dpr),
      Math.round(dw * dpr), Math.round(dh * dpr));
    lastPanel = { src, w: cw, h: ch, rev };
  });
}
function drawDetail(l) {
  const bar = $('#detailBar'), box = $('#detail'), cv = $('#detailCv');
  const arrow = l && (l.marks || []).find(m => m.k === 'arrow');
  if (!arrow) { bar.hidden = true; lastDetail.src = ''; return; }
  bar.hidden = false;
  const u = clamp(+arrow.x2, 0, 1), v = clamp(+arrow.y2, 0, 1);
  const src = imgUrl(l);
  if (!src) { bar.hidden = true; lastDetail.src = ''; return; }
  const cw = box.clientWidth, ch = box.clientHeight;
  if (!cw || !ch) return;
  const rev = l.rev || 0;
  if (lastDetail.src === src && lastDetail.u === u && lastDetail.v === v &&
      lastDetail.w === cw && lastDetail.h === ch && lastDetail.rev === rev) return;
  const token = ++detailToken;
  getShotImg(src, img => {
    if (token !== detailToken) return;
    if (!img) { bar.hidden = true; lastDetail.src = ''; return; }
    const iw = img.naturalWidth, ih = img.naturalHeight;
    if (!iw || !ih || !cv.getContext) { lastDetail.src = ''; return; }
    const ctx = cv.getContext('2d');
    if (!ctx) { lastDetail.src = ''; return; }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.max(1, Math.round(cw * dpr)), H = Math.max(1, Math.round(ch * dpr));
    if (cv.width !== W) cv.width = W;
    if (cv.height !== H) cv.height = H;
    let sw = iw / 10;
    let sh = sw * (ch / cw);
    if (sh > ih) { sh = ih; sw = sh * (cw / ch); }
    if (sw > iw) { sw = iw; sh = sw * (ch / cw); }
    const sx = clamp(u * iw - sw / 2, 0, Math.max(0, iw - sw));
    const sy = clamp(v * ih - sh / 2, 0, Math.max(0, ih - sh));
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
    lastDetail = { src, u, v, w: cw, h: ch, rev };
  });
}
function focusSvg(l) {
  const xy = 'x1="' + l.from[0] + '" y1="' + l.from[1] + '" x2="' + l.to[0] + '" y2="' + l.to[1] + '"';
  const r = MAPS[S.map].ring || 4.5;
  return '<circle class="ring on" cx="' + l.to[0] + '" cy="' + l.to[1] + '" r="' + r + '"/>' +
    '<line class="focushalo" ' + xy + '/>';
}
function paint() {
  const act = S.hover || S.sel;
  $$('#map .ln').forEach(g => {
    g.classList.toggle('on', g.dataset.l === act);
    g.classList.toggle('pin', g.dataset.l === S.sel);
  });
  const fg = $('#map .focus');
  if (fg) {
    const id = S.sel || S.hover;
    const fl = id ? byId.get(id) : null;
    const want = fl ? id : '';
    if (fg.dataset.for !== want) {
      fg.dataset.for = want;
      fg.innerHTML = fl ? focusSvg(fl) : '';
    }
  }
  $$('#map .labels').forEach(g => g.classList.toggle('faint', !!S.hover));
}
function spotCluster(kind, ci) {
  return (kind === 'plant' ? plantCache : mollyCache)[ci] || null;
}
function applyFilter() {
  const a = activeFilter();
  const hot = a ? new Set(a.cluster.items.map(l => l.id)) : null;
  const locked = !!a && !!a.clicked;
  $$('#map .ln').forEach(g => {
    const isPin = g.dataset.l === S.sel;
    const on = !!hot && hot.has(g.dataset.l);
    g.classList.toggle('hot', on);
    g.classList.toggle('dim', !!hot && !on && !isPin);
    g.classList.toggle('hide', !!hot && !on && locked && !isPin);
  });
  $$('#map .spot').forEach(g => {
    const kind = g.dataset.kind;
    const c = spotCluster(kind, +g.dataset.ci);
    const sel = !!a && !!c && a.kind === kind && c === a.cluster;
    g.classList.toggle('sel', sel);
    g.classList.toggle('dim', !!a && !sel && locked);
  });
  const fb = $('#filterBar');
  fb.hidden = !a;
  if (a) {
    const n = a.cluster.items.length;
    $('#filterText').textContent = n + ' lineup' + (n === 1 ? '' : 's') +
      (a.kind === 'plant' ? ' landing here' : ' throwing from here');
  }
}
function spotEnter(kind, ci) {
  if (S.labelMode) return;
  if (S.filter && S.filter.clicked) return; /* keep a clicked endpoint filter until Show all or another click */
  clearTimeout(hoverTimer);
  const c = spotCluster(kind, ci);
  if (!c) return;
  const id = c.items[0].id;
  const same = S.filter && S.filter.kind === kind && S.filter.id === id;
  if (!same) S.filter = { kind, id, clicked: false };
  if (!S.sel && !c.items.some(l => l.id === S.preview)) S.preview = id;
  applyFilter();
  drawShot();
}
function toggleSpot(kind, ci) {
  if (S.labelMode) return;
  clearTimeout(hoverTimer);
  const c = spotCluster(kind, ci);
  if (!c) return;
  const id = c.items[0].id;
  const same = S.filter && S.filter.kind === kind && S.filter.id === id;
  if (same) {
    if (S.filter.clicked) S.filter = null;
    else S.filter.clicked = true;
  } else {
    S.filter = { kind, id, clicked: true };
  }
  if (S.filter) {
    const connected = c.items.some(l => l.id === S.sel);
    if (!connected) { S.sel = null; S.preview = id; }
    else if (S.sel) S.preview = S.sel;
  }
  applyFilter();
  paint();
  drawShot();
  drawHeader();
  hideHint();
}
function clearFilter() {
  if (!S.filter) return;
  clearTimeout(hoverTimer);
  S.filter = null;
  applyFilter();
  drawShot();
  drawHeader();
}
function hover(id) {
  if (S.labelMode) return;
  const a = activeFilter();
  if (a && !a.cluster.items.some(l => l.id === id)) {
    S.filter = null;
    applyFilter();
  }
  S.hover = id || null;
  const pinned = !!S.sel;
  clearTimeout(hoverTimer);
  if (id && !pinned) {
    const want = id;
    hoverTimer = setTimeout(() => {
      if (S.hover === want && !S.sel) { S.preview = want; drawShot(); }
    }, 80);
  }
  paint();
}
function select(id) {
  clearTimeout(hoverTimer);
  S.sel = id || null;
  if (id) S.preview = id;
  paint();
  drawShot();
}
function drawHeader() {
  $('#count').textContent = VIS.length ? VIS.length + ' lineup' + (VIS.length === 1 ? '' : 's') : '';
  syncMapStrip();
  $('#lblBtn').classList.toggle('on', S.labelMode);
  $('#lblBtn').setAttribute('aria-pressed', String(S.labelMode));
  $('#labelBar').hidden = !S.labelMode;
  $('#mapbox').classList.toggle('labelmode', S.labelMode);
  $('#labelDel').disabled = !S.selLabel;
  $('#saveBtn').classList.toggle('dirty', dirty);
}
function renderAll() {
  sync();
  drawMap();
  drawShot();
  drawHeader();
}

/* =====================================================================
   7. ROUTING / HEADER
   ===================================================================== */
function buildMaps() {
  const opts = Object.keys(MAPS).map(id => '<option value="' + id + '">' + esc(MAPS[id].name) + '</option>').join('');
  $('#fMap').innerHTML = opts;
  $('#mapStrip').innerHTML = Object.keys(MAPS).map(id =>
    '<button data-map="' + id + '" aria-pressed="false">' + esc(MAPS[id].name) + '</button>'
  ).join('');
}
function syncMapStrip() {
  $$('#mapStrip [data-map]').forEach(b => {
    const on = b.dataset.map === S.map;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
}
function setMap(id) {
  if (!MAPS[id] || id === S.map) return;
  S.map = id;
  S.hover = null; S.sel = null; S.preview = null;
  S.filter = null; S.selLabel = null;
  resetVB();
  renderAll();
  preload();
  try { localStorage.setItem('bs_map', id); } catch (e) { /* ignore */ }
}
function route() {
  const add = location.hash === '#add';
  if (add && !OWNER) { location.hash = ''; return; }
  $('#addview').hidden = !add;
  $('#app').hidden = add;
  $('#mapStrip').hidden = add;
  if (add) {
    $('#fMap').value = F.map;
    $('#addTitle').textContent = F.editId ? 'Edit lineup' : 'Add lineup';
    $('#fSave').textContent = F.editId ? 'Update lineup' : 'Save lineup';
    renderFStance();
    drawForm();
    renderFShot();
    syncAddUI();
  }
}
function openAdd() {
  if (!OWNER) return;
  resetEditor(S.map);
  location.hash = 'add';
}
function openEdit(l) {
  if (!OWNER || !l) return;
  if (F.url && (F.file || F.blob)) URL.revokeObjectURL(F.url);
  F.editId = l.id;
  F.map = l.map;
  F.stance = l.stance;
  F.from = l.from ? l.from.slice() : null;
  F.to = l.to ? l.to.slice() : null;
  F.marks = (l.marks || []).map(m => ({ ...m }));
  F.ar = l.ar || 0.5625;
  F.file = null;
  F.blob = l.blob || null;
  F.src = l.src || null;
  F.url = l.blob ? URL.createObjectURL(l.blob) : (l.src || null);
  $('#fFile').value = '';
  $('#fMap').value = F.map;
  $('#fTime').value = l.time != null ? String(l.time) : '';
  $('#fDesc').value = l.desc || '';
  $('#fMsg').textContent = '';
  $('#addTitle').textContent = 'Edit lineup';
  $('#addPill').textContent = 'Editing an existing lineup';
  $('#fSave').textContent = 'Update lineup';
  renderFStance();
  drawForm();
  renderFShot();
  renderMarks();
  syncAddUI();
  location.hash = 'add';
}

/* map labels: type a text, then click the map (owner only, local to this browser) */
function toggleLabels(force) {
  if (!OWNER) return;
  S.labelMode = force === undefined ? !S.labelMode : !!force;
  if (!S.labelMode) S.selLabel = null;
  S.hover = null;
  S.sel = null;
  if (S.labelMode) S.filter = null;
  drawMap();
  drawHeader();
  updateLabelBar();
  if (S.labelMode) $('#labelText').focus();
}
function updateLabelBar() {
  $('#labelDel').disabled = !S.selLabel;
}
function applyLabelSel() {
  $$('#map [data-lb]').forEach(g => g.classList.toggle('sel', g.dataset.lb === S.selLabel));
  updateLabelBar();
}
async function placeLabel(x, y) {
  const text = cleanText($('#labelText').value, 24);
  if (!text) { $('#labelText').focus(); toast('Type a label first.', true); return; }
  const rec = { id: uid('g'), map: S.map, text, x: r1(clamp(x, 0, 100)), y: r1(clamp(y, 0, 100)), fromFile: false };
  try { await dbPutLabel(rec); } catch (e) { /* memory */ }
  addLabel(rec);
  $('#labelText').value = '';
  setDirty(true);
  try { await metaSet('dirty', true); } catch (e) { /* ignore */ }
  drawMap();
  updateLabelBar();
  toast('Label added.');
}
async function removeLabel(id) {
  const l = labelsById.get(id);
  if (!l) return;
  try { await dbDelLabel(id); } catch (e) { /* ignore */ }
  LABELS = LABELS.filter(x => x.id !== id);
  labelsById.delete(id);
  try {
    const removed = new Set((await metaGet('removedLabels')) || []);
    removed.add(id);
    await metaSet('removedLabels', Array.from(removed));
    await metaSet('dirty', true);
  } catch (e) { /* ignore */ }
  S.selLabel = null;
  setDirty(true);
  drawMap();
  updateLabelBar();
  toast('Label removed.');
}

/* =====================================================================
   8. ADD-A-LINEUP EDITOR
   ===================================================================== */
const F = { map: 'ascent', stance: 'walk', from: null, to: null, desc: '', marks: [], ar: 0.5625, file: null, blob: null, url: null, src: null, editId: null, drag: null };

function renderFStance() {
  $('#fStance').innerHTML = Object.keys(STANCE).map(k =>
    '<button class="st' + k + '" data-fstance="' + k + '" aria-pressed="' + (F.stance === k) + '">' + STANCE[k] + '</button>'
  ).join('');
}
function drawForm() {
  let h = '<g class="maproot" transform="rotate(' + S.rot + ' 50 50)">';
  h += base(F.map) + gridSvg();
  const anti = (x, y) => S.rot ? ' transform="rotate(' + (-S.rot) + ' ' + x + ' ' + y + ')"' : '';
  if (F.from && F.to) {
    h += '<line class="fline" x1="' + F.from[0] + '" y1="' + F.from[1] + '" x2="' + F.to[0] + '" y2="' + F.to[1] + '"/>';
  }
  if (F.from) {
    const lx = F.from[0], ly = Math.min(99, F.from[1] + 4.5);
    h += '<circle class="fmolly" cx="' + F.from[0] + '" cy="' + F.from[1] + '" r="0.31"/>' +
      '<text class="flbl" x="' + lx + '" y="' + ly + '"' + anti(lx, ly) + '>stand</text>';
  }
  if (F.to) {
    const lx = F.to[0], ly = Math.min(99, F.to[1] + 6);
    h += '<circle class="fplant" cx="' + F.to[0] + '" cy="' + F.to[1] + '" r="0.38"/>' +
      '<text class="flbl" x="' + lx + '" y="' + ly + '"' + anti(lx, ly) + '>land</text>';
  }
  const labs = labelsFor(F.map);
  if (labs.length) h += '<g class="labels faint">' + labs.map(labelText).join('') + '</g>';
  h += '</g>';
  $('#fSvg').innerHTML = h;
  $('#fHint').textContent = !F.from ? 'Click where you stand.' : !F.to ? 'Now click where it should land.' : 'Click again to move the stand point.';
}
function renderFShot() {
  const box = $('#fShot');
  if (!F.url) {
    box.style.aspectRatio = '';
    box.style.maxWidth = '';
    box.classList.add('empty');
    box.innerHTML = '<div class="fempty">Upload a screenshot to mark the reference point.</div>';
    return;
  }
  box.classList.remove('empty');
  box.style.aspectRatio = '1 / ' + F.ar;
  box.style.maxWidth = 'calc(62vh * ' + (1 / F.ar).toFixed(4) + ')';
  box.innerHTML = '<img src="' + esc(F.url) + '" alt="Reference screenshot" draggable="false">' +
    '<svg class="mk" viewBox="0 0 1000 ' + (1000 * F.ar).toFixed(2) + '" preserveAspectRatio="xMidYMid meet">' +
    marksSvg(F.marks, F.ar) + '</svg>';
  bindDraw();
}
function paintMarks() {
  const svg = $('#fShot svg');
  if (svg) svg.innerHTML = marksSvg(F.marks, F.ar);
}
function renderMarks() {
  $('#fMarks').innerHTML = F.marks.map((m, i) =>
    '<div class="mrow"><span>Arrow ' + (i + 1) + '</span>' +
    '<button class="icobtn" data-mdel="' + i + '" aria-label="Remove arrow">×</button></div>'
  ).join('');
}
function syncAddUI() {
  $('#fSave').disabled = !(F.from && F.to && (F.file || F.blob || F.src));
  $('#fMarkN').textContent = F.marks.length + '/' + CONFIG.maxMarks;
  $('#fUndo').disabled = !F.marks.length;
  $('#fClearMarks').disabled = !F.marks.length;
}
function bindDraw() {
  const svg = $('#fShot svg');
  if (!svg) return;
  svg.addEventListener('pointerdown', e => {
    if (F.marks.length >= CONFIG.maxMarks) return;
    e.preventDefault();
    const p = mapPoint(svg, e);
    const nx = clamp(p[0] / 1000, 0, 1), ny = clamp(p[1] / (1000 * F.ar), 0, 1);
    const m = { k: 'arrow', x1: nx, y1: ny, x2: nx, y2: ny };
    F.marks.push(m);
    F.drag = m;
    svg.setPointerCapture(e.pointerId);
    paintMarks();
  });
  svg.addEventListener('pointermove', e => {
    if (!F.drag) return;
    const p = mapPoint(svg, e);
    const nx = clamp(p[0] / 1000, 0, 1), ny = clamp(p[1] / (1000 * F.ar), 0, 1);
    F.drag.x2 = nx;
    F.drag.y2 = ny;
    paintMarks();
  });
  const end = () => {
    if (!F.drag) return;
    const m = F.drag;
    F.drag = null;
    if (Math.hypot(m.x2 - m.x1, (m.y2 - m.y1) * F.ar) < 0.012) F.marks.pop();
    paintMarks();
    renderMarks();
    syncAddUI();
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
}
function imageDims(url) {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight });
    i.onerror = rej;
    i.src = url;
  });
}
async function pickFile(file) {
  if (!file) return;
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { toast('Use a PNG, JPG or WebP screenshot.', true); return; }
  if (file.size > 25e6) { toast('That image is larger than 25 MB.', true); return; }
  if (F.url) URL.revokeObjectURL(F.url);
  F.file = file;
  F.url = URL.createObjectURL(file);
  F.src = null;
  F.blob = null;
  try {
    const d = await imageDims(F.url);
    F.ar = clamp(d.h / d.w, 0.05, 20);
  } catch (e) {
    URL.revokeObjectURL(F.url);
    F.url = null;
    F.file = null;
    renderFShot();
    toast('That image could not be read.', true);
    return;
  }
  F.marks = [];
  renderFShot();
  renderMarks();
  syncAddUI();
}
async function pasteFromClipboard() {
  try {
    if (!navigator.clipboard || !navigator.clipboard.read) throw new Error('unsupported');
    const items = await navigator.clipboard.read();
    for (const item of items) {
      const type = item.types.find(t => t.startsWith('image/'));
      if (!type) continue;
      const blob = await item.getType(type);
      const ext = type.split('/')[1] || 'png';
      pickFile(new File([blob], 'clipboard.' + ext, { type }));
      toast('Screenshot pasted.');
      return;
    }
    toast('No image found in the clipboard.', true);
  } catch (e) {
    toast('Clipboard read was blocked — press Ctrl+V instead.', true);
  }
}
function onPaste(e) {
  if (location.hash !== '#add') return;
  let file = null;
  const items = e.clipboardData && e.clipboardData.items;
  if (items) {
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.type && it.type.startsWith('image/')) { file = it.getAsFile(); if (file) break; }
    }
  }
  if (!file && e.clipboardData && e.clipboardData.files && e.clipboardData.files[0]) file = e.clipboardData.files[0];
  if (file) { e.preventDefault(); pickFile(file); toast('Screenshot pasted.'); }
}
function resetEditor(map) {
  if (F.url && (F.file || F.blob)) URL.revokeObjectURL(F.url);
  F.map = map || S.map;
  F.stance = 'walk';
  F.from = null; F.to = null; F.desc = ''; F.marks = []; F.ar = 0.5625;
  F.file = null; F.blob = null; F.url = null; F.src = null; F.editId = null; F.drag = null;
  $('#fFile').value = '';
  $('#fTime').value = '';
  $('#fDesc').value = '';
  $('#fMsg').textContent = '';
  $('#addTitle').textContent = 'Add lineup';
  $('#addPill').textContent = 'Saved in this browser';
  $('#fSave').textContent = 'Save lineup';
  $('#fMap').value = F.map;
  renderFStance();
  drawForm();
  renderFShot();
  renderMarks();
  syncAddUI();
}
function clearDraft() { resetEditor(F.map); }
function encodeImage(file, maxW) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      try {
        const sc = Math.min(1, maxW / im.naturalWidth);
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(im.naturalWidth * sc));
        c.height = Math.max(1, Math.round(im.naturalHeight * sc));
        const ctx = c.getContext('2d');
        ctx.drawImage(im, 0, 0, c.width, c.height);
        const done = b => {
          URL.revokeObjectURL(url);
          if (!b) { rej(new Error('Image encoding failed')); return; }
          res({ blob: b, ext: b.type === 'image/webp' ? 'webp' : 'png' });
        };
        if (c.toBlob) {
          c.toBlob(b => {
            if (b && b.type === 'image/webp') done(b);
            else c.toBlob(b2 => done(b2), 'image/png');
          }, 'image/webp', 0.9);
        } else done(null);
      } catch (e) { URL.revokeObjectURL(url); rej(e); }
    };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Could not read the image')); };
    im.src = url;
  });
}
async function saveForm() {
  if (!F.from || !F.to) return;
  const editing = !!F.editId;
  const old = editing ? byId.get(F.editId) : null;
  if (!editing && !F.file) return;
  if (editing && !F.file && !F.blob && !F.src) return;
  const btn = $('#fSave');
  btn.disabled = true;
  $('#fMsg').textContent = 'Saving…';
  try {
    const enc = F.file ? await encodeImage(F.file, CONFIG.imgMaxW) : null;
    const id = editing ? F.editId : uid('l');
    const rec = {
      id, map: F.map, stance: F.stance,
      from: F.from, to: F.to, ar: r4(F.ar),
      time: cleanTime($('#fTime').value),
      desc: cleanText($('#fDesc').value, 160),
      marks: cleanMarks(F.marks),
      created: old ? (old.created || Date.now()) : Date.now(),
      rev: Date.now(),
      src: enc ? ('img/lineups/' + id + '.' + enc.ext) : (F.src || null),
      blob: enc ? enc.blob : ((old && old.blob) || null),
      fromFile: old ? !!old.fromFile : false
    };
    if (!rec.blob && !rec.src) throw new Error('Add a screenshot first.');
    await dbPut(rec);
    if (editing) {
      dropUrl(id);
      const i = LINEUPS.findIndex(x => x.id === id);
      if (i >= 0) LINEUPS[i] = rec; else addRecord(rec);
      byId.set(id, rec);
    } else {
      addRecord(rec);
    }
    sortLineups();
    setDirty(true);
    try { await metaSet('dirty', true); } catch (e) { /* ignore */ }
    S.map = rec.map;
    S.preview = rec.id;
    S.sel = rec.id;
    S.hover = null;
    S.filter = null;
    clearDraft();
    location.hash = '';
    renderAll();
    preload();
    toast(editing ? 'Lineup updated. Use “Save to site” to publish the change.' : 'Lineup saved. Use “Save to site” to publish it.');
  } catch (e) {
    $('#fMsg').textContent = 'Could not save: ' + ((e && e.message) || 'error');
    btn.disabled = false;
  }
}

/* =====================================================================
   9. SAVE TO SITE (File System Access API) + ZIP FALLBACK
   ===================================================================== */
function setDirty(v) {
  dirty = !!v;
  $('#saveBtn').classList.toggle('dirty', dirty);
}
function exportEntries() {
  return LINEUPS.map(l => ({
    id: l.id, map: l.map,
    from: l.from, to: l.to, stance: l.stance, time: l.time, created: l.created || 0,
    desc: l.desc || '',
    image: { src: l.src || ('img/lineups/' + l.id + '.png'), ar: l.ar },
    marks: l.marks
  })).sort((a, b) => a.map.localeCompare(b.map) || (a.created - b.created));
}
async function writeFile(dir, name, blob) {
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(blob);
  await w.close();
}
async function optimizeImages() {
  if (!OWNER) return;
  const btn = $('#optImgs');
  if (btn) btn.disabled = true;
  let done = 0, skipped = 0, failed = 0;
  toast('Optimizing screenshots…');
  for (const l of LINEUPS.slice()) {
    if (l.src && /\.webp$/.test(l.src)) { skipped++; continue; }
    try {
      let blob = l.blob;
      if (!blob && l.src) {
        const r = await fetch(l.src);
        if (!r.ok) throw new Error('fetch');
        blob = await r.blob();
      }
      if (!blob) { failed++; continue; }
      const enc = await encodeImage(blob, CONFIG.imgMaxW);
      if (enc.ext !== 'webp') throw new Error('webp unsupported');
      dropUrl(l.id);
      l.blob = enc.blob;
      l.src = 'img/lineups/' + l.id + '.webp';
      l.rev = Date.now();
      try { await dbPut(l); } catch (e) { /* ignore */ }
      done++;
    } catch (e) { failed++; }
  }
  if (done) {
    setDirty(true);
    try { await metaSet('dirty', true); } catch (e) { /* ignore */ }
    drawShot();
  }
  if (btn) btn.disabled = false;
  toast('Optimized ' + done + ' screenshot' + (done === 1 ? '' : 's') +
    (skipped ? ', ' + skipped + ' already WebP' : '') +
    (failed ? ', ' + failed + ' failed' : '') + '. Use Save to site to write them.');
}
function ghSetStatus(msg, err) {
  const el = $('#ghStatus');
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle('err', !!err);
}
function ghStore() {
  try {
    sessionStorage.removeItem('bs_gh_token');
    localStorage.removeItem('bs_gh_token');
    if (GH.token) {
      if (GH.remember) localStorage.setItem('bs_gh_token', GH.token);
      else sessionStorage.setItem('bs_gh_token', GH.token);
    }
  } catch (e) { /* ignore */ }
}
function ghStatus() {
  const el = $('#ghStatus');
  if (!el) return;
  el.classList.remove('err');
  el.textContent = GH.token
    ? (GH.remember ? 'Token set (remembered on this device).' : 'Token set for this session.')
    : 'No token set.';
  const b = $('#ghPublish');
  if (b) b.disabled = !GH.token || !OWNER;
}
function ghLoad() {
  try {
    GH.repo = localStorage.getItem('bs_gh_repo') || GH.repo;
    GH.branch = localStorage.getItem('bs_gh_branch') || GH.branch;
    GH.token = sessionStorage.getItem('bs_gh_token') || localStorage.getItem('bs_gh_token') || '';
    GH.remember = !!localStorage.getItem('bs_gh_token');
  } catch (e) { /* ignore */ }
  const r = $('#ghRepo'), b = $('#ghBranch'), rem = $('#ghRemember'), tok = $('#ghToken');
  if (r) r.value = GH.repo;
  if (b) b.value = GH.branch;
  if (rem) rem.checked = GH.remember;
  if (tok) tok.value = '';
  ghStatus();
}
function openGh() {
  if (!OWNER) return;
  closeMenu();
  ghAllowStale = false;
  const b = $('#ghPublish');
  if (b) b.textContent = 'Publish';
  $('#ghDiff').hidden = true;
  ghLoad();
  $('#ghDlg').hidden = false;
  const r = $('#ghRepo');
  if (r) r.focus();
}
function closeGh() {
  const d = $('#ghDlg');
  if (d) d.hidden = true;
}
async function doPublish() {
  if (!OWNER) return;
  const repo = ($('#ghRepo').value || '').trim();
  const branch = ($('#ghBranch').value || '').trim();
  const btn = $('#ghPublish');
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) { ghSetStatus('Repository must look like owner/name.', true); return; }
  if (!/^[A-Za-z0-9._/-]+$/.test(branch)) { ghSetStatus('Branch name looks invalid.', true); return; }
  if (!GH.token) { ghSetStatus('Set a fine-grained token first.', true); return; }
  GH.repo = repo;
  GH.branch = branch;
  try { localStorage.setItem('bs_gh_repo', repo); localStorage.setItem('bs_gh_branch', branch); } catch (e) { /* ignore */ }
  if (btn) btn.disabled = true;
  try {
    const images = LINEUPS.filter(l => l.blob).map(l => ({
      path: l.src || ('img/lineups/' + l.id + '.png'),
      blob: l.blob
    }));
    const res = await publishToGitHub({
      repo, branch, token: GH.token,
      lineups: exportEntries(), labels: exportLabels(), images,
      expectedSig: publishedSig, allowStale: ghAllowStale,
      message: 'Update lineups (' + LINEUPS.length + ' lineups, ' + LABELS.length + ' labels)'
    });
    if (res.stale) {
      ghAllowStale = true;
      const d = res.diff;
      const box = $('#ghDiff');
      box.hidden = false;
      box.textContent = 'The remote branch changed since this page loaded. Local changes: +' + d.added +
        ' added, −' + d.removed + ' removed, ~' + d.changed +
        ' changed. Click Publish anyway to overwrite the remote with this local version.';
      if (btn) btn.textContent = 'Publish anyway';
      ghSetStatus('Review the remote change, then confirm.', true);
      return;
    }
    publishedSig = linesSig(exportEntries());
    ghAllowStale = false;
    $('#ghDiff').hidden = true;
    if (btn) btn.textContent = 'Publish';
    const st = $('#ghStatus');
    st.classList.remove('err');
    st.innerHTML = 'Published. <a href="' + esc(res.commitUrl) + '" target="_blank" rel="noopener">View commit</a>. GitHub Pages usually redeploys in about a minute.';
    setDirty(false);
    try { await metaSet('dirty', false); } catch (e) { /* ignore */ }
    toast('Published to GitHub. Pages deploys in about a minute.');
  } catch (e) {
    ghSetStatus(e && e.message ? e.message : 'Publish failed.', true);
    toast('Publish failed: ' + ((e && e.message) || 'error'), true);
  } finally {
    if (btn) btn.disabled = !GH.token || !OWNER;
  }
}

async function saveToSite() {
  if (!('showDirectoryPicker' in window)) return downloadBundle();
  const btn = $('#saveBtn');
  btn.disabled = true;
  try {
    let handle = siteHandle;
    if (handle) {
      let perm = 'denied';
      try { perm = await handle.queryPermission({ mode: 'readwrite' }); } catch (e) { /* ignore */ }
      if (perm !== 'granted') {
        try { perm = await handle.requestPermission({ mode: 'readwrite' }); } catch (e) { /* ignore */ }
      }
      if (perm !== 'granted') handle = null;
    }
    if (!handle) {
      try {
        handle = await window.showDirectoryPicker({ id: 'brimstone-site', mode: 'readwrite' });
      } catch (e) {
        if (e && e.name === 'AbortError') { toast('Save cancelled.'); return; }
        toast('Save failed: ' + ((e && e.name) || '') + ' ' + ((e && e.message) || 'could not open the folder picker'), true);
        return;
      }
      siteHandle = handle;
      try { await metaSet('dir', handle); } catch (e) { /* ignore */ }
    }
    const dataDir = await handle.getDirectoryHandle('data', { create: true });
    const imgDir = await handle.getDirectoryHandle('img', { create: true });
    const lineDir = await imgDir.getDirectoryHandle('lineups', { create: true });
    let imgs = 0, failed = 0;
    for (const l of LINEUPS) {
      if (!l.blob) continue;
      const name = l.src ? l.src.split('/').pop() : (l.id + '.png');
      try {
        await writeFile(lineDir, name, l.blob);
        imgs += 1;
        if (name.endsWith('.webp')) { try { await lineDir.removeEntry(l.id + '.png'); } catch (e) { /* no old png */ } }
      } catch (e) { failed += 1; }
    }
    const json = JSON.stringify(exportEntries(), null, 1) + '\n';
    await writeFile(dataDir, 'lineups.json', new Blob([json], { type: 'application/json' }));
    const ljson = JSON.stringify(exportLabels(), null, 1) + '\n';
    await writeFile(dataDir, 'labels.json', new Blob([ljson], { type: 'application/json' }));
    setDirty(false);
    try {
      await metaSet('dirty', false);
      await metaSet('removed', []);
      await metaSet('removedLabels', []);
    } catch (e) { /* metadata is not worth failing the save over */ }
    for (const l of LINEUPS) { l.fromFile = true; try { await dbPut(l); } catch (e) { /* ignore */ } }
    for (const l of LABELS) { l.fromFile = true; try { await dbPutLabel(l); } catch (e) { /* ignore */ } }
    toast('Saved ' + LINEUPS.length + ' lineup' + (LINEUPS.length === 1 ? '' : 's') + ', ' +
      LABELS.length + ' label' + (LABELS.length === 1 ? '' : 's') +
      (imgs ? ' and ' + imgs + ' image' + (imgs === 1 ? '' : 's') : '') +
      (failed ? ' (' + failed + ' image' + (failed === 1 ? '' : 's') + ' could not be written)' : '') +
      '. Commit and push to publish.');
  } catch (e) {
    toast('Save failed: ' + ((e && e.name) ? e.name + ': ' : '') + ((e && e.message) || 'unknown error'), true);
  } finally {
    btn.disabled = false;
  }
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();
function crc32(u8) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
async function makeZip(files) {
  const enc = new TextEncoder();
  const parts = [], central = [];
  let offset = 0;
  const d = new Date();
  const time = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xffff;
  const date = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = new Uint8Array(await f.blob.arrayBuffer());
    const crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(6, 0x0800, true);
    lh.setUint16(8, 0, true);
    lh.setUint16(10, time, true);
    lh.setUint16(12, date, true);
    lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true);
    lh.setUint32(22, data.length, true);
    lh.setUint16(26, name.length, true);
    lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, 20, true);
    ch.setUint16(6, 20, true);
    ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, 0, true);
    ch.setUint16(12, time, true);
    ch.setUint16(14, date, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true);
    ch.setUint32(24, data.length, true);
    ch.setUint16(28, name.length, true);
    ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((n, p) => n + p.length, 0);
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(8, files.length, true);
  eocd.setUint16(10, files.length, true);
  eocd.setUint32(12, cdSize, true);
  eocd.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(eocd.buffer)], { type: 'application/zip' });
}
async function downloadBundle() {
  toast('Building bundle…');
  try {
    const files = [];
    const seen = new Set();
    for (const l of LINEUPS) {
      const path = l.src || ('img/lineups/' + l.id + '.png');
      if (seen.has(path)) continue;
      let blob = l.blob || null;
      if (!blob && l.src) {
        try { const r = await fetch(l.src); if (r.ok) blob = await r.blob(); } catch (e) { /* skip missing image */ }
      }
      if (blob) { files.push({ name: path, blob }); seen.add(path); }
    }
    files.push({ name: 'data/lineups.json', blob: new Blob([JSON.stringify(exportEntries(), null, 1) + '\n'], { type: 'application/json' }) });
    files.push({ name: 'data/labels.json', blob: new Blob([JSON.stringify(exportLabels(), null, 1) + '\n'], { type: 'application/json' }) });
    const zip = await makeZip(files);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(zip);
    a.download = 'brimstone-lineups.zip';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('Downloaded. Unzip into the site root and commit.');
  } catch (e) {
    toast('Bundle failed: ' + ((e && e.message) || 'error'), true);
  }
}

/* =====================================================================
   10. DELETE / STANCE
   ===================================================================== */
let delArm = null, delTimer = 0;
async function removeLineup(l) {
  if (!l) return;
  try { await dbDel(l.id); } catch (e) { /* in-memory fallback */ }
  LINEUPS = LINEUPS.filter(x => x.id !== l.id);
  byId.delete(l.id);
  dropUrl(l.id);
  try {
    const removed = new Set((await metaGet('removed')) || []);
    removed.add(l.id);
    await metaSet('removed', Array.from(removed));
    await metaSet('dirty', true);
  } catch (e) { /* ignore */ }
  if (S.preview === l.id) S.preview = null;
  if (S.sel === l.id) S.sel = null;
  if (S.hover === l.id) S.hover = null;
  setDirty(true);
  renderAll();
  preload();
  toast('Lineup removed.');
}
async function setStance(l, st) {
  if (!l || !STANCE[st] || l.stance === st) return;
  l.stance = st;
  try { await dbPut(l); } catch (e) { /* memory */ }
  setDirty(true);
  try { await metaSet('dirty', true); } catch (e) { /* ignore */ }
  drawMap();
  drawShot();
  preload();
}

/* =====================================================================
   11. BOOT + EVENTS
   ===================================================================== */
function preload() {
  const run = () => {
    VIS.slice(0, 12).forEach(l => {
      const u = imgUrl(l);
      if (u) getShotImg(u, () => {});
    });
    const ids = Object.keys(MAPS);
    const next = ids[(ids.indexOf(S.map) + 1) % ids.length];
    if (next && mapImg[next]) { const im = new Image(); im.src = mapImg[next]; }
  };
  if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 2500 });
  else setTimeout(run, 500);
}
function restoreMap() {
  try {
    const m = localStorage.getItem('bs_map');
    if (m && MAPS[m]) S.map = m;
    const r = +localStorage.getItem('bs_rot');
    if ([0, 90, 180, 270].includes(r)) S.rot = r;
    if (localStorage.getItem('bs_hint') === 'off') $('#hint').classList.add('off');
  } catch (e) { /* ignore */ }
}
function hideHint() {
  $('#hint').classList.add('off');
  try { localStorage.setItem('bs_hint', 'off'); } catch (e) { /* ignore */ }
}
function ownerFromUrl() {
  try {
    if (/(\?|&)owner(?:=1)?(?:&|$)/.test(location.search)) { localStorage.setItem('bs_owner', '1'); return true; }
    if (/(\?|&)viewer(?:=1)?(?:&|$)/.test(location.search)) { localStorage.removeItem('bs_owner'); return false; }
    return localStorage.getItem('bs_owner') === '1';
  } catch (e) { return false; }
}
function cleanOwnerParams() {
  try {
    const u = new URL(location.href);
    if (!u.searchParams.has('owner') && !u.searchParams.has('viewer')) return;
    u.searchParams.delete('owner');
    u.searchParams.delete('viewer');
    history.replaceState(null, '', u.pathname + u.search + u.hash);
  } catch (e) { /* ignore */ }
}
function closeMenu() {
  $('#menuPop').hidden = true;
  $('#menuBtn').setAttribute('aria-expanded', 'false');
}
function applyOwnerUI() {
  $$('.owner-only').forEach(el => { el.hidden = !OWNER; });
  if (!OWNER) closeMenu();
}
function setOwner(v, silent) {
  OWNER = !!v;
  try { localStorage.setItem('bs_owner', OWNER ? '1' : '0'); } catch (e) { /* ignore */ }
  document.body.classList.toggle('owner', OWNER);
  if (!OWNER) {
    S.labelMode = false;
    S.selLabel = null;
    S.filter = null;
    S.sel = null;
    closeGh();
    if (location.hash === '#add') location.hash = '';
  }
  applyOwnerUI();
  drawMap();
  drawHeader();
  drawShot();
  updateLabelBar();
  if (location.hash === '#add') drawForm();
  if (!silent) toast(OWNER ? 'Owner mode on' : 'Read-only view');
}

async function load() {
  let file = [], fileLabels = [];
  try {
    const res = await fetch('data/lineups.json', { cache: 'no-cache' });
    if (res.ok) file = await res.json();
  } catch (e) { /* offline / served from file:// */ }
  try {
    const res = await fetch('data/labels.json', { cache: 'no-cache' });
    if (res.ok) fileLabels = await res.json();
  } catch (e) { /* offline / served from file:// */ }
  const list = Array.isArray(file) ? file : (file && Array.isArray(file.lineups) ? file.lineups : []);
  const llist = Array.isArray(fileLabels) ? fileLabels : (fileLabels && Array.isArray(fileLabels.labels) ? fileLabels.labels : []);

  const fileEntries = [];
  for (const x of list) { const c = sanitize(x, true); if (c) fileEntries.push(c); }
  const fileIds = new Set(fileEntries.map(c => c.id));
  const fileLabelEntries = [];
  for (const x of llist) { const l = sanitizeLabel(x, true); if (l) fileLabelEntries.push(l); }
  const fileLabelIds = new Set(fileLabelEntries.map(l => l.id));
  publishedSig = linesSig(fileEntries);

  try {
    const rows = await dbAll();
    const removed = new Set((await metaGet('removed')) || []);
    dirty = !!(await metaGet('dirty'));
    for (const r of rows) {
      if (r.fromFile && !fileIds.has(r.id)) { try { await dbDel(r.id); } catch (e) { /* ignore */ } continue; }
      const c = sanitize(r, true);
      if (!c) continue;
      c.blob = r.blob instanceof Blob ? r.blob : null;
      if (r.fromFile || fileIds.has(c.id)) {
        c.fromFile = true;
        if (!r.fromFile) { try { await dbPut(c); } catch (e) { /* ignore */ } }
      }
      addRecord(c);
    }
    for (const c of fileEntries) {
      if (byId.has(c.id) || removed.has(c.id)) continue;
      c.fromFile = true;
      addRecord(c);
      try { await dbPut(c); } catch (e) { /* ignore */ }
    }
    const labelRows = await dbAllLabels();
    const removedLabels = new Set((await metaGet('removedLabels')) || []);
    for (const r of labelRows) {
      if (r.fromFile && !fileLabelIds.has(r.id)) { try { await dbDelLabel(r.id); } catch (e) { /* ignore */ } continue; }
      const l = sanitizeLabel(r, true);
      if (!l) continue;
      if (r.fromFile || fileLabelIds.has(l.id)) {
        l.fromFile = true;
        if (!r.fromFile) { try { await dbPutLabel(l); } catch (e) { /* ignore */ } }
      }
      addLabel(l);
    }
    for (const l of fileLabelEntries) {
      if (labelsById.has(l.id) || removedLabels.has(l.id)) continue;
      l.fromFile = true;
      addLabel(l);
      try { await dbPutLabel(l); } catch (e) { /* ignore */ }
    }
  } catch (e) {
    markMemoryOnly();
    console.warn('Browser storage unavailable, running in memory only.', e);
    for (const c of fileEntries) { if (!byId.has(c.id)) { c.fromFile = true; addRecord(c); } }
    for (const l of fileLabelEntries) { if (!labelsById.has(l.id)) { l.fromFile = true; addLabel(l); } }
  }
  sortLineups();
}

function bindUI() {
  $('#brandIc').innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--acc)" fill-rule="evenodd" d="' + CONFIG.fire + '"/></svg>';

  $('#mapStrip').addEventListener('click', e => {
    const b = e.target.closest('[data-map]');
    if (b) setMap(b.dataset.map);
  });
  $('#filterClear').addEventListener('click', () => clearFilter());

  $('#addBtn').addEventListener('click', openAdd);
  $('#lblBtn').addEventListener('click', () => toggleLabels());
  $('#labelDone').addEventListener('click', () => toggleLabels(false));
  $('#labelDel').addEventListener('click', () => { if (S.selLabel) removeLabel(S.selLabel); });
  $('#labelText').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); toast('Click the map to place the label.'); }
  });
  $$('[data-back]').forEach(b => b.addEventListener('click', () => { location.hash = ''; }));
  $('#saveBtn').addEventListener('click', saveToSite);
  $('#saveDl').addEventListener('click', downloadBundle);
  $('#optImgs').addEventListener('click', optimizeImages);
  $('#pubBtn').addEventListener('click', openGh);
  $('#ghClose').addEventListener('click', closeGh);
  $('#ghCancel').addEventListener('click', closeGh);
  $('#ghForget').addEventListener('click', () => {
    GH.token = '';
    const t = $('#ghToken');
    if (t) t.value = '';
    ghStore();
    ghStatus();
  });
  $('#ghToken').addEventListener('input', e => {
    GH.token = e.target.value;
    ghStore();
    ghStatus();
  });
  $('#ghRemember').addEventListener('change', e => {
    GH.remember = e.target.checked;
    ghStore();
    ghStatus();
  });
  $('#ghRepo').addEventListener('input', e => {
    GH.repo = e.target.value.trim();
    try { localStorage.setItem('bs_gh_repo', GH.repo); } catch (err) { /* ignore */ }
  });
  $('#ghBranch').addEventListener('input', e => {
    GH.branch = e.target.value.trim();
    try { localStorage.setItem('bs_gh_branch', GH.branch); } catch (err) { /* ignore */ }
  });
  $('#ghPublish').addEventListener('click', doPublish);
  $('#ghDlg').addEventListener('click', e => { if (e.target === $('#ghDlg')) closeGh(); });

  $('#menuBtn').addEventListener('click', e => {
    e.stopPropagation();
    const open = $('#menuPop').hidden;
    $('#menuPop').hidden = !open;
    $('#menuBtn').setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', e => {
    if (!e.target.closest('.menu-wrap')) closeMenu();
  });
  $('#menuPop').addEventListener('click', e => {
    if (!e.target.closest('.mi')) return;
    setTimeout(closeMenu, 0);
  });
  $('#ownerOff').addEventListener('click', () => setOwner(false));
  document.addEventListener('keydown', e => {
    if (e.ctrlKey && e.shiftKey && (e.key === 'E' || e.key === 'e')) { e.preventDefault(); setOwner(!OWNER); }
  });

  /* map pan / zoom / click */
  const svg = $('#map');
  let drag = null;
  svg.addEventListener('pointerover', e => {
    const ln = e.target.closest('[data-l]');
    if (ln) { if (S.hover !== ln.dataset.l) hover(ln.dataset.l); return; }
    const sp = e.target.closest('[data-kind]');
    if (sp) spotEnter(sp.dataset.kind, +sp.dataset.ci);
  });
  svg.addEventListener('pointerout', e => {
    const ln = e.target.closest('[data-l]');
    if (!ln) return;
    const to = e.relatedTarget;
    if (to && to.closest && to.closest('[data-l]')) return;
    if (S.hover === ln.dataset.l) hover(null);
  });
  svg.addEventListener('wheel', e => {
    e.preventDefault();
    const p = mapPoint(svg, e);
    const f = e.deltaY < 0 ? 0.85 : 1 / 0.85;
    const nw = clamp(VB.w * f, 12.5, 100);
    const k = nw / VB.w;
    VB.x = p[0] - (p[0] - VB.x) * k;
    VB.y = p[1] - (p[1] - VB.y) * k;
    VB.w = nw;
    applyVB();
  }, { passive: false });
  svg.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, vx: VB.x, vy: VB.y, u: VB.w / Math.max(1, svg.clientWidth), moved: false, el: e.target };
    svg.setPointerCapture(e.pointerId);
    $('#mapbox').classList.add('drag');
  });
  svg.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) > 3) drag.moved = true;
    if (drag.moved) {
      VB.x = drag.vx - dx * drag.u;
      VB.y = drag.vy - dy * drag.u;
      applyVB();
    }
  });
  svg.addEventListener('pointerup', e => {
    if (!drag) return;
    const d = drag;
    drag = null;
    $('#mapbox').classList.remove('drag');
    if (d.moved) return;
    hideHint();
    if (S.labelMode) {
      const lb = d.el.closest('[data-lb]');
      if (lb) {
        S.selLabel = lb.dataset.lb;
        applyLabelSel();
      } else {
        const p = invRot(mapPoint(svg, e));
        placeLabel(p[0], p[1]);
      }
      return;
    }
    const f = d.el.closest('[data-kind]');
    if (f) { toggleSpot(f.dataset.kind, +f.dataset.ci); return; }
    const g = d.el.closest('[data-l]');
    if (g) { select(g.dataset.l); return; }
    S.sel = null;
    clearFilter();
    paint();
  });
  svg.addEventListener('pointercancel', () => { drag = null; $('#mapbox').classList.remove('drag'); });

  $('#zi').addEventListener('click', () => {
    const nw = clamp(VB.w * 0.7, 12.5, 100), k = nw / VB.w;
    VB.x = 50 - (50 - VB.x) * k;
    VB.y = 50 - (50 - VB.y) * k;
    VB.w = nw;
    applyVB();
  });
  $('#zo').addEventListener('click', () => {
    const nw = clamp(VB.w / 0.7, 12.5, 100), k = nw / VB.w;
    VB.x = 50 - (50 - VB.x) * k;
    VB.y = 50 - (50 - VB.y) * k;
    VB.w = nw;
    applyVB();
  });
  $('#rz').addEventListener('click', resetVB);
  $('#rotL').addEventListener('click', () => setRot(-90));
  $('#rotR').addEventListener('click', () => setRot(90));

  /* panel: lightbox, stance, delete */
  $('#shotCv').addEventListener('click', () => {
    const l = preview();
    if (!l) return;
    const u = imgUrl(l);
    if (!u) return;
    $('#lbImg').src = u;
    $('#lbMk').setAttribute('viewBox', '0 0 1000 ' + (1000 * l.ar).toFixed(2));
    $('#lbMk').innerHTML = marksSvg(l.marks, l.ar);
    const lbt = $('#lbTime');
    if (l.time != null) { lbt.textContent = l.time + 's'; lbt.hidden = false; }
    else lbt.hidden = true;
    $('#lb').hidden = false;
  });
  $('#lb').addEventListener('click', () => { $('#lb').hidden = true; });
  window.addEventListener('resize', () => {
    const l = preview();
    if (l) { drawPanelImage(l); drawDetail(l); }
  });
  $('#shotEmpty').addEventListener('click', e => {
    if (e.target.closest('[data-add]')) openAdd();
  });
  $('#pmeta').addEventListener('click', e => {
    const l = preview();
    if (!l) return;
    if (e.target.closest('[data-edit]')) { openEdit(l); return; }
    const st = e.target.closest('[data-stance]');
    if (st) { setStance(l, st.dataset.stance); return; }
    const del = e.target.closest('[data-del]');
    if (del) {
      if (delArm !== l.id) {
        delArm = l.id;
        del.textContent = 'Confirm';
        del.classList.add('on');
        clearTimeout(delTimer);
        delTimer = setTimeout(() => { delArm = null; drawShot(); }, 3000);
      } else {
        delArm = null;
        removeLineup(l);
      }
    }
  });

  /* add form */
  $('#fMap').addEventListener('change', e => {
    F.map = e.target.value;
    F.from = null; F.to = null;
    drawForm();
    syncAddUI();
  });
  $('#fStance').addEventListener('click', e => {
    const b = e.target.closest('[data-fstance]');
    if (!b) return;
    F.stance = b.dataset.fstance;
    renderFStance();
  });
  $('#fMapBox').addEventListener('click', e => {
    const p = invRot(mapPoint($('#fSvg'), e));
    const q = [r1(clamp(p[0], 0, 100)), r1(clamp(p[1], 0, 100))];
    if (F.from && !F.to) F.to = q;
    else { F.from = q; F.to = null; }
    drawForm();
    syncAddUI();
  });
  $('#fReset').addEventListener('click', clearDraft);
  $('#fFile').addEventListener('change', e => { if (e.target.files[0]) pickFile(e.target.files[0]); });
  const drop = $('#fDrop');
  ['dragover', 'dragenter'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'dragend'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => {
    e.preventDefault();
    drop.classList.remove('over');
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) pickFile(f);
  });
  $('#fPaste').addEventListener('click', pasteFromClipboard);
  document.addEventListener('paste', onPaste);
  $('#fUndo').addEventListener('click', () => { F.marks.pop(); paintMarks(); renderMarks(); syncAddUI(); });
  $('#fClearMarks').addEventListener('click', () => { F.marks = []; paintMarks(); renderMarks(); syncAddUI(); });
  $('#fMarks').addEventListener('click', e => {
    const b = e.target.closest('[data-mdel]');
    if (!b) return;
    F.marks.splice(+b.dataset.mdel, 1);
    paintMarks();
    renderMarks();
    syncAddUI();
  });
  $('#fSave').addEventListener('click', saveForm);

  window.addEventListener('hashchange', route);
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!$('#ghDlg').hidden) { closeGh(); return; }
    if (!$('#lb').hidden) { $('#lb').hidden = true; return; }
    if (!$('#menuPop').hidden) { closeMenu(); return; }
    if (S.labelMode) { toggleLabels(false); return; }
    if (S.filter) { clearFilter(); return; }
    if (S.sel) { S.sel = null; paint(); return; }
    if (location.hash === '#add') { location.hash = ''; }
  });
}

(async function boot() {
  buildMaps();
  restoreMap();
  OWNER = ownerFromUrl();
  cleanOwnerParams();
  document.body.classList.toggle('owner', OWNER);
  F.map = S.map;
  bindUI();
  applyOwnerUI();
  ghLoad();
  renderFStance();
  drawForm();
  renderFShot();
  syncAddUI();
  await load();
  try { siteHandle = await metaGet('dir'); } catch (e) { /* no stored folder */ }
  if (memoryOnly) toast('Browser storage is unavailable — lineups will not persist.', true);
  setDirty(dirty);
  route();
  renderAll();
  updateLabelBar();
  preload();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if (!('showDirectoryPicker' in window)) {
    $('#saveLbl').textContent = 'Download bundle';
    $('#saveBtn').title = 'Download a zip with data/lineups.json, data/labels.json and the images';
    $('#saveDl').hidden = true;
  }
})();

})();
