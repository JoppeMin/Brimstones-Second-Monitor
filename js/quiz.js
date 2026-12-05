/* Quiz mode — loaded on first activation only. The dialog, CSS and image are
   created lazily; nothing here runs at page load. */
import { STANCE, esc } from './data.js';

export const QUIZ_TOL = 0.09;

export function arrowOf(l) {
  const m = (l && l.marks || []).find(
    m => m.k === 'arrow' &&
      [m.x1, m.y1, m.x2, m.y2].every(n => typeof n === 'number' && isFinite(n))
  );
  return m ? { x1: m.x1, y1: m.y1, x2: m.x2, y2: m.y2 } : null;
}

export function scoreGuess(arrow, guess, tol = QUIZ_TOL) {
  const empty = { tail: false, tip: false, both: false, one: false, distances: { tail: Infinity, tip: Infinity } };
  if (!arrow || !guess || !guess.tail || !guess.tip) return empty;
  const dTail = Math.hypot(guess.tail.x - arrow.x1, guess.tail.y - arrow.y1);
  const dTip = Math.hypot(guess.tip.x - arrow.x2, guess.tip.y - arrow.y2);
  const tail = dTail <= tol;
  const tip = dTip <= tol;
  return { tail, tip, both: tail && tip, one: tail !== tip, distances: { tail: dTail, tip: dTip } };
}

export function pickQuiz(lineups, lastId = null, rng = Math.random) {
  const list = (lineups || []).filter(l => arrowOf(l));
  if (!list.length) return null;
  let pool = list;
  if (list.length > 1 && lastId) {
    const rest = list.filter(l => l.id !== lastId);
    if (rest.length) pool = rest;
  }
  return pool[Math.floor(rng() * pool.length)] || null;
}

let dialog = null, els = null, Q = null, cssLoaded = false;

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
          <div class="quiz-kicker">Quiz · <span id="quizMap"></span></div>
          <h2 id="quizTitle">Where does it land?</h2>
        </div>
        <button class="icobtn" id="quizClose" type="button" aria-label="Close quiz">×</button>
      </div>
      <p class="quiz-prompt" id="quizPrompt">Click the lineup point, then the landing area.</p>
      <div class="quiz-bar"><span class="quiz-step" id="quizStep">1 of 2 · lineup point</span><span class="quiz-score" id="quizScore"></span></div>
      <div class="quiz-stage" id="quizStage">
        <img id="quizImg" alt="" draggable="false">
        <svg class="quiz-mk" id="quizMk" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"></svg>
        <div class="quiz-pins" id="quizPins" aria-hidden="true"></div>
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
    map: dialog.querySelector('#quizMap'),
    prompt: dialog.querySelector('#quizPrompt'),
    step: dialog.querySelector('#quizStep'),
    score: dialog.querySelector('#quizScore'),
    stage: dialog.querySelector('#quizStage'),
    img: dialog.querySelector('#quizImg'),
    mk: dialog.querySelector('#quizMk'),
    pins: dialog.querySelector('#quizPins'),
    result: dialog.querySelector('#quizResult'),
    meta: dialog.querySelector('#quizMeta'),
    reveal: dialog.querySelector('#quizReveal'),
    next: dialog.querySelector('#quizNext'),
    done: dialog.querySelector('#quizDone'),
    close: dialog.querySelector('#quizClose')
  };
  dialog.addEventListener('close', clear);
  dialog.addEventListener('cancel', () => { /* native close; close event clears */ });
  els.close.addEventListener('click', () => dialog.close());
  els.done.addEventListener('click', () => dialog.close());
  els.next.addEventListener('click', () => { if (Q) start(Q.ctx); });
  els.reveal.addEventListener('click', reveal);
  els.stage.addEventListener('click', onClick);
}

function clear() {
  if (!els) return;
  els.img.removeAttribute('src');
  els.pins.innerHTML = '';
  els.mk.innerHTML = '';
  Q = null;
}

function start(ctx) {
  const last = Q && Q.current ? Q.current.id : null;
  const l = pickQuiz(ctx.lineups, last);
  if (!l) {
    ctx.notify && ctx.notify('No quiz-ready lineups on ' + ctx.mapName + '.', true);
    dialog.close();
    return;
  }
  const arrow = arrowOf(l);
  Q = { ctx, current: l, arrow, step: 0, guess: { tail: null, tip: null }, result: null, revealed: false };
  els.map.textContent = ctx.mapName;
  els.prompt.textContent = 'Click where the lineup is set up, then where it lands.';
  els.step.textContent = '1 of 2 · lineup point';
  els.score.textContent = '';
  els.result.hidden = true;
  els.result.textContent = '';
  els.result.className = 'quiz-result';
  els.meta.hidden = true;
  els.meta.innerHTML = '';
  els.reveal.hidden = false;
  els.reveal.textContent = 'Reveal';
  els.next.textContent = 'Next';
  els.stage.classList.remove('revealed');
  els.pins.innerHTML = '';
  els.mk.innerHTML = '';
  Q.ar = l.ar || 0.5625;
  els.stage.style.setProperty('--qar', String(1 / Q.ar));
  els.img.onload = () => {
    if (!Q || Q.current !== l) return;
    const nw = els.img.naturalWidth, nh = els.img.naturalHeight;
    if (nw && nh) els.stage.style.setProperty('--qar', String(nw / nh));
  };
  els.img.onerror = () => {
    if (!Q || Q.current !== l) return;
    els.prompt.textContent = 'Could not load this screenshot.';
    els.result.hidden = false;
    els.result.className = 'quiz-result miss';
    els.result.textContent = 'Image failed to load. Try the next lineup.';
    els.reveal.hidden = true;
  };
  els.img.src = ctx.imageUrl(l);
  els.img.alt = 'Reference lineup on ' + ctx.mapName;
}

function pin(x, y, cls, label) {
  const d = document.createElement('span');
  d.className = 'quiz-pin ' + cls;
  d.style.left = (x * 100).toFixed(3) + '%';
  d.style.top = (y * 100).toFixed(3) + '%';
  if (label) d.setAttribute('data-label', label);
  els.pins.appendChild(d);
}

function paintPins() {
  if (!Q) return;
  els.pins.innerHTML = '';
  els.mk.innerHTML = '';
  const g = Q.guess;
  if (g.tail && g.tip) {
    els.mk.innerHTML += '<line class="user-line" x1="' + (g.tail.x * 100).toFixed(3) + '" y1="' + (g.tail.y * 100).toFixed(3) +
      '" x2="' + (g.tip.x * 100).toFixed(3) + '" y2="' + (g.tip.y * 100).toFixed(3) + '"/>';
  }
  if (Q.revealed && Q.arrow) {
    els.mk.innerHTML += '<line class="ref-line" x1="' + (Q.arrow.x1 * 100).toFixed(3) + '" y1="' + (Q.arrow.y1 * 100).toFixed(3) +
      '" x2="' + (Q.arrow.x2 * 100).toFixed(3) + '" y2="' + (Q.arrow.y2 * 100).toFixed(3) + '"/>';
  }
  if (g.tail) pin(g.tail.x, g.tail.y, 'user tail' + (Q.result ? (Q.result.tail ? ' hit' : ' miss') : ''), 'you');
  if (g.tip) pin(g.tip.x, g.tip.y, 'user tip' + (Q.result ? (Q.result.tip ? ' hit' : ' miss') : ''), 'you');
  if (Q.revealed && Q.arrow) {
    pin(Q.arrow.x1, Q.arrow.y1, 'ref tail', 'lineup');
    pin(Q.arrow.x2, Q.arrow.y2, 'ref tip', 'land');
  }
  els.stage.classList.toggle('revealed', !!Q.revealed);
}

function onClick(e) {
  if (!Q || Q.result || Q.revealed) return;
  const r = els.stage.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  const y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
  if (Q.step === 0) {
    Q.guess.tail = { x, y };
    Q.step = 1;
    els.prompt.textContent = 'Now click where it lands.';
    els.step.textContent = '2 of 2 · landing area';
    paintPins();
  } else {
    Q.guess.tip = { x, y };
    Q.step = 2;
    els.prompt.textContent = 'Answer locked.';
    evaluate();
  }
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
  els.reveal.hidden = true;
  els.next.textContent = 'Next lineup';
  els.score.textContent = r.both ? '2 / 2' : r.one ? '1 / 2' : '0 / 2';
  els.result.hidden = false;
  els.result.className = 'quiz-result ' + (r.both ? 'good' : r.one ? 'close' : 'miss');
  els.result.textContent = r.both
    ? 'Both spots hit. Reference arrow shown.'
    : r.one
      ? 'One spot hit. Reference arrow shown.'
      : 'Missed both. Reference arrow shown.';
  els.meta.hidden = false;
  els.meta.innerHTML = metaHtml(Q.current, Q.ctx);
  paintPins();
}

function evaluate() {
  Q.result = scoreGuess(Q.arrow, Q.guess);
  Q.revealed = true;
  showAnswer();
}

function reveal() {
  if (!Q || Q.result) return;
  Q.result = scoreGuess(Q.arrow, Q.guess);
  Q.revealed = true;
  els.result.textContent = 'Answer revealed before you finished.';
  showAnswer();
}

export function openQuiz(ctx) {
  if (!ctx || !ctx.lineups || !ctx.lineups.length) return;
  ensure();
  if (dialog.open) dialog.close();
  dialog.showModal();
  Q = null;
  start(ctx);
}
