import { DRIP_TOTAL, drawScene, placeStates } from './graph-art.js';
import { writeLocation } from './location.js';

const WIDTH = 1200;
const HEIGHT = 675;
const MARGIN = 56;
const COLUMN = 452;

const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif';
const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const DROP = 'M12 2.5c4.2 6 6.8 9.2 6.8 12.7a6.8 6.8 0 0 1-13.6 0C5.2 11.7 7.8 8.5 12 2.5z';
const X_ICON = 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z';

export function shareLink({ bug, version, actors, language }, base) {
  return base + writeLocation({ bug, version, actors, language });
}

export function shareText(translator, narrator, report, link) {
  const bug = narrator.text('name');
  const line = report.verdict === 'violated'
    ? translator.text('share.broken', { bug, states: report.states.length, count: report.witness.length })
    : report.verdict === 'proved'
      ? translator.text('share.fixed', { bug, states: report.provedStates, violations: report.violations })
      : `${bug}. ${translator.text('verdict.not-proved', { count: report.states.length })}.`;
  return `${line}\n${link}\n${translator.text('share.by')}`;
}

function wrap(ctx, text, width) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const longer = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(longer).width > width) {
      lines.push(line);
      line = word;
    } else {
      line = longer;
    }
  }
  lines.push(line);
  return lines;
}

/** Writes wrapped text, shrinking it until it fits, and returns the y below it. */
function write(ctx, text, { y, size, lineHeight, maxLines, font, color, width = COLUMN }) {
  let lines;
  let at = size;
  for (; at > 14; at -= 1) {
    ctx.font = font(at);
    lines = wrap(ctx, text, width);
    if (lines.length <= maxLines && lines.every((line) => ctx.measureText(line).width <= width)) break;
  }
  ctx.fillStyle = color;
  for (const line of lines) {
    y += at * lineHeight;
    ctx.fillText(line, MARGIN, y);
  }
  return y;
}

function icon(ctx, path, x, y, size, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.fillStyle = color;
  ctx.fill(new Path2D(path));
  ctx.restore();
}

/** The 1200 x 675 picture: the graph, the bug, the real numbers and the signature. */
export function drawPoster(translator, narrator, report) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0b090d';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const violated = report.verdict === 'violated';
  const proved = report.verdict === 'proved';
  const left = MARGIN + COLUMN + 40;
  drawScene(ctx, {
    report,
    place: placeStates(report, { left, top: 60, width: WIDTH - left - 50, height: HEIGHT - 135 }),
    grow: Infinity,
    path: violated ? report.witness : [],
    fill: report.witness.length,
    tone: violated ? 'blood' : 'pale',
    calm: proved ? 2 : 0,
    drip: violated ? DRIP_TOTAL : null,
    zoom: 1,
    number: (value) => translator.number(value),
  });

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  icon(ctx, DROP, MARGIN - 4, 48, 28, '#ff3148');
  ctx.font = `600 28px ${SERIF}`;
  ctx.fillStyle = '#ece6ef';
  ctx.fillText('Heisenbleed', MARGIN + 30, 72);

  const verdict = narrator.verdict(report);
  let y = write(ctx, narrator.text('name'), {
    y: 148, size: 66, lineHeight: 1.05, maxLines: 2, color: '#ffffff', font: (s) => `600 ${s}px ${SERIF}`,
  });
  y = write(ctx, verdict.title, {
    y: y + 16, size: 28, lineHeight: 1.35, maxLines: 6, color: proved ? '#7ed6df' : '#ece6ef', font: (s) => `400 ${s}px ${SANS}`,
  });
  const numbers = violated
    ? translator.text('share.image-numbers', { states: report.states.length, count: report.witness.length })
    : verdict.detail;
  write(ctx, numbers, {
    y: y + 18, size: 23, lineHeight: 1.35, maxLines: 3, color: violated ? '#ff7583' : '#a79eae', font: (s) => `600 ${s}px ${SANS}`,
  });

  icon(ctx, X_ICON, MARGIN, HEIGHT - 74, 24, '#ece6ef');
  ctx.font = `500 23px ${SANS}`;
  ctx.fillStyle = '#ece6ef';
  ctx.fillText('@felipebossolani', MARGIN + 36, HEIGHT - 54);
  return canvas;
}

export function toPng(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('no image'))), 'image/png');
  });
}

export function download(file) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
