/* Camera owns view (in rotated map space), rotation, screen mapping and the
   transient CSS transform. While a gesture is active the SVG keeps the last
   committed viewBox and a CSS transform maps it to the live view. After 120ms
   idle the live view is committed to the viewBox and the transform is cleared,
   so strokes/art re-render at their natural size. */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const norm = d => ((d % 360) + 360) % 360;
function rotateScreen(x, y, rot, rect) {
  if (!rot) return { x, y };
  const a = rot * Math.PI / 180;
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const dx = x - cx, dy = y - cy;
  return { x: cx + dx * Math.cos(a) - dy * Math.sin(a), y: cy + dx * Math.sin(a) + dy * Math.cos(a) };
}

export class Camera {
  constructor(svg, opts = {}) {
    this.svg = svg;
    this.view = { x: opts.x || 0, y: opts.y || 0, w: opts.w || 100 };
    this.committed = { ...this.view };
    this.rot = norm(opts.rot || 0);
    this.screenRot = opts.screenRot !== false;
    this.rect = svg.getBoundingClientRect();
    this.gesture = false;
    this.timer = 0;
    this.rotTimer = 0;
    this.onChange = null;
    this.onCommit = null;
    this.apply(false);
  }
  measure() {
    this.rect = this.svg.getBoundingClientRect();
    return this.rect;
  }
  rotatePoint(x, y) {
    if (!this.rot) return { x, y };
    const a = this.rot * Math.PI / 180;
    const dx = x - 50, dy = y - 50;
    return { x: 50 + dx * Math.cos(a) - dy * Math.sin(a), y: 50 + dx * Math.sin(a) + dy * Math.cos(a) };
  }
  unrotatePoint(x, y) {
    if (!this.rot) return { x, y };
    const a = -this.rot * Math.PI / 180;
    const dx = x - 50, dy = y - 50;
    return { x: 50 + dx * Math.cos(a) - dy * Math.sin(a), y: 50 + dx * Math.sin(a) + dy * Math.cos(a) };
  }
  toScreen(x, y) {
    if (!this.rect) this.measure();
    if (this.screenRot) {
      const sx = this.rect.left + (x - this.view.x) / this.view.w * this.rect.width;
      const sy = this.rect.top + (y - this.view.y) / this.view.w * this.rect.height;
      return rotateScreen(sx, sy, this.rot, this.rect);
    }
    const q = this.rotatePoint(x, y);
    return {
      x: this.rect.left + (q.x - this.view.x) / this.view.w * this.rect.width,
      y: this.rect.top + (q.y - this.view.y) / this.view.w * this.rect.height
    };
  }
  fromScreen(clientX, clientY) {
    if (!this.rect) this.measure();
    if (this.screenRot) {
      const p = rotateScreen(clientX, clientY, -this.rot, this.rect);
      return {
        x: this.view.x + (p.x - this.rect.left) / this.rect.width * this.view.w,
        y: this.view.y + (p.y - this.rect.top) / this.rect.height * this.view.w
      };
    }
    const qx = this.view.x + (clientX - this.rect.left) / this.rect.width * this.view.w;
    const qy = this.view.y + (clientY - this.rect.top) / this.rect.height * this.view.w;
    return this.unrotatePoint(qx, qy);
  }
  apply(transient = this.gesture) {
    if (!this.svg) return;
    if (transient && this.gesture) {
      const c = this.committed, v = this.view;
      if (!this.rect) this.measure();
      const s = c.w / v.w;
      const tx = (c.x - v.x) / v.w * this.rect.width;
      const ty = (c.y - v.y) / v.w * this.rect.height;
      this.svg.setAttribute('viewBox', c.x + ' ' + c.y + ' ' + c.w + ' ' + c.w);
      this.svg.style.transformOrigin = '0 0';
      this.svg.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + s + ')';
      this.svg.style.willChange = 'transform';
    } else {
      this.svg.setAttribute('viewBox', this.view.x + ' ' + this.view.y + ' ' + this.view.w + ' ' + this.view.w);
      this.svg.style.transform = '';
      this.svg.style.transformOrigin = '0 0';
      this.svg.style.willChange = '';
    }
  }
  setView(v, { gesture = true } = {}) {
    const w = clamp(v.w, 12.5, 100);
    const x = clamp(v.x, 0, 100 - w);
    const y = clamp(v.y, 0, 100 - w);
    if (gesture) {
      if (!this.gesture) {
        this.committed = { ...this.view };
        this.gesture = true;
      }
      this.view.x = x; this.view.y = y; this.view.w = w;
      this.apply(true);
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.commit(), 120);
    } else {
      this.gesture = false;
      clearTimeout(this.timer);
      this.view.x = x; this.view.y = y; this.view.w = w;
      this.committed = { ...this.view };
      this.apply(false);
    }
    if (this.onChange) this.onChange();
  }
  commit() {
    if (!this.gesture) return;
    clearTimeout(this.timer);
    this.gesture = false;
    this.committed = { ...this.view };
    this.apply(false);
    if (this.onCommit) this.onCommit();
  }
  zoomAt(clientX, clientY, factor) {
    const p = this.fromScreen(clientX, clientY);
    const q = this.screenRot ? p : this.rotatePoint(p.x, p.y);
    const c = this.view;
    const w = clamp(c.w * factor, 12.5, 100);
    const k = w / c.w;
    this.setView({ x: q.x - (q.x - c.x) * k, y: q.y - (q.y - c.y) * k, w });
    return this.view;
  }
  panScreen(dx, dy) {
    const w = this.view.w;
    this.setView({ x: this.view.x - dx * w / this.rect.width, y: this.view.y - dy * w / this.rect.height, w });
  }
  setRot(deg, { animate = false } = {}) {
    this.rot = norm(deg);
    document.documentElement.style.setProperty('--rot', this.rot + 'deg');
    const root = this.svg && this.svg.id === 'map' ? document.querySelector('#mapRot') : null;
    if (root) {
      if (animate) {
        root.classList.add('rotating');
        clearTimeout(this.rotTimer);
        this.rotTimer = setTimeout(() => root.classList.remove('rotating'), 220);
      } else {
        root.classList.remove('rotating');
      }
    }
    this.measure();
    if (this.onChange) this.onChange();
  }
  rotateView(deg) {
    /* rotate the map around its centre while keeping the same visible window */
    this.setRot(deg);
  }
}
