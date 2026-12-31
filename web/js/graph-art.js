// Draws a report on a 2D canvas. Pure: the same scene always gives the same picture, on the page and
// in the shared image. Red is used for the bug and nothing else.

import { letterOf } from './catalog.js';

export const DENSITY_LIMIT = 400;

export const ACTOR_COLORS = ['#f0c987', '#b7a6ff', '#a3d9a5', '#8fc7ff'];

const PALE = '232, 224, 236';
const CALM = '126, 214, 223';
const CELL = '#17131b';
const BLOOD_DARK = '#6e0716';
const BLOOD = '#d1122c';
const BLOOD_BRIGHT = '#ff3148';
const BLOOD_SHINE = 'rgba(255, 176, 184, 0.75)';

/** A number in 0..1 that depends only on `n`: the little irregularities of the cells. */
export function grain(n) {
  let h = Math.imul(n + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const ease = (t) => 1 - (1 - t) ** 3;

/** Places every state inside a box, keeping the engine's order and layers. */
export function placeStates(report, { left, top, width, height }) {
  const layers = report.layers.length;
  const spacing = clamp(width / report.widest, 0, 104);
  const half = (report.widest * spacing) / 2 || 1;
  const bow = 0.3;
  const gap = clamp(height / (layers - 1 + bow), 0, 112);
  const radius = clamp(Math.min(spacing * 0.27, gap * 0.2), 1.4, 13);
  const usedHeight = gap * (layers - 1 + bow);
  const dense = report.states.length > DENSITY_LIMIT;
  const centre = left + width / 2;
  const first = top + Math.max(0, (height - usedHeight) / 2);
  const points = report.states.map((state) => {
    const x = (state.x / 1000) * spacing;
    const wobble = dense ? 0 : (grain(state.id) - 0.5) * Math.max(0, spacing - radius * 2.6) * 0.3;
    const drift = dense ? 0 : (grain(state.id + 7919) - 0.5) * gap * 0.12;
    const curve = (x / half) ** 2 * gap * bow;
    return { x: centre + x + wobble, y: first + state.depth * gap + curve + drift };
  });
  return { points, spacing, gap, radius, dense, centre, first, half, bow };
}

function curveOf(place, edge) {
  const a = place.points[edge.from];
  const b = place.points[edge.to];
  const dy = b.y - a.y;
  if (dy > place.gap * 0.3) {
    return [a, { x: a.x, y: a.y + dy * 0.5 }, { x: b.x, y: b.y - dy * 0.5 }, b];
  }
  // Edges that go sideways or back up swing out to the side.
  const side = (b.x >= a.x ? 1 : -1) * place.gap * 0.5;
  return [a, { x: a.x + side, y: a.y + place.gap * 0.5 }, { x: b.x + side, y: b.y - place.gap * 0.4 }, b];
}

function pointAt([a, b, c, d], t) {
  const u = 1 - t;
  const w0 = u * u * u;
  const w1 = 3 * u * u * t;
  const w2 = 3 * u * t * t;
  const w3 = t * t * t;
  return { x: a.x * w0 + b.x * w1 + c.x * w2 + d.x * w3, y: a.y * w0 + b.y * w1 + c.y * w2 + d.y * w3 };
}

function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
}

/**
 * scene: { report, place, grow, path, fill, tone, drip, time, selected, cursor, options, veil }
 *   grow      layers revealed so far, may be fractional
 *   path      edges to paint, in order; `fill` of them are full, may be fractional
 *   tone      'blood' for a path to the bug, 'calm' for one that works, 'pale' for one still open
 *   drip      seconds since the path filled up, or null for no drip
 *   ghost     a second path to compare with, dashed
 *   options   ids of the states the person can move to next
 *   secret    true hides which states are broken
 *   veil      true dims everything that is not on the path
 *   zoom      camera zoom, so labels keep their size
 */
export function drawScene(ctx, scene) {
  if (scene.place.dense) drawBands(ctx, scene);
  else drawWeb(ctx, scene);
  drawGhost(ctx, scene);
  drawPath(ctx, scene);
  drawMarks(ctx, scene);
}

/** The shortest path to the bug, dashed, to compare with one made by hand. */
function drawGhost(ctx, { place, ghost = [], zoom }) {
  if (ghost.length === 0) return;
  ctx.setLineDash([7 / zoom, 6 / zoom]);
  ctx.lineWidth = 2 / Math.sqrt(zoom);
  ctx.strokeStyle = 'rgba(255, 117, 131, 0.8)';
  ctx.beginPath();
  for (const edge of ghost) {
    const [a, b, c, d] = curveOf(place, edge);
    ctx.moveTo(a.x, a.y);
    ctx.bezierCurveTo(b.x, b.y, c.x, c.y, d.x, d.y);
  }
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawWeb(ctx, scene) {
  const { report, place, grow, veil, zoom } = scene;
  const quiet = veil ? 0.35 : 1;
  const alpha = clamp(26 / Math.sqrt(report.edges.length + 20) / 10, 0.1, 0.42) * quiet;
  ctx.lineWidth = Math.min(1.1, 1.1 / Math.sqrt(zoom));
  for (let depth = 0; depth < report.layers.length; depth++) {
    const t = ease(clamp(grow - depth, 0, 1));
    if (t === 0) break;
    ctx.strokeStyle = `rgba(${PALE}, ${alpha})`;
    ctx.beginPath();
    for (const state of report.layers[depth]) {
      for (const edge of state.out) {
        if (edge.from === edge.to) continue;
        const curve = curveOf(place, edge);
        ctx.moveTo(curve[0].x, curve[0].y);
        if (t === 1) {
          ctx.bezierCurveTo(curve[1].x, curve[1].y, curve[2].x, curve[2].y, curve[3].x, curve[3].y);
        } else {
          for (let i = 1; i <= 24; i++) {
            const p = pointAt(curve, (t * i) / 24);
            ctx.lineTo(p.x, p.y);
          }
        }
      }
    }
    ctx.stroke();
  }
  for (const state of report.states) {
    const t = ease(clamp((grow - state.depth + 0.35) / 0.9, 0, 1));
    if (t > 0) drawCell(ctx, scene, state, t, quiet);
  }
}

function drawCell(ctx, { report, place, secret, calm = 0 }, state, t, quiet) {
  const { x, y } = place.points[state.id];
  const r = place.radius * (0.86 + grain(state.id) * 0.28) * t;
  const color = calm > state.depth / report.layers.length ? CALM : PALE;
  if (r < 3) {
    ctx.fillStyle = `rgba(${color}, ${0.62 * quiet})`;
    circle(ctx, x, y, r);
    ctx.fill();
  } else {
    const turn = grain(state.id + 31) * Math.PI;
    ctx.fillStyle = CELL;
    ctx.strokeStyle = `rgba(${color}, ${0.62 * quiet})`;
    ctx.lineWidth = clamp(r * 0.11, 0.7, 1.4);
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.86 + grain(state.id + 5) * 0.14), turn, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = `rgba(${color}, ${0.72 * quiet})`;
    circle(ctx, x + Math.cos(turn) * r * 0.22, y + Math.sin(turn) * r * 0.22, r * 0.24);
    ctx.fill();
  }
  if (state.broken && !secret) {
    ctx.strokeStyle = `rgba(255, 49, 72, ${0.55 * t * quiet})`;
    ctx.lineWidth = 1.2;
    circle(ctx, x, y, r + 2.5);
    ctx.stroke();
  }
}

/** Past the limit, each layer is one band: as wide as its states and brighter where there are more. */
function drawBands(ctx, scene) {
  const { report, place, grow, veil, calm = 0, zoom, number = String } = scene;
  const quiet = veil ? 0.45 : 1;
  const most = report.widest;
  const spans = report.layers.map((layer, depth) => {
    const t = ease(clamp(grow - depth + 0.4, 0, 1));
    const half = Math.max(5, (layer.length / most) * place.half) * t;
    return { half, t, share: layer.length / most, y: place.first + depth * place.gap, count: layer.length };
  });
  const thick = clamp(place.gap * 0.34, 5, 20);
  const edgeAt = (span, side, u) => ({
    x: place.centre + side * span.half * u,
    y: span.y + (span.half * u / place.half) ** 2 * place.gap * place.bow,
  });
  for (let depth = 0; depth + 1 < spans.length; depth++) {
    const a = spans[depth];
    const b = spans[depth + 1];
    if (b.t === 0) break;
    const threads = Math.round(8 + 26 * Math.max(a.share, b.share));
    ctx.strokeStyle = `rgba(${PALE}, ${0.13 * b.t * quiet})`;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let i = 0; i <= threads; i++) {
      const u = (i / threads) * 2 - 1;
      const from = edgeAt(a, Math.sign(u), Math.abs(u));
      const to = edgeAt(b, Math.sign(u), Math.abs(u));
      const mid = (from.y + to.y) / 2;
      ctx.moveTo(from.x, from.y);
      ctx.bezierCurveTo(from.x, mid, to.x, mid, to.x, to.y);
    }
    ctx.stroke();
  }
  spans.forEach((span, depth) => {
    if (span.t === 0) return;
    const color = calm > depth / spans.length ? CALM : PALE;
    const bright = (0.2 + 0.5 * Math.sqrt(span.share)) * quiet;
    const left = edgeAt(span, -1, 1);
    const right = edgeAt(span, 1, 1);
    ctx.lineCap = 'round';
    for (const [width, alpha] of [[thick, bright * 0.35], [thick * 0.45, bright]]) {
      ctx.strokeStyle = `rgba(${color}, ${alpha})`;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(left.x, left.y);
      ctx.quadraticCurveTo(place.centre, 2 * span.y - left.y, right.x, right.y);
      ctx.stroke();
    }
    const size = 12 / zoom;
    ctx.font = `500 ${size}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = `rgba(${PALE}, ${0.75 * span.t})`;
    ctx.fillText(number(span.count), right.x + thick / 2 + 6 / zoom, right.y);
  });
}

function drawPath(ctx, scene) {
  const { place, path = [], fill = 0, tone, zoom } = scene;
  if (path.length === 0) return;
  const curves = path.map((edge) => curveOf(place, edge));

  // What is still ahead: a thin line, so the way stays readable while it fills.
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1.4 / Math.sqrt(zoom);
  ctx.strokeStyle = tone === 'blood' ? 'rgba(255, 49, 72, 0.45)' : `rgba(${tone === 'calm' ? CALM : PALE}, 0.5)`;
  ctx.beginPath();
  for (const [a, b, c, d] of curves) {
    ctx.moveTo(a.x, a.y);
    ctx.bezierCurveTo(b.x, b.y, c.x, c.y, d.x, d.y);
  }
  if (scene.showAhead) ctx.stroke();

  const wet = [];
  curves.forEach((curve, i) => {
    const t = clamp(fill - i, 0, 1);
    if (t === 0) return;
    const pieces = 22;
    for (let k = i === 0 ? 0 : 1; k <= pieces; k++) {
      const at = (t * k) / pieces;
      wet.push({ ...pointAt(curve, at), s: i + at });
    }
  });
  if (tone === 'blood') drawBlood(ctx, scene, wet);
  else drawPlainPath(ctx, scene, wet);
  drawPathCells(ctx, scene);
  drawChips(ctx, scene, curves);
}

function strokeLine(ctx, points, width, style) {
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();
}

function pathWidth({ place }) {
  return clamp(place.radius * 0.62, 3.2, 7.5);
}

function drawPlainPath(ctx, scene, line) {
  if (line.length < 2) return;
  const color = scene.tone === 'calm' ? CALM : PALE;
  const width = pathWidth(scene) * 0.62;
  strokeLine(ctx, line, width * 2.6, `rgba(${color}, 0.13)`);
  strokeLine(ctx, line, width, `rgba(${color}, 0.92)`);
}

function drawBlood(ctx, scene, line) {
  if (line.length < 2) return;
  const width = pathWidth(scene);
  strokeLine(ctx, line, width * 4, 'rgba(209, 18, 44, 0.07)');
  strokeLine(ctx, line, width * 2.7, 'rgba(209, 18, 44, 0.10)');
  strokeLine(ctx, line, width * 1.8, 'rgba(209, 18, 44, 0.16)');
  // The stream swells and thins a little along the way, like something thick running down.
  for (const [scale, style] of [[1.25, BLOOD_DARK], [0.92, BLOOD], [0.5, BLOOD_BRIGHT]]) {
    ctx.strokeStyle = style;
    for (let i = 1; i < line.length; i++) {
      const swell = 1 + 0.2 * Math.sin(line[i].s * 7.3) + 0.1 * Math.sin(line[i].s * 17.1);
      ctx.lineWidth = width * scale * swell;
      ctx.beginPath();
      ctx.moveTo(line[i - 1].x, line[i - 1].y);
      ctx.lineTo(line[i].x, line[i].y);
      ctx.stroke();
    }
  }
  const shine = line.map((p) => ({ x: p.x - width * 0.2, y: p.y }));
  strokeLine(ctx, shine, width * 0.14, BLOOD_SHINE);
  // The rounded front of the stream.
  const head = line.at(-1);
  if (scene.fill < scene.path.length) {
    ctx.fillStyle = BLOOD_BRIGHT;
    circle(ctx, head.x, head.y, width * 0.95);
    ctx.fill();
  }
}

function drawPathCells(ctx, scene) {
  const { report, place, path, fill, tone, drip, time = 0 } = scene;
  const size = Math.max(place.radius, 6.5);
  const ids = [path[0].from, ...path.map((edge) => edge.to)];
  ids.forEach((id, step) => {
    const level = clamp((fill - step + 0.3) / 0.3, 0, 1);
    if (level === 0) return;
    const p = place.points[id];
    const last = step === ids.length - 1;
    const broken = tone === 'blood' && last && report.states[id].broken;
    if (tone !== 'blood') {
      const color = tone === 'calm' ? CALM : PALE;
      ctx.fillStyle = '#131016';
      circle(ctx, p.x, p.y, size * 0.95);
      ctx.fill();
      ctx.fillStyle = `rgba(${color}, ${0.85 * level})`;
      circle(ctx, p.x, p.y, size * 0.8);
      ctx.fill();
      return;
    }
    if (!broken) {
      drawTrickle(ctx, scene, p, id, step);
      drawBloodCell(ctx, p, size, level);
      return;
    }
    const beat = drip === null ? 0 : Math.sin(time * 2.1) * 0.035;
    const big = size * (1.42 + beat);
    const glow = ctx.createRadialGradient(p.x, p.y, big * 0.6, p.x, p.y, big * 3.4);
    glow.addColorStop(0, `rgba(255, 49, 72, ${0.34 * level})`);
    glow.addColorStop(1, 'rgba(255, 49, 72, 0)');
    ctx.fillStyle = glow;
    circle(ctx, p.x, p.y, big * 3.4);
    ctx.fill();
    if (drip !== null) drawDrip(ctx, p, big, drip);
    drawBloodCell(ctx, p, big, level);
  });
}

/** A cell filling with liquid from the bottom up. */
function drawBloodCell(ctx, p, r, level) {
  ctx.fillStyle = '#17090d';
  circle(ctx, p.x, p.y, r);
  ctx.fill();
  ctx.save();
  circle(ctx, p.x, p.y, r);
  ctx.clip();
  const body = ctx.createLinearGradient(0, p.y - r, 0, p.y + r);
  body.addColorStop(0, BLOOD_BRIGHT);
  body.addColorStop(1, '#95091f');
  ctx.fillStyle = body;
  ctx.fillRect(p.x - r, p.y + r - 2 * r * level, 2 * r, 2 * r);
  ctx.restore();
  ctx.strokeStyle = '#ff6474';
  ctx.lineWidth = Math.max(0.8, r * 0.1);
  circle(ctx, p.x, p.y, r);
  ctx.stroke();
  if (level === 1) {
    ctx.fillStyle = BLOOD_SHINE;
    ctx.beginPath();
    ctx.ellipse(p.x - r * 0.34, p.y - r * 0.4, r * 0.24, r * 0.14, -0.7, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Thin runs of liquid below the cells the path went through. */
function drawTrickle(ctx, { place, fill }, p, id, step) {
  const t = ease(clamp((fill - step - 0.3) / 1.4, 0, 1));
  const length = place.gap * (0.16 + 0.26 * grain(id + 101)) * t;
  if (length < 3) return;
  const x = p.x + (grain(id + 57) - 0.5) * place.radius;
  const width = clamp(place.radius * 0.22, 1.2, 2.8);
  const top = p.y + place.radius * 0.6;
  strokeLine(ctx, [{ x, y: top }, { x, y: top + length }], width, BLOOD);
  ctx.fillStyle = BLOOD;
  circle(ctx, x, top + length, width * 0.95);
  ctx.fill();
}

const DRIP_SECONDS = 2.8;
const DRIP_COUNT = 5;
export const DRIP_TOTAL = DRIP_SECONDS * DRIP_COUNT;

/** A drop swells under the broken state, falls and fades. After a few, one stays hanging. */
function drawDrip(ctx, p, r, seconds) {
  const over = seconds >= DRIP_TOTAL;
  const t = over ? 0.42 : (seconds % DRIP_SECONDS) / DRIP_SECONDS;
  const swell = ease(clamp(t / 0.5, 0, 1));
  const fall = clamp((t - 0.5) / 0.5, 0, 1);
  const size = r * 0.36 * (0.4 + 0.6 * swell);
  const neck = p.y + r * 0.85;
  const y = neck + r * 0.75 * swell + fall * fall * r * 7;
  ctx.globalAlpha = 1 - clamp((fall - 0.55) / 0.45, 0, 1);
  ctx.fillStyle = BLOOD_BRIGHT;
  ctx.beginPath();
  const tip = fall > 0 ? y - size * 2.3 : neck - 2;
  ctx.moveTo(p.x, tip);
  ctx.bezierCurveTo(p.x + size * 0.3, y - size * 1.2, p.x + size, y - size * 0.7, p.x + size, y);
  ctx.arc(p.x, y, size, 0, Math.PI);
  ctx.bezierCurveTo(p.x - size, y - size * 0.7, p.x - size * 0.3, y - size * 1.2, p.x, tip);
  ctx.fill();
  ctx.fillStyle = BLOOD_SHINE;
  circle(ctx, p.x - size * 0.32, y - size * 0.1, size * 0.18);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** Who moved, on each step of the path. */
function drawChips(ctx, { path, fill, zoom, place }, curves) {
  const r = clamp(place.gap * 0.17, 7, 9.5) / Math.sqrt(zoom);
  ctx.font = `700 ${r * 1.25}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  path.forEach((edge, i) => {
    const t = clamp((fill - i - 0.5) / 0.2, 0, 1);
    if (t === 0) return;
    const p = pointAt(curves[i], 0.5);
    const side = curves[i][3].x >= curves[i][0].x ? 1 : -1;
    const x = p.x + side * (r + pathWidth({ place }) + 3 / zoom);
    ctx.globalAlpha = t;
    ctx.fillStyle = '#0d0a10';
    ctx.strokeStyle = ACTOR_COLORS[edge.actor];
    ctx.lineWidth = 1.4 / Math.sqrt(zoom);
    circle(ctx, x, p.y, r);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = ACTOR_COLORS[edge.actor];
    ctx.fillText(letterOf(edge.actor), x, p.y + r * 0.08);
    ctx.globalAlpha = 1;
  });
}

function drawMarks(ctx, { place, selected, cursor, options = [], time = 0, zoom, still }) {
  const base = Math.max(place.radius, 6.5);
  for (const id of options) {
    const p = place.points[id];
    const beat = still ? 0 : (Math.sin(time * 3.2) + 1) * 1.5;
    ctx.fillStyle = 'rgba(232, 224, 236, 0.92)';
    circle(ctx, p.x, p.y, base * 0.62);
    ctx.fill();
    ctx.strokeStyle = 'rgba(232, 224, 236, 0.55)';
    ctx.lineWidth = 1.2 / Math.sqrt(zoom);
    circle(ctx, p.x, p.y, base + 2 + beat);
    ctx.stroke();
  }
  for (const [id, gap, style] of [[cursor, 5, '#ffffff'], [selected, 8, 'rgba(255, 255, 255, 0.85)']]) {
    if (id === null || id === undefined) continue;
    const p = place.points[id];
    ctx.strokeStyle = style;
    ctx.lineWidth = 1.8 / Math.sqrt(zoom);
    if (id === selected) ctx.setLineDash([4 / zoom, 4 / zoom]);
    circle(ctx, p.x, p.y, base * 1.2 + gap);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}
