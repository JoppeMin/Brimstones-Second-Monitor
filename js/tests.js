import { MAPS, MAP_ORIENTATION, STANCE, SRC_RE, sanitize, sanitizeLabel, clusters, isSynthetic, persistable } from './data.js';
import { arrowOf, fromOf, scoreImage, scoreMap, targetOf, pickQuiz } from './quiz.js';

const out = document.getElementById('out');
let pass = 0, fail = 0;

function row(ok, name, detail = '') {
  const el = document.createElement('div');
  el.className = 'trow ' + (ok ? 'ok' : 'fail');
  el.textContent = (ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' — ' + detail : '');
  out.appendChild(el);
  if (ok) pass++; else fail++;
}
function eq(a, b, name) { row(Object.is(a, b), name, 'got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b)); }

/* ---- sanitize: valid + normalisation ---- */
const good = sanitize({
  id: 'l1', map: 'ascent', from: [10, 20], to: [30, 40],
  stance: 'jump', time: 5.5, desc: '  stand  by the box ',
  image: { src: 'img/lineups/l1.webp', ar: 0.5 },
  marks: [{ k: 'circle', x: 0.5, y: 0.5 }, { k: 'arrow', x1: -1, y1: 0, x2: 2, y2: 1 }],
  created: 1234
}, true);
row(!!good, 'sanitize valid record');
eq(good && good.map, 'ascent', 'sanitize map');
eq(good && good.from[0], 10, 'sanitize from');
eq(good && good.to[1], 40, 'sanitize to');
eq(good && good.stance, 'jump', 'sanitize stance');
eq(good && good.time, 5.5, 'sanitize time');
eq(good && good.desc, 'stand by the box', 'sanitize desc trim');
eq(good && good.ar, 0.5, 'sanitize ar');
eq(good && good.src, 'img/lineups/l1.webp', 'sanitize webp src');
eq(good && good.marks.length, 1, 'sanitize drops circle, keeps arrow');
eq(good && good.marks[0].x1, 0, 'sanitize clamps marks');
eq(good && good.marks[0].x2, 1, 'sanitize clamps marks high');
eq(good && good.created, 1234, 'sanitize created');

const old = sanitize({
  id: 'l2', map: 'bind', from: [1, 2], to: [3, 4],
  image: { src: 'img/lineups/l2.png', ar: 0.5625 }
}, true);
eq(old && old.src, 'img/lineups/l2.png', 'sanitize old png src');
eq(old && old.desc, '', 'sanitize missing desc');
eq(old && old.stance, 'walk', 'sanitize default stance');
eq(old && old.time, null, 'sanitize missing time');

eq(sanitize(null, true), null, 'sanitize null');
eq(sanitize({ map: 'nope', from: [1, 2], to: [3, 4] }, true), null, 'sanitize bad map');
eq(sanitize({ id: 'l3', map: 'ascent', to: [3, 4] }, true), null, 'sanitize missing from');
eq(sanitize({ map: 'ascent', from: [1, 2], to: [3, 4] }, true), null, 'sanitize strict requires id');
row(!!sanitize({ map: 'ascent', from: [1, 2], to: [3, 4] }, false), 'sanitize non-strict generates id');

/* ---- sanitizeLabel ---- */
const lab = sanitizeLabel({ id: 'g1', map: 'ascent', text: '  A   Main  ', x: 30.55, y: 62.44 }, true);
row(!!lab, 'sanitizeLabel valid');
eq(lab && lab.text, 'A Main', 'label text collapsed');
eq(lab && lab.x, 30.6, 'label x rounded');
eq(lab && lab.y, 62.4, 'label y rounded');
eq(sanitizeLabel({ id: 'g2', map: 'nope', text: 'x', x: 1, y: 1 }, true), null, 'label bad map');
eq(sanitizeLabel({ map: 'ascent', text: 'x', x: 1, y: 1 }, true), null, 'label strict id');
eq(sanitizeLabel({ id: 'g3', map: 'ascent', text: '   ', x: 1, y: 1 }, true), null, 'label empty text');
eq(sanitizeLabel({ id: 'g4', map: 'ascent', text: 'x'.repeat(40), x: 1, y: 1 }, true).text.length, 24, 'label text max 24');

/* ---- clusters ---- */
const items = [
  { id: 'a', to: [10, 10], created: 3 },
  { id: 'b', to: [10.3, 10.2], created: 2 },
  { id: 'c', to: [50, 50], created: 1 }
];
const cs = clusters(items, 'to', 0.76);
eq(cs.length, 2, 'clusters splits far points');
eq(cs[0].n, 2, 'clusters count');
eq(cs[0].items.length, 2, 'clusters items');
eq(Math.round(cs[0].x * 100) / 100, 10.15, 'clusters centroid x');
eq(Math.round(cs[0].y * 100) / 100, 10.1, 'clusters centroid y');
eq(cs[1].n, 1, 'clusters single');

/* ---- synthetic stress records never export ---- */
const realLine = { id: 'real', map: 'ascent', from: [1, 2], to: [3, 4] };
const fakeLine = { id: 'fake', map: 'ascent', from: [5, 6], to: [7, 8], synthetic: true };
eq(isSynthetic(fakeLine), true, 'isSynthetic flags synthetic');
eq(isSynthetic(realLine), false, 'isSynthetic leaves real records');
eq(persistable([realLine, fakeLine]).length, 1, 'persistable drops synthetic records');
eq(persistable([realLine, fakeLine])[0].id, 'real', 'persistable keeps the real record');
eq(persistable([fakeLine]).length, 0, 'persistable can be empty');
eq(persistable(null).length, 0, 'persistable handles null');

/* ---- per-map auto orientation table ---- */
eq(MAP_ORIENTATION.split, 90, 'orientation split');
eq(MAP_ORIENTATION.icebox, 270, 'orientation icebox');
eq(MAP_ORIENTATION.bind, 0, 'orientation bind');
eq(Object.keys(MAP_ORIENTATION).length, Object.keys(MAPS).length, 'orientation covers every map');
eq(Object.keys(MAP_ORIENTATION).every(k => MAPS[k]), true, 'orientation keys are real maps');

/* ---- quiz: screenshot arrow end + map start/end ---- */
const qArrow = { x1: .2, y1: .3, x2: .7, y2: .6 };
const qStart = { x: 20, y: 30 };
const qTarget = { x: 70, y: 60 };
eq(scoreImage(qArrow, { x: .71, y: .61 }, .05).hit, true, 'quiz image hit at reference point');
eq(scoreImage(qArrow, { x: .2, y: .3 }, .05).hit, false, 'quiz image click at arrow start is a miss');
eq(scoreMap(qStart, { x: 21, y: 31 }, 5).hit, true, 'quiz map start hit');
eq(scoreMap(qTarget, { x: 71, y: 61 }, 5).hit, true, 'quiz map end hit');
eq(scoreMap(qTarget, { x: 40, y: 40 }, 5).hit, false, 'quiz map miss away from end');
eq(targetOf({ to: [12, 34] }).x, 12, 'quiz end reads map coords');
eq(fromOf({ from: [12, 34] }).x, 12, 'quiz start reads map coords');
eq(targetOf({ to: [1] }), null, 'quiz rejects malformed end');
eq(fromOf({ from: [1] }), null, 'quiz rejects malformed start');
eq(arrowOf({ marks: [{ k: 'line' }, { k: 'arrow', x1: .1, y1: .2, x2: .3, y2: .4 }] }).x1, .1, 'quiz uses the first arrow mark');
const qMark = { k: 'arrow', ...qArrow };
eq(pickQuiz([{ id: 'a', marks: [qMark], from: [20, 30], to: [70, 60] }, { id: 'b', marks: [] }], 'a', () => 0).id, 'a', 'quiz ignores lineups without arrow/start/end');
eq(pickQuiz([{ id: 'a', marks: [qMark], from: [20, 30], to: [70, 60] }, { id: 'b', marks: [qMark], from: [10, 10], to: [40, 40] }], 'a', () => 0).id, 'b', 'quiz avoids repeating the last lineup');
eq(pickQuiz([], null, () => 0), null, 'quiz handles no candidates');

/* ---- summary ---- */
const sum = document.createElement('div');
sum.className = 'testsum';
sum.textContent = pass + ' passed, ' + fail + ' failed';
out.appendChild(sum);
document.title = (fail ? 'FAIL ' : 'PASS ') + '— LINEUP LARRY\'S LAIR TESTS';
