/* Quiz mode runs on the main page: the panel screenshot is step 1, the main
   map is steps 2 and 3. This module only owns quiz state, the HUD, and a
   lightweight pin/line overlay inside the main map camera layer. */

export const QUIZ_IMG_TOL = 0.09;
export const QUIZ_MAP_TOL = 6;

export function arrowOf(l) {
  /* The panel renders every mark; the last arrow is the one painted on top,
     so the quiz must grade against that same arrow. */
  const arrows = (l && l.marks || []).filter(
    m => m.k === 'arrow' &&
      Number.isFinite(+m.x2) && Number.isFinite(+m.y2)
  );
  const m = arrows[arrows.length - 1];
  return m ? { x2: +m.x2, y2: +m.y2, x1: +m.x1, y1: +m.y1 } : null;
}
export function targetOf(l) {
  const t = l && l.to;
  if (!Array.isArray(t) || t.length !== 2 || !t.every(n => typeof n === 'number' && isFinite(n))) return null;
  return { x: t[0], y: t[1] };
}
export function fromOf(l) {
  const f = l && l.from;
  if (!Array.isArray(f) || f.length !== 2 || !f.every(n => typeof n === 'number' && isFinite(n))) return null;
  return { x: f[0], y: f[1] };
}
export function scoreImage(arrow, guess, tol = QUIZ_IMG_TOL) {
  if (!arrow || !guess) return { hit: false, d: Infinity };
  const d = Math.hypot(guess.x - arrow.x2, guess.y - arrow.y2);
  return { hit: d <= tol, d };
}
export function scoreMap(target, guess, tol = QUIZ_MAP_TOL) {
  if (!target || !guess) return { hit: false, d: Infinity };
  const d = Math.hypot(guess.x - target.x, guess.y - target.y);
  return { hit: d <= tol, d };
}
export function pickQuiz(lineups, lastId = null, rng = Math.random) {
  const list = (lineups || []).filter(l => arrowOf(l) && fromOf(l) && targetOf(l));
  if (!list.length) return null;
  const pool = list.length > 1 ? list.filter(l => l.id !== lastId) : list;
  return pool[Math.floor(rng() * pool.length) % pool.length];
}

const SESSION_SIZE = 5;
const SVG_NS = 'http://www.w3.org/2000/svg';
let Q = null, SESSION = null, ctx = null, hud = null, pinLayer = null, cssLoaded = false;

function loadCss() {
  if (cssLoaded) return;
  cssLoaded = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'css/quiz.css';
  document.head.appendChild(link);
}

function hudHtml() {
  return '<div class="quiz-hud-tag">QUIZ MODE</div>' +
    '<div class="quiz-hud-prompt" id="quizPrompt"></div>' +
    '<div class="quiz-hud-row"><span id="quizStep">1 of 3 · reference point</span><span id="quizScore"></span></div>' +
    '<div class="quiz-hud-actions"><button class="btn primary sm" id="quizNext" type="button">Next</button>' +
    '<button class="btn ghost sm" id="quizExit" type="button">Exit</button></div>';
}

function ensureHud() {
  loadCss();
  if (hud) return;
  hud = document.createElement('div');
  hud.className = 'quiz-hud';
  hud.innerHTML = hudHtml();
  document.body.appendChild(hud);
  hud.addEventListener('click', e => {
    const id = e.target && e.target.id;
    if (id === 'quizNext') next();
    else if (id === 'quizExit') exit();
  });
}

function ensurePinLayer() {
  if (pinLayer) return pinLayer;
  pinLayer = document.createElementNS(SVG_NS, 'svg');
  pinLayer.setAttribute('class', 'quiz-pin-layer');
  pinLayer.setAttribute('viewBox', '0 0 100 100');
  pinLayer.setAttribute('preserveAspectRatio', 'none');
  pinLayer.setAttribute('aria-hidden', 'true');
  ctx.mapEl.appendChild(pinLayer);
  return pinLayer;
}

function removePinLayer() {
  if (pinLayer && pinLayer.parentNode) pinLayer.parentNode.removeChild(pinLayer);
  pinLayer = null;
}

function pin(x, y, cls, label) {
  const g = document.createElementNS(SVG_NS, 'g');
  g.setAttribute('class', 'quiz-map-pin ' + cls);
  const c = document.createElementNS(SVG_NS, 'circle');
  c.setAttribute('cx', x); c.setAttribute('cy', y); c.setAttribute('r', '1.5');
  g.appendChild(c);
  const t = document.createElementNS(SVG_NS, 'text');
  t.setAttribute('x', x); t.setAttribute('y', y - 2.1);
  t.setAttribute('text-anchor', 'middle');
  const rot = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--rot')) || 0;
  t.setAttribute('transform', 'rotate(' + (-rot) + ' ' + x + ' ' + y + ')');
  t.textContent = label;
  g.appendChild(t);
  return g;
}

function paintPins() {
  if (!Q) return;
  const layer = ensurePinLayer();
  while (layer.firstChild) layer.removeChild(layer.firstChild);
  const solid = (x1, y1, x2, y2, cls) => {
    const line = document.createElementNS(SVG_NS, 'line');
    line.setAttribute('class', cls);
    line.setAttribute('x1', x1); line.setAttribute('y1', y1);
    line.setAttribute('x2', x2); line.setAttribute('y2', y2);
    layer.appendChild(line);
  };
  if (Q.mapStart && Q.mapEnd) solid(Q.mapStart.x, Q.mapStart.y, Q.mapEnd.x, Q.mapEnd.y, 'quiz-user-line');
  if (Q.revealed && Q.from && Q.to) {
    solid(Q.from.x, Q.from.y, Q.to.x, Q.to.y, 'quiz-ref-line');
    layer.appendChild(pin(Q.from.x, Q.from.y, 'ref', 'start'));
    layer.appendChild(pin(Q.to.x, Q.to.y, 'ref', 'end'));
  }
  if (Q.mapStart) layer.appendChild(pin(Q.mapStart.x, Q.mapStart.y, 'user', 'your start'));
  if (Q.mapEnd) layer.appendChild(pin(Q.mapEnd.x, Q.mapEnd.y, 'user', 'your end'));
}

function setHud(prompt, step, score) {
  if (!hud) return;
  const p = hud.querySelector('#quizPrompt');
  const st = hud.querySelector('#quizStep');
  const sc = hud.querySelector('#quizScore');
  if (p) p.textContent = prompt;
  if (st) st.textContent = step;
  if (sc) sc.textContent = score;
}

function start() {
  document.querySelectorAll('.quiz-shot-marker,.quiz-feedback').forEach(n => n.remove());
  const last = Q && Q.current ? Q.current.id : null;  const pool = ctx.lineups.filter(l => !SESSION.ids.includes(l.id));
  const l = pickQuiz(pool.length ? pool : ctx.lineups, last);
  if (!l) {
    ctx.notify && ctx.notify('No quiz-ready lineups on ' + ctx.mapName + '.', true);
    exit();
    return;
  }
  SESSION.round++;
  SESSION.ids.push(l.id);
  Q = {
    current: l,
    arrow: arrowOf(l),
    from: fromOf(l),
    to: targetOf(l),
    step: 0,
    imageGuess: null,
    mapStart: null,
    mapEnd: null,
    result: null,
    revealed: false,
    scored: 0
  };
  ctx.show(l);
  updatePrompt();
  paintPins();
}

function evaluate() {
  if (!Q) return;
  Q.result = {
    image: scoreImage(Q.arrow, Q.imageGuess).hit,
    start: scoreMap(Q.from, Q.mapStart).hit,
    end: scoreMap(Q.to, Q.mapEnd).hit
  };
  Q.revealed = true;
  const pts = (Q.result.image ? 1 : 0) + (Q.result.start ? 1 : 0) + (Q.result.end ? 1 : 0);
  SESSION.score += pts;
  Q.scored = pts;
  const misses = [];
  if (!Q.result.image) misses.push('reference point');
  if (!Q.result.start) misses.push('start');
  if (!Q.result.end) misses.push('end');
  setHud(misses.length ? 'Missed ' + misses.join(', ') + '. Reference shown.' : 'Perfect round. Reference shown.',
    'Round ' + SESSION.round + ' / ' + SESSION.total + ' · ' + SESSION.score + ' pts',
    pts + ' / 3 this round');
  const fb = document.createElement('div');
  fb.className = 'quiz-feedback ' + (pts === 3 ? 'good' : 'bad');
  fb.textContent = pts === 3 ? 'CORRECT · 3 / 3' : 'MISSED · ' + pts + ' / 3';
  document.body.appendChild(fb);
  setTimeout(() => fb.remove(), 1900);
  if (Q.arrow) shotMarker(Q.arrow.x2, Q.arrow.y2, 'ref');
  paintPins();
  if (hud) {
    const nextBtn = hud.querySelector('#quizNext');
    if (nextBtn) nextBtn.textContent = SESSION.round >= SESSION.total ? 'Finish' : 'Next';
  }
}

function next() {
  if (!Q) return;
  if (!Q.revealed) return;
  if (SESSION.round >= SESSION.total) { exit(); return; }
  start();
}

function updatePrompt() {
  if (!Q) return;
  let prompt, step;
  if (!Q.imageGuess && !Q.mapStart) {
    prompt = 'Click the reference point or the lineup start.';
    step = '1 of 3 · reference point / start';
  } else if (!Q.imageGuess) {
    prompt = 'Click the reference point on the screenshot.';
    step = '1 of 3 · reference point';
  } else if (!Q.mapStart) {
    prompt = 'Click the lineup start on the map.';
    step = '2 of 3 · start';
  } else {
    prompt = 'Click the lineup end on the map.';
    step = '3 of 3 · end';
  }
  setHud(prompt, step,
    'Round ' + SESSION.round + ' / ' + SESSION.total + ' · ' + SESSION.score + ' pts');
}

function shotGeometry() {
  const el = ctx && ctx.imgEl;
  if (!el || !Q) return null;
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  const ds = el.dataset || {};
  const ox = parseFloat(ds.imgx);
  const oy = parseFloat(ds.imgy);
  const dw = parseFloat(ds.imgw);
  const dh = parseFloat(ds.imgh);
  if (Number.isFinite(ox) && Number.isFinite(oy) && dw > 0 && dh > 0) {
    const sx = r.width / (el.clientWidth || r.width);
    const sy = r.height / (el.clientHeight || r.height);
    return { r, dw: dw * sx, dh: dh * sy, ox: ox * sx, oy: oy * sy };
  }
  const ar = parseFloat(ds.ar) || Q.current.ar || 0.5625;
  const boxAr = r.width / r.height;
  let w, h;
  if (boxAr > ar) { h = r.height; w = h * ar; }
  else { w = r.width; h = w / ar; }
  return { r, dw: w, dh: h, ox: (r.width - w) / 2, oy: (r.height - h) / 2 };
}

function shotMarker(nx, ny, cls) {
  const g = shotGeometry();
  if (!g) return;
  const host = ctx.imgEl.parentElement;
  if (!host) return;
  const m = document.createElement('div');
  m.className = 'quiz-shot-marker ' + (cls || '');
  const cx = Math.max(0, Math.min(1, nx));
  const cy = Math.max(0, Math.min(1, ny));
  m.style.left = (g.ox + cx * g.dw) + 'px';
  m.style.top = (g.oy + cy * g.dh) + 'px';
  host.appendChild(m);
}

function clearShotMarkers() {
  document.querySelectorAll('.quiz-shot-marker').forEach(n => n.remove());
}

function onImageClick(e) {
  if (!Q || Q.revealed) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  const g = shotGeometry();
  if (!g) return;
  const x = (e.clientX - g.r.left - g.ox) / g.dw;
  const y = (e.clientY - g.r.top - g.oy) / g.dh;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  Q.imageGuess = { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) };
  clearShotMarkers();
  shotMarker(Q.imageGuess.x, Q.imageGuess.y, 'user');
  if (Q.mapStart && Q.mapEnd) evaluate();
  else updatePrompt();
}

function onMapClick(e) {
  if (!Q) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  const p = ctx.toMap(e.clientX, e.clientY);
  if (!p) return;
  const guess = { x: Math.max(0, Math.min(100, p.x)), y: Math.max(0, Math.min(100, p.y)) };
  if (Q.revealed) {
    /* Retarget: a new start clears the previous answer and its score. */
    SESSION.score -= Q.scored || 0;
    Q.mapStart = guess;
    Q.mapEnd = null;
    Q.result = null;
    Q.revealed = false;
    Q.scored = 0;
    Q.step = 2;
    paintPins();
    updatePrompt();
    return;
  }
  if (!Q.mapStart) {
    Q.mapStart = guess;
    Q.mapEnd = null;
    Q.step = 1;
    paintPins();
    updatePrompt();
    return;
  }
  if (!Q.mapEnd) {
    Q.mapEnd = guess;
    Q.step = 2;
    paintPins();
    if (Q.imageGuess) evaluate();
    else updatePrompt();
  }
}

function onKey(e) {
  if (e.key === 'Escape') { e.preventDefault(); exit(); }
}

function exit() {
  document.body.classList.remove('quizmode');
  if (hud) hud.hidden = true;
  clearShotMarkers();
  document.querySelectorAll('.quiz-feedback').forEach(n => n.remove());
  removePinLayer();
  if (ctx) ctx.hide();
  document.removeEventListener('keydown', onKey);
  if (ctx && ctx.imgEl) ctx.imgEl.removeEventListener('click', onImageClick, true);
  if (ctx && ctx.mapEl) ctx.mapEl.removeEventListener('click', onMapClick, true);
  Q = null; SESSION = null;
}

export function openQuiz(c) {
  if (!c || !c.lineups || !c.lineups.length) return;
  if (SESSION) exit();
  ctx = c;
  ensureHud();
  hud.hidden = false;
  document.body.classList.add('quizmode');
  SESSION = { total: Math.min(SESSION_SIZE, c.lineups.length), round: 0, score: 0, ids: [] };
  const el = c.imgEl;
  if (el) el.addEventListener('click', onImageClick, true);
  if (c.mapEl) c.mapEl.addEventListener('click', onMapClick, true);
  document.addEventListener('keydown', onKey);
  start();
}
