// The live graph: animation, camera and pointer input around graph-art.js.

import { DENSITY_LIMIT, DRIP_TOTAL, drawScene, placeStates } from './graph-art.js';

const GROW_SECONDS = 1.9;
const MIN_ZOOM = 0.6;
const MAX_ZOOM = 9;
const TAP_SLOP = 7;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

export class GraphView {
  constructor(canvas, { onSelect, onLayer, onGrown, formatNumber }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onSelect = onSelect;
    this.onLayer = onLayer;
    this.onGrown = onGrown;
    this.formatNumber = formatNumber;
    this.report = null;
    this.camera = { zoom: 1, x: 0, y: 0 };
    this.pointers = new Map();
    this.frame = 0;
    this.resetScene();
    new ResizeObserver(() => this.resize()).observe(canvas);
    reducedMotion.addEventListener('change', () => this.wake());
    this.listen();
    this.resize();
  }

  resetScene() {
    this.idle = false;
    this.grow = 0;
    this.path = [];
    this.tone = 'pale';
    this.fill = 0;
    this.fillTarget = 0;
    this.fillSpeed = 2;
    this.dripStart = null;
    this.calmStart = null;
    this.cursor = null;
    this.selected = null;
    this.options = [];
    this.veil = false;
    this.showAhead = false;
    this.secret = false;
    this.ghost = [];
  }

  /** Shows a new report, growing from the start unless `grown`. */
  show(report, { grown = false } = {}) {
    this.report = report;
    this.resetScene();
    this.camera = { zoom: 1, x: 0, y: 0 };
    this.grown = false;
    if (grown || reducedMotion.matches) this.grow = Infinity;
    this.growSpeed = (report.layers.length + 0.6) / GROW_SECONDS;
    this.announced = 0;
    this.placeAll();
    this.wake();
  }

  /** Only the first state, before anything has run. */
  showStart(report) {
    this.show(report);
    this.idle = true;
    this.grow = 0.65;
    this.wake();
  }

  setPath(path, tone, { showAhead = false, veil = false, secret = false } = {}) {
    this.path = path;
    this.tone = tone;
    this.showAhead = showAhead;
    this.veil = veil;
    this.secret = secret;
    this.fill = Math.min(this.fill, path.length);
    this.wake();
  }

  /** Moves the filled part of the path to `step`, over `seconds` per step. */
  fillTo(step, seconds = 0.45) {
    this.fillTarget = step;
    this.fillSpeed = 1 / seconds;
    if (reducedMotion.matches || seconds === 0) this.fill = step;
    this.dripStart = null;
    this.wake();
  }

  setCursor(id) { this.cursor = id; this.wake(); }
  setSelected(id) { this.selected = id; this.wake(); }
  setGhost(path) { this.ghost = path; this.wake(); }
  setOptions(ids) { this.options = ids; this.wake(); }
  calm() { this.calmStart = performance.now() / 1000; this.wake(); }

  resize() {
    const box = this.canvas.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return;
    this.width = box.width;
    this.height = box.height;
    this.scale = Math.min(window.devicePixelRatio || 1, 2.5);
    this.canvas.width = Math.round(box.width * this.scale);
    this.canvas.height = Math.round(box.height * this.scale);
    if (this.report) this.placeAll();
    this.paint(performance.now() / 1000);
    this.wake();
  }

  placeAll() {
    if (!this.width) return;
    const dense = this.report.states.length > DENSITY_LIMIT;
    const side = dense ? 48 : 26;
    this.place = placeStates(this.report, {
      left: side,
      top: 26,
      width: this.width - side * 2,
      height: Math.max(60, this.height - (dense ? 92 : 66)),
    });
  }

  wake() {
    if (this.frame) return;
    this.last = performance.now() / 1000;
    this.frame = requestAnimationFrame((now) => this.tick(now / 1000));
  }

  tick(now) {
    this.frame = 0;
    if (!this.report || !this.place) return;
    const dt = clamp(now - this.last, 0, 0.05);
    this.last = now;
    let busy = false;
    const layers = this.report.layers.length;

    if (this.idle) {
      busy = !reducedMotion.matches;
    } else if (!this.grown) {
      this.grow += dt * this.growSpeed;
      while (this.announced < Math.min(layers, this.grow)) this.onLayer(this.announced++, layers);
      if (this.grow >= layers + 0.6) {
        this.grown = true;
        this.onGrown();
      }
      busy = true;
    }
    if (this.fill !== this.fillTarget) {
      const step = dt * this.fillSpeed;
      const left = this.fillTarget - this.fill;
      // Going back is quick; the slow part is the story going forward.
      this.fill = left > 0 ? Math.min(this.fillTarget, this.fill + step) : Math.max(this.fillTarget, this.fill - step * 3);
      busy = true;
    } else if (this.bleeding()) {
      this.dripStart ??= reducedMotion.matches ? now - DRIP_TOTAL : now;
      if (now - this.dripStart < DRIP_TOTAL) busy = true;
    }
    if (this.calmStart !== null && now - this.calmStart < 1.6) busy = !reducedMotion.matches || busy;
    if (this.options.length > 0 && !reducedMotion.matches) busy = true;

    this.paint(now);
    if (busy) this.wake();
  }

  bleeding() {
    return this.tone === 'blood' && this.path.length > 0 && this.fill === this.path.length;
  }

  paint(now) {
    const { ctx, scale, camera } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (!this.report || !this.place) return;
    ctx.setTransform(scale * camera.zoom, 0, 0, scale * camera.zoom, scale * camera.x, scale * camera.y);
    const still = reducedMotion.matches;
    const calm = this.calmStart === null ? 0 : still ? 2 : (now - this.calmStart) / 1.2;
    drawScene(ctx, {
      report: this.report,
      place: this.place,
      grow: this.grow,
      path: this.path,
      fill: this.fill,
      tone: this.tone,
      showAhead: this.showAhead,
      veil: this.veil,
      secret: this.secret,
      drip: this.bleeding() && this.dripStart !== null ? now - this.dripStart : null,
      time: still ? 0 : now,
      still,
      calm,
      cursor: this.idle ? (still ? null : 0) : this.cursor,
      selected: this.selected,
      options: this.options,
      ghost: this.ghost,
      zoom: camera.zoom,
      number: this.formatNumber,
    });
  }

  // Camera

  zoomAt(x, y, factor) {
    const zoom = clamp(this.camera.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    const real = zoom / this.camera.zoom;
    this.camera = { zoom, x: x - (x - this.camera.x) * real, y: y - (y - this.camera.y) * real };
    this.keepInSight();
  }

  pan(dx, dy) {
    this.camera.x += dx;
    this.camera.y += dy;
    this.keepInSight();
  }

  /** The graph can never be dragged completely off the screen. */
  keepInSight() {
    const { zoom } = this.camera;
    const slack = 0.65;
    this.camera.x = clamp(this.camera.x, -this.width * (zoom - 1 + slack), this.width * slack);
    this.camera.y = clamp(this.camera.y, -this.height * (zoom - 1 + slack), this.height * slack);
    this.wake();
  }

  fit() {
    this.camera = { zoom: 1, x: 0, y: 0 };
    this.wake();
  }

  /** Brings a state into the part of the view that nothing covers. */
  reveal(id, { right = 0, bottom = 0 } = {}) {
    const p = this.place.points[id];
    const x = p.x * this.camera.zoom + this.camera.x;
    const y = p.y * this.camera.zoom + this.camera.y;
    const margin = 40;
    this.pan(
      x < margin ? margin - x : x > this.width - right - margin ? this.width - right - margin - x : 0,
      y < margin ? margin - y : y > this.height - bottom - margin ? this.height - bottom - margin - y : 0,
    );
  }

  stateAt(x, y) {
    if (!this.report || !this.place || this.idle) return null;
    const wx = (x - this.camera.x) / this.camera.zoom;
    const wy = (y - this.camera.y) / this.camera.zoom;
    let best = null;
    let distance = Math.max(22, this.place.radius * this.camera.zoom + 10) / this.camera.zoom;
    this.place.points.forEach((p, id) => {
      const d = Math.hypot(p.x - wx, p.y - wy);
      if (d < distance) {
        distance = d;
        best = id;
      }
    });
    return best;
  }

  listen() {
    const { canvas, pointers } = this;
    const at = (event) => {
      const box = canvas.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };
    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, at(event));
      if (pointers.size === 1) this.press = { ...at(event), moved: false };
      else if (this.press) this.press.moved = true;
    });
    canvas.addEventListener('pointermove', (event) => {
      const before = pointers.get(event.pointerId);
      if (!before) return;
      const now = at(event);
      if (pointers.size === 1) {
        if (Math.hypot(now.x - this.press.x, now.y - this.press.y) > TAP_SLOP) this.press.moved = true;
        if (this.press.moved) this.pan(now.x - before.x, now.y - before.y);
      } else if (pointers.size === 2) {
        const [other] = [...pointers].filter(([id]) => id !== event.pointerId).map(([, p]) => p);
        const was = Math.hypot(before.x - other.x, before.y - other.y) || 1;
        const is = Math.hypot(now.x - other.x, now.y - other.y) || 1;
        this.zoomAt((now.x + other.x) / 2, (now.y + other.y) / 2, is / was);
        this.pan((now.x - before.x) / 2, (now.y - before.y) / 2);
      }
      pointers.set(event.pointerId, now);
    });
    const release = (event) => {
      if (!pointers.delete(event.pointerId) || pointers.size > 0) return;
      if (event.type === 'pointerup' && this.press && !this.press.moved) {
        this.onSelect(this.stateAt(this.press.x, this.press.y));
      }
      this.press = null;
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      const { x, y } = at(event);
      this.zoomAt(x, y, Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0016)));
    }, { passive: false });
  }
}
