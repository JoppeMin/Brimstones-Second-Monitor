/* Quiz mode — loaded on first activation only. The dialog, CSS, map and image
   are created lazily. Three surfaces are used:
   - the screenshot: click the reference point (where the first red arrow ends)
   - the map: click the starting point, then the end point; clicking again
     after both retargets the pair, with a line drawn between them. */
import { STANCE, esc } from './data.js';

export const QUIZ_IMG_TOL = 0.09;
export const QUIZ_MAP_TOL = 6;

export function arrowOf(l) {
  const m = (l && l.marks || []).find(
    m => m.k === 'arrow' &&
      [m.x1, m.y1, m.x2, m.y2].every(n => typeof n === 'number' && isFinite(n))
  );
  return m ? { x1: m.x1, y1: m.y1, x2: m.x2, y2: m.y2 } : null;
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
  let pool = list;
  if (list.length > 1 && lastId) {
    const rest = list.filter(l => l.id !== lastId);
    if (rest.length) pool = rest;
  }
  return pool[Math.floor(rng() * pool.length)] || null;
}

function rotPoint(x, y, rot) {
  if (!rot) return { x, y };
  const a = rot * Math.PI / 180;
  const dx = x - 50, dy = y - 50;
  return { x: 50 + dx * Math.cos(a) - dy * Math.sin(a), y: 50 + dx * Math.sin(a) + dy * Math.cos(a) };
}
function invRotPoint(x, y, rot) { return rotPoint(x, y, -rot); }

let dialog = null, els = null, Q = null, SESSION = null, cssLoaded = false;

const SESSION_SIZE = 5;

function loadCss() {
  if (cssLoaded) return;
  cssLoaded = true;
  if (document.querySelector('link[data-quiz-css]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'css/quiz.css';
  link.setAttribute('data-quiz-css', '');
  document.head.appendChild(link);
}

function ensure() {
  if (dialog) return;
  loadCss();
  dialog = document.createElement('dialog');
  dialog.id = 'quizDlg';
  dialog.className = 'quiz-dialog';
  dialog.setAttribute('aria-labelledby', 'quizTitle');
  dialog.innerHTML = `
    <div class="quiz-box">
      <div class="quiz-head">
        <div>
          <div class="quiz-kicker">Quiz · <span id="quizMapName"></span> · <span id="quizRound">Round 1 / 5</span></div>
          <h2 id="quizTitle">Where is the lineup?</h2>
        </div>
        <button class="icobtn" id="quizClose" type="button" aria-label="Close quiz">×</button>
      </div>
      <p class="quiz-prompt" id="quizPrompt">Click the reference point on the screenshot.</p>
      <div class="quiz-bar"><span class="quiz-step" id="quizStep">1 of 3 · reference point</span><span class="quiz-score" id="quizScore"></span></div>
      <div class="quiz-board">
        <div class="quiz-col">
          <div class="quiz-col-h">Screenshot <span>reference point</span></div>
          <div class="quiz-stage" id="quizStage">
            <img id="quizImg" alt="" draggable="false">
            <svg class="quiz-mk" id="quizMk" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"></svg>
            <div class="quiz-pins" id="quizPins" aria-hidden="true"></div>
          </div>
        </div>
        <div class="quiz-col quiz-map-col">
          <div class="quiz-col-h">Map <span>start / end</span></div>
          <div class="quiz-map-stage locked" id="quizMapStage">
            <svg class="quiz-map" id="quizMap" viewBox="0 0 100 100" aria-label="Map"></svg>
            <svg class="quiz-map-lines" id="quizMapLines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"></svg>
            <div class="quiz-pins" id="quizMapPins" aria-hidden="true"></div>
          </div>
        </div>
      </div>
      <p class="quiz-result" id="quizResult" hidden></p>
      <div class="quiz-meta" id="quizMeta" hidden></div>
      <div class="quiz-actions">
        <button class="btn ghost" id="quizReveal" type="button">Reveal</button>
        <span class="sp"></span>
        <button class="btn" id="quizNext" type="button">Next</button>
        <button class="btn primary" id="quizDone" type="button">Done</button>
      </div>
    </div>`;
  document.body.appendChild(dialog);
  els = {
    mapName: dialog.querySelector('#quizMapName'),
    round: dialog.querySelector('#quizRound'),
    prompt: dialog.querySelector('#quizPrompt'),
    step: dialog.querySelector('#quizStep'),
    score: dialog.querySelector('#quizScore'),
    imageStage: dialog.querySelector('#quizStage'),
    img: dialog.querySelector('#quizImg'),
    imageMk: dialog.querySelector('#quizMk'),
    imagePins: dialog.querySelector('#quizPins'),
    mapStage: dialog.querySelector('#quizMapStage'),
    map: dialog.querySelector('#quizMap'),
    mapLines: dialog.querySelector('#quizMapLines'),
    mapPins: dialog.querySelector('#quizMapPins'),
    result: dialog.querySelector('#quizResult'),
    meta: dialog.querySelector('#quizMeta'),
    reveal: dialog.querySelector('#quizReveal'),
    next: dialog.querySelector('#quizNext'),
    done: dialog.querySelector('#quizDone'),
    close: dialog.querySelector('#quizClose')
  };
  dialog.addEventListener('close', clear);
  els.close.addEventListener('click', () => dialog.close());
  els.done.addEventListener('click', () => dialog.close());
  els.next.addEventListener('click', () => {
    if (!Q || !SESSION) return;
    if (SESSION.done) {
      SESSION = { total: SESSION.total, round: 0, score: 0, ids: [], done: false };
      start(Q.ctx);
      return;
    }
    if (SESSION.round >= SESSION.total) { finish(); return; }
    start(Q.ctx);
  });
  els.reveal.addEventListener('click', reveal);
  els.imageStage.addEventListener('click', onImageClick);
  els.mapStage.addEventListener('click', onMapClick);
}

function clear() {
  if (!els) return;
  els.img.removeAttribute('src');
  els.imageMk.innerHTML = '';
  els.imagePins.innerHTML = '';
  els.map.innerHTML = '';
  els.mapLines.innerHTML = '';
  els.mapPins.innerHTML = '';
  Q = null;
  SESSION = null;
}

function pin(container, x, y, cls, label) {
  const d = document.createElement('span');
  d.className = 'quiz-pin ' + cls;
  d.style.left = (x * 100).toFixed(3) + '%';
  d.style.top = (y * 100).toFixed(3) + '%';
  if (label) d.setAttribute('data-label', label);
  container.appendChild(d);
}

function drawArrow() {
  if (!Q || !Q.arrow) return;
  const a = Q.arrow;
  els.imageMk.innerHTML =
    '<defs><marker id="qarrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">' +
    '<path d="M0 0 L10 5 L0 10 z" fill="#ff5a4a"/></marker></defs>' +
    '<line class="red-arrow" x1="' + (a.x1 * 100).toFixed(3) + '" y1="' + (a.y1 * 100).toFixed(3) +
    '" x2="' + (a.x2 * 100).toFixed(3) + '" y2="' + (a.y2 * 100).toFixed(3) +
    '" marker-end="url(#qarrow)"/>';
}

function paintImage() {
  if (!Q) return;
  els.imagePins.innerHTML = '';
  els.imageMk.innerHTML = '';
  const ref = Q.revealed && Q.arrow;
  if (ref) drawArrow();
  if (Q.imageGuess) {
    const cls = 'user' + (Q.result ? (Q.result.image ? ' hit' : ' miss') : '');
    pin(els.imagePins, Q.imageGuess.x, Q.imageGuess.y, cls, 'you');
  }
  if (ref) pin(els.imagePins, Q.arrow.x2, Q.arrow.y2, 'ref', 'reference point');
  els.imageStage.classList.toggle('revealed', !!Q.revealed);
}

function paintMap() {
  if (!Q) return;
  els.mapPins.innerHTML = '';
  els.mapLines.innerHTML = '';
  const rot = Q.ctx.mapRot || 0;
  const s = Q.mapStart ? rotPoint(Q.mapStart.x, Q.mapStart.y, rot) : null;
  const e = Q.mapEnd ? rotPoint(Q.mapEnd.x, Q.mapEnd.y, rot) : null;
  if (s && e) {
    els.mapLines.insertAdjacentHTML('beforeend',
      '<line class="user-line" x1="' + s.x.toFixed(2) + '" y1="' + s.y.toFixed(2) +
      '" x2="' + e.x.toFixed(2) + '" y2="' + e.y.toFixed(2) + '"/>');
  }
  if (s) pin(els.mapPins, s.x / 100, s.y / 100, 'user start' + (Q.result ? (Q.result.start ? ' hit' : ' miss') : ''), 'your start');
  if (e) pin(els.mapPins, e.x / 100, e.y / 100, 'user end' + (Q.result ? (Q.result.end ? ' hit' : ' miss') : ''), 'your end');
  if (Q.revealed && Q.from && Q.to) {
    const a = rotPoint(Q.from.x, Q.from.y, rot);
    const b = rotPoint(Q.to.x, Q.to.y, rot);
    els.mapLines.insertAdjacentHTML('beforeend',
      '<line class="ref-line" x1="' + a.x.toFixed(2) + '" y1="' + a.y.toFixed(2) +
      '" x2="' + b.x.toFixed(2) + '" y2="' + b.y.toFixed(2) + '"/>');
    pin(els.mapPins, a.x / 100, a.y / 100, 'ref start', 'start');
    pin(els.mapPins, b.x / 100, b.y / 100, 'ref end', 'end');
  }
  els.mapStage.classList.toggle('revealed', !!Q.revealed);
}

function start(ctx) {
  const last = Q && Q.current ? Q.current.id : null;
  const pool = ctx.lineups.filter(l => !SESSION.ids.includes(l.id));
  const l = pickQuiz(pool.length ? pool : ctx.lineups, last);
  if (!l) {
    ctx.notify && ctx.notify('No quiz-ready lineups on ' + ctx.mapName + '.', true);
    dialog.close();
    return;
  }
  SESSION.round++;
  SESSION.ids.push(l.id);
  const arrow = arrowOf(l);
  const from = fromOf(l);
  const to = targetOf(l);
  Q = { ctx, current: l, arrow, from, to, step: 0, imageGuess: null, mapStart: null, mapEnd: null, result: null, revealed: false, scored: false };
  els.mapName.textContent = ctx.mapName;
  els.round.textContent = 'Round ' + SESSION.round + ' / ' + SESSION.total;
  els.prompt.textContent = 'Click the reference point on the screenshot.';
  els.step.textContent = '1 of 3 · reference point';
  els.score.textContent = SESSION.score + ' pts';
  els.result.hidden = true;
  els.result.textContent = '';
  els.result.className = 'quiz-result';
  els.meta.hidden = true;
  els.meta.innerHTML = '';
  els.reveal.hidden = false;
  els.reveal.textContent = 'Reveal';
  els.next.textContent = 'Next';
  els.imagePins.innerHTML = '';
  els.mapPins.innerHTML = '';
  els.mapLines.innerHTML = '';
  els.imageMk.innerHTML = '';
  els.imageStage.classList.remove('revealed', 'locked');
  els.mapStage.classList.remove('revealed');
  els.mapStage.classList.add('locked');
  Q.ar = l.ar || 0.5625;
  els.imageStage.style.setProperty('--qar', String(1 / Q.ar));
  els.img.onerror = () => {
    if (!Q || Q.current !== l) return;
    els.prompt.textContent = 'Could not load this screenshot.';
    els.result.hidden = false;
    els.result.className = 'quiz-result miss';
    els.result.textContent = 'Image failed to load. Try the next lineup.';
    els.reveal.hidden = true;
    els.imageStage.classList.add('locked');
  };
  els.img.src = ctx.imageUrl(l);
  els.img.alt = 'Reference lineup on ' + ctx.mapName;
  els.map.setAttribute('viewBox', '0 0 100 100');
  els.map.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  els.map.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  if (ctx.mapBg) {
    els.mapStage.style.backgroundImage = 'url("' + ctx.mapBg + '")';
    els.mapStage.style.backgroundSize = '100% 100%';
  } else {
    els.mapStage.style.backgroundImage = '';
  }
  try {
    const parsed = new DOMParser().parseFromString(
      '<svg xmlns="http://www.w3.org/2000/svg">' + ctx.mapSvg + '</svg>', 'image/svg+xml');
    const root = parsed.documentElement;
    els.map.replaceChildren(...Array.from(root.childNodes).map(n => document.importNode(n, true)));
  } catch (e) {
    els.map.innerHTML = ctx.mapSvg;
  }
}

function onImageClick(e) {
  if (!Q || Q.revealed || Q.step !== 0) return;
  const r = els.imageStage.getBoundingClientRect();
  if (!r.width || !r.height) return;
  Q.imageGuess = {
    x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
    y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))
  };
  Q.step = 1;
  els.prompt.textContent = 'Click the starting point on the map.';
  els.step.textContent = '2 of 3 · start point';
  els.imageStage.classList.add('locked');
  els.mapStage.classList.remove('locked');
  paintImage();
  paintMap();
}

function onMapClick(e) {
  if (!Q || Q.step === 0) return;
  const r = els.mapStage.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const sx = Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100));
  const sy = Math.max(0, Math.min(100, (e.clientY - r.top) / r.height * 100));
  const p = invRotPoint(sx, sy, Q.ctx.mapRot || 0);
  const guess = { x: Math.max(0, Math.min(100, p.x)), y: Math.max(0, Math.min(100, p.y)) };
  if (Q.step === 2) {
    Q.mapEnd = guess;
    Q.step = 3;
    els.prompt.textContent = 'Answer locked. Click the map again to retarget.';
    evaluate();
    return;
  }
  /* step 1 (first start) or step 3 (retarget after a completed pair) */
  Q.mapStart = guess;
  Q.mapEnd = null;
  Q.result = null;
  Q.revealed = false;
  Q.step = 2;
  els.prompt.textContent = 'Now click the end point on the map.';
  els.step.textContent = '3 of 3 · end point';
  els.result.hidden = true;
  els.result.textContent = '';
  els.result.className = 'quiz-result';
  els.meta.hidden = true;
  els.meta.innerHTML = '';
  els.reveal.hidden = false;
  els.reveal.textContent = 'Reveal';
  els.next.textContent = 'Next';
  paintImage();
  paintMap();
}

function metaHtml(l, ctx) {
  const stance = STANCE[l.stance] || l.stance;
  return '<span class="qbadge ' + esc(l.stance) + '">' + esc(stance) + '</span>' +
    (l.time != null ? '<span class="qtime">' + esc(String(l.time)) + 's</span>' : '') +
    (l.desc ? '<span class="qdesc">' + esc(l.desc) + '</span>' : '') +
    '<span class="qmap">' + esc(ctx.mapName) + '</span>';
}

function showAnswer() {
  const r = Q.result;
  const pts = (r.image ? 1 : 0) + (r.start ? 1 : 0) + (r.end ? 1 : 0);
  if (!Q.scored) {
    Q.scored = true;
    Q.points = pts;
    SESSION.score += pts;
  } else if (Q.points !== pts) {
    SESSION.score += pts - Q.points;
    Q.points = pts;
  }
  els.reveal.hidden = true;
  els.next.textContent = 'Next lineup';
  els.step.textContent = 'Round ' + SESSION.round + ' / ' + SESSION.total + ' · complete';
  els.score.textContent = pts + ' / 3 · ' + SESSION.score + (SESSION.score === 1 ? ' pt' : ' pts');
  const hits = [], misses = [];
  if (r.image) hits.push('reference point'); else misses.push('reference point');
  if (r.start) hits.push('start'); else misses.push('start');
  if (r.end) hits.push('end'); else misses.push('end');
  els.result.hidden = false;
  els.result.className = 'quiz-result ' + (hits.length === 3 ? 'good' : hits.length ? 'close' : 'miss');
  els.result.textContent = hits.length === 3
    ? 'Reference point, start and end all hit. Reference shown.'
    : hits.length
      ? hits.join(' and ') + ' hit; ' + misses.join(' and ') + ' missed. Reference shown.'
      : 'Missed all three. Reference shown.';
  els.meta.hidden = false;
  els.meta.innerHTML = metaHtml(Q.current, Q.ctx);
  paintImage();
  paintMap();
}

function evaluate() {
  Q.result = {
    image: scoreImage(Q.arrow, Q.imageGuess).hit,
    start: scoreMap(Q.from, Q.mapStart).hit,
    end: scoreMap(Q.to, Q.mapEnd).hit
  };
  Q.revealed = true;
  showAnswer();
}

function reveal() {
  if (!Q || Q.result) return;
  Q.result = {
    image: scoreImage(Q.arrow, Q.imageGuess).hit,
    start: scoreMap(Q.from, Q.mapStart).hit,
    end: scoreMap(Q.to, Q.mapEnd).hit
  };
  Q.revealed = true;
  showAnswer();
}

function finish() {
  if (!Q || !SESSION) return;
  SESSION.done = true;
  const max = SESSION.total * 3;
  els.prompt.textContent = 'Session complete.';
  els.step.textContent = 'Round ' + SESSION.round + ' / ' + SESSION.total;
  els.score.textContent = SESSION.score + ' / ' + max;
  els.result.hidden = false;
  const pct = max ? SESSION.score / max : 0;
  els.result.className = 'quiz-result ' + (pct >= .75 ? 'good' : pct >= .4 ? 'close' : 'miss');
  els.result.textContent = 'Session complete: ' + SESSION.score + ' of ' +
    max + ' points over ' + SESSION.total + ' lineups.';
  els.meta.hidden = false;
  els.meta.innerHTML = metaHtml(Q.current, Q.ctx);
  els.reveal.hidden = true;
  els.next.textContent = 'Play again';
  els.imageStage.classList.add('locked');
  els.mapStage.classList.add('locked');
}

export function openQuiz(ctx) {
  if (!ctx || !ctx.lineups || !ctx.lineups.length) return;
  ensure();
  if (dialog.open) dialog.close();
  dialog.showModal();
  SESSION = { total: Math.min(SESSION_SIZE, ctx.lineups.length), round: 0, score: 0, ids: [], done: false };
  Q = null;
  start(ctx);
}
