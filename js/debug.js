/* Dev-only instrumentation. Everything is created only when ?debug=1 is present.
   When DEBUG is false, exported functions return immediately and no observer/timer/DOM
   is created. */

export const DEBUG = new URLSearchParams(location.search).get('debug') === '1';

const counters = { drawMap: 0, renderAll: 0, sync: 0, render: 0, pointers: 0 };
let ptrWindow = 0, ptrBase = 0, ptrLast = 0, longCount = 0, longMax = 0, longTotal = 0, cls = 0;
const loaf = { n: 0, duration: 0, script: 0, style: 0, paint: 0 };
let el = null, timer = 0, started = false;

export function tick(name) {
  if (!DEBUG) return;
  if (counters[name] !== undefined) counters[name]++;
  else counters[name] = 1;
}

export function pointerTick() {
  if (!DEBUG) return;
  counters.pointers++;
}

export function debugStart() {
  if (!DEBUG || started) return;
  started = true;
  el = document.getElementById('dbg');
  if (!el) return;
  el.hidden = false;

  if ('PerformanceObserver' in window) {
    try {
      new PerformanceObserver(list => {
        for (const e of list.getEntries()) {
          longCount++;
          longTotal += e.duration;
          if (e.duration > longMax) longMax = e.duration;
        }
      }).observe({ type: 'longtask', buffered: true });
    } catch (e) { /* longtask unsupported */ }
    try {
      new PerformanceObserver(list => {
        for (const e of list.getEntries()) {
          if (!e.hadRecentInput) cls += e.value;
        }
      }).observe({ type: 'layout-shift', buffered: true });
    } catch (e) { /* layout-shift unsupported */ }
    try {
      new PerformanceObserver(list => {
        for (const e of list.getEntries()) {
          loaf.n++;
          loaf.duration = e.duration;
          loaf.script = (e.scripts || []).reduce((n, s) => n + (s.duration || 0), 0);
          const start = e.startTime;
          const renderStart = e.renderStart || (start + e.duration);
          const styleStart = e.styleAndLayoutStart || renderStart;
          loaf.style = Math.max(0, renderStart - styleStart);
          loaf.paint = Math.max(0, e.duration - loaf.script - (renderStart - start));
        }
      }).observe({ type: 'long-animation-frame', buffered: true });
    } catch (e) { /* LoAF unsupported */ }
  }

  if (!('requestAnimationFrame' in window)) return;
  const update = () => {
    if (!el) return;
    const nodes = document.getElementById('map');
    const n = nodes ? nodes.querySelectorAll('*').length : 0;
    const now = performance.now();
    if (now - ptrLast >= 1000) {
      ptrWindow = counters.pointers - ptrBase;
      ptrBase = counters.pointers;
      ptrLast = now;
    }
    el.textContent =
      'drawMap ' + counters.drawMap +
      ' | renderAll ' + counters.renderAll +
      ' | sync ' + counters.sync +
      ' | render ' + counters.render +
      ' | svg ' + n +
      ' | ptr/s ' + ptrWindow +
      ' | long ' + longCount + ' (max ' + (longMax ? longMax.toFixed(1) : '0') + 'ms)' +
      ' | cls ' + cls.toFixed(3) +
      ' | loaf ' + loaf.n + ' last ' + loaf.duration.toFixed(1) +
      'ms script ' + loaf.script.toFixed(1) +
      ' style/layout ' + loaf.style.toFixed(1) +
      ' paint ' + loaf.paint.toFixed(1);
  };
  timer = setInterval(update, 250);
  update();
}

export function debugStop() {
  if (timer) clearInterval(timer);
  timer = 0;
}
