// Records the demo video into web/media/, frame by frame on a clock this script controls.
// Needs ffmpeg. Usage: node tools/make-video.mjs
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { openBrowser, openPage } from './browser.mjs';

const FPS = 30;
const SPEED = 1.5; // How fast the page's own animations run, unless a scene sets its own.
const SCREEN = { viewport: { width: 1200, height: 675 }, deviceScaleFactor: 1.6, locale: 'en-US' };
const OUT = 'build/video';

/** Replaces the page's animation clock with one that only moves when told to. */
function takeOverClock() {
  let now = 1000;
  let waiting = new Map();
  let ids = 0;
  performance.now = () => now;
  window.requestAnimationFrame = (callback) => { waiting.set(++ids, callback); return ids; };
  window.cancelAnimationFrame = (id) => waiting.delete(id);
  window.advance = (ms) => {
    for (const part of [ms / 2, ms / 2]) {
      now += part;
      const due = waiting;
      waiting = new Map();
      for (const callback of due.values()) callback(now);
    }
    for (const animation of document.getAnimations()) {
      animation.pause();
      animation.currentTime = (animation.currentTime ?? 0) + ms;
      if (animation.currentTime >= animation.effect.getComputedTiming().endTime) animation.finish();
    }
  };
}

const SERIF = '"Iowan Old Style", Palatino, Georgia, serif';
const DROP = 'M12 2.5c4.2 6 6.8 9.2 6.8 12.7a6.8 6.8 0 0 1-13.6 0C5.2 11.7 7.8 8.5 12 2.5z';

/** A liquid edge: a flat top whose underside hangs in rounded drips at fixed places. */
function liquid(depth, drips) {
  let path = `M0 0H1200V${depth}`;
  for (const [x, width, length] of drips) {
    const [left, right, end] = [x - width, x + width, depth + length];
    path += `H${right + width}Q${right} ${depth} ${right} ${depth + width}V${end}A${width} ${width} 0 0 1 ${left} ${end}V${depth + width}Q${left} ${depth} ${left - width} ${depth}`;
  }
  return `${path}H0Z`;
}

const EDGE = liquid(3, [[832, 2, 7], [790, 4, 13], [752, 2, 5], [12, 3, 12]]);
const POOL = liquid(16, [[1130, 9, 74], [1062, 5, 30], [958, 7, 52], [846, 4, 20], [352, 5, 34], [262, 8, 66], [176, 4, 24], [84, 10, 96]]);

// The Double Spend graph, as on the page, ending in the logo's drop.
const NODES = [[600, 62], [546, 124], [636, 186], [570, 248]];
const VEIN = 'M600 0V62C600 96 546 90 546 124S636 152 636 186S570 214 570 248S600 280 600 312';
const FAINT = 'M600 62C600 96 704 90 704 124S636 152 636 186M704 124C704 158 780 152 780 186S812 214 812 248M546 124C546 158 446 152 446 186S400 214 400 248M636 186C636 220 700 214 700 248S600 278 600 312';
const GHOSTS = [[704, 124], [780, 186], [812, 248], [446, 186], [400, 248], [700, 248]];

const END = `
  <svg viewBox="0 0 1200 675" fill="none">
    <defs><radialGradient id="film-blood" cx="0.35" cy="0.3"><stop stop-color="#ff5a6c"/><stop offset="0.6" stop-color="#e01f38"/><stop offset="1" stop-color="#9c0f24"/></radialGradient></defs>
    <path d="${FAINT}" stroke="#57464f" stroke-width="1.5"/>
    ${GHOSTS.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="11" fill="#17131b" stroke="#6b5862" stroke-width="1.5"/><circle cx="${x + 2}" cy="${y + 1}" r="3" fill="#6b5862"/>`).join('')}
    <path class="pool" d="${POOL}" fill="#d11a33"/>
    <path class="vein" pathLength="1" d="${VEIN}" stroke="#d1122c" stroke-opacity="0.22" stroke-width="22"/>
    <path class="vein" pathLength="1" d="${VEIN}" stroke="#e8213b" stroke-width="8"/>
    ${NODES.map(([x, y], i) => `<circle class="cell" style="animation-delay: ${0.7 + i * 0.38}s" cx="${x}" cy="${y}" r="14" fill="url(#film-blood)" stroke="#ff7583" stroke-width="1.5"/>`).join('')}
    <g transform="translate(600 310)"><path class="drip" d="${DROP}" transform-origin="0 0" fill="#ff3148" style="translate: -9px 30px; scale: 0.75"/></g>
    <g transform="translate(564 272) scale(3)"><path class="cell" style="animation-delay: 2.2s" d="${DROP}" fill="url(#film-blood)" stroke="#ff7583" stroke-width="0.5"/></g>
  </svg>
  <div class="words">
    <h2>Heisenbleed</h2>
    <p class="tagline">Run every order. Watch the bug bleed.</p>
    <p class="address">felipebossolani.github.io/heisenbleed</p>
    <p class="by">Made with Blood · by @felipebossolani</p>
  </div>`;

const STAGE = `
  body { box-sizing: border-box; height: 100dvh !important; padding-top: 66px !important; }
  #film-caption { --ink: #ff3148; position: fixed; inset: 0 0 auto; height: 66px; z-index: 9; display: flex; align-items: center; justify-content: center; gap: 13px;
    background: linear-gradient(#1d0a11, #120a0f); color: #fff3f5; font: 600 29px/1 ${SERIF}; }
  #film-caption[data-tone="calm"] { --ink: #7ed6df; background: linear-gradient(#0a171b, #0a1013); }
  #film-caption .badge { position: relative; width: 40px; height: 46px; display: grid; place-items: center; padding-top: 13px; box-sizing: border-box; font: 700 18px/1 system-ui, sans-serif; color: #fff; }
  #film-caption[data-tone="calm"] .badge { color: #06262a; }
  #film-caption .badge svg { position: absolute; inset: 0; width: 100%; height: 100%; fill: var(--ink); }
  #film-caption .badge span { position: relative; }
  #film-caption .edge { position: absolute; left: 0; top: 63px; width: 100%; height: 22px; fill: var(--ink); }
  #film-cursor { position: fixed; left: 0; top: 0; z-index: 11; width: 30px; height: 30px; pointer-events: none; filter: drop-shadow(0 2px 4px #000a); }
  #film-ring { position: fixed; z-index: 10; width: 48px; height: 48px; margin: -24px; border: 3px solid #fff; border-radius: 50%; pointer-events: none; opacity: 0; }
  #film-end { position: fixed; inset: 0; z-index: 12; background: radial-gradient(circle at 50% 44%, #2a0a12, #0b090d 62%); color: #ece6ef; text-align: center; }
  #film-end svg { position: absolute; inset: 0; width: 100%; height: 100%; fill: none; }
  #film-end .pool { transform-origin: 0 0; animation: pour 1.8s ease-out both; }
  #film-end .vein { stroke-dasharray: 1; animation: run 2.2s 0.3s ease-in-out both; }
  #film-end .cell { transform-box: fill-box; transform-origin: center; animation: swell 0.5s ease-out both; }
  #film-end .drip { animation: drip 2s 3s ease-in infinite both; }
  #film-end .words { position: absolute; inset: 372px 0 auto; display: grid; justify-items: center; gap: 15px; animation: rise 1s 1.5s ease-out both; }
  #film-end h2 { font: 600 82px/1 ${SERIF}; color: #fff; }
  #film-end .tagline { font: 400 29px/1.2 ${SERIF}; color: #ffb3bc; }
  #film-end .address { margin-top: 10px; font: 600 26px/1 system-ui, sans-serif; }
  #film-end .by { font: 500 20px/1 system-ui, sans-serif; color: #a79eae; }
  @keyframes pour { from { transform: scaleY(0); } }
  @keyframes run { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
  @keyframes swell { from { transform: scale(0); } }
  @keyframes rise { from { opacity: 0; transform: translateY(14px); } }
  @keyframes drip { from { transform: none; opacity: 0; } 15%, 70% { opacity: 1; } to { transform: translateY(46px); opacity: 0; } }
`;

class Film {
  constructor(page, cdp, encoder) {
    Object.assign(this, { page, cdp, encoder, frames: 0, speed: SPEED, at: { x: 760, y: 560 } });
  }

  async caption(number, text, tone = 'blood') {
    await this.page.evaluate(([number, text, tone, drop, edge]) => {
      const bar = document.querySelector('#film-caption');
      bar.dataset.tone = tone;
      bar.innerHTML = `<span class="badge"><svg viewBox="4 2 16 20.5"><path d="${drop}"/></svg><span>${number}</span></span>${text}
        <svg class="edge" viewBox="0 0 1200 22" preserveAspectRatio="none"><path d="${edge}"/></svg>`;
    }, [number, text, tone, DROP, EDGE]);
  }

  async frame(ring = 1) {
    await this.page.evaluate(([ms, { x, y }, ring]) => {
      window.advance(ms);
      if (!document.querySelector('#film-cursor')) return;
      document.querySelector('#film-cursor').style.transform = `translate(${x - 5}px, ${y - 3}px)`;
      const circle = document.querySelector('#film-ring');
      circle.style.left = `${x}px`;
      circle.style.top = `${y}px`;
      circle.style.opacity = 1 - ring;
      circle.style.transform = `scale(${0.3 + ring})`;
    }, [(1000 / FPS) * this.speed, this.at, ring]);
    const { data } = await this.cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 96 });
    if (!this.encoder.stdin.write(Buffer.from(data, 'base64'))) await once(this.encoder.stdin, 'drain');
    this.frames++;
  }

  /** Holds the picture for some seconds of the finished video. */
  async hold(seconds) {
    for (let i = 0; i < Math.round(seconds * FPS); i++) await this.frame();
  }

  async until(selector) {
    for (let i = 0; i < FPS * 20; i++) {
      if (await this.page.locator(selector).count()) return;
      await this.frame();
    }
    throw new Error(`never saw ${selector}`);
  }

  async glide(x, y, seconds = 0.5) {
    const from = this.at;
    const steps = Math.round(seconds * FPS);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const ease = t * t * (3 - 2 * t);
      this.at = { x: from.x + (x - from.x) * ease, y: from.y + (y - from.y) * ease };
      await this.page.mouse.move(this.at.x, this.at.y);
      await this.frame();
    }
  }

  async ripple() {
    for (let i = 1; i <= 8; i++) await this.frame(i / 8);
  }

  async click(locator, seconds) {
    const box = await locator.boundingBox();
    await this.glide(box.x + box.width / 2, box.y + box.height / 2, seconds);
    await this.page.mouse.down();
    await this.page.mouse.up();
    await this.ripple();
  }

  /** Drags the actors slider to a value between 2 and 4. */
  async slide(from, to) {
    const box = await this.page.locator('#actors').boundingBox();
    const x = (value) => box.x + 10 + ((box.width - 20) * (value - 2)) / 2;
    const y = box.y + box.height / 2;
    await this.glide(x(from), y, 0.35);
    await this.page.mouse.down();
    await this.glide(x(to), y, 0.3);
    await this.page.mouse.up();
  }
}

const BUG = '#verdict[data-tone="bug"]';
const PROVED = '#verdict[data-tone="proved"]';

const SCENES = [
  ['1-double-spend', '?bug=double-spend&lang=en', async (film, page) => {
    await film.caption(1, 'One balance of 100. Two withdrawals of 100.');
    await film.hold(1.3);
    await film.click(page.locator('#run'));
    await film.caption(1, 'Every possible order becomes a graph');
    await film.until(BUG);
    await film.caption(1, 'The shortest path to the bug bleeds');
    await film.hold(2.6);
    await film.click(page.locator('[data-version="fixed"]'));
    await film.caption(1, 'Same check on the fixed code', 'calm');
    await film.until(PROVED);
    await film.hold(2.2);
  }],
  ['2-lost-job', '?bug=lost-job&actors=3&lang=en', async (film, page) => {
    const pick = (text) => film.click(page.locator('.choice', { hasText: text }).first(), 0.4);
    await film.caption(2, 'Now you are the scheduler. Lose the job.');
    await film.hold(0.6);
    await film.click(page.locator('#break'));
    await film.hold(0.7);
    for (const text of ['queue.take()', 'crash', 'queue.take()', 'queue.ack', 'crash']) {
      await pick(text);
      await film.hold(0.35);
    }
    await film.caption(2, 'Your path, against the shortest one');
    await film.hold(3);
  }],
  ['3-stale-cache', '?bug=stale-cache&actors=3&lang=en', async (film, page) => {
    film.speed = 2;
    await film.caption(3, 'A cache race: 1 writer, 2 readers');
    await film.hold(0.5);
    await film.click(page.locator('#run'));
    await film.until(BUG);
    await film.hold(1.8);
    await film.slide(3, 4);
    await film.caption(3, '1 writer, 3 readers: too many states to draw');
    await film.until(BUG);
    await film.hold(2.2);
    await film.click(page.locator('[data-version="fixed"]'));
    await film.caption(3, 'With a version check, every state passes', 'calm');
    await film.until(PROVED);
    await film.hold(2);
    film.speed = 1.5;
    await page.evaluate((html) => {
      document.querySelector('#film-cursor').remove();
      document.querySelector('#film-ring').remove();
      const end = Object.assign(document.createElement('div'), { id: 'film-end', innerHTML: html });
      document.body.append(end);
    }, END);
    await film.hold(4);
  }],
];

function ffmpeg(...args) {
  return spawn('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: ['pipe', 'inherit', 'inherit'] });
}

async function finished(process) {
  const [code] = await once(process, 'close');
  if (code !== 0) throw new Error(`ffmpeg failed with ${code}`);
}

await mkdir(OUT, { recursive: true });
await mkdir('web/media', { recursive: true });
const { browser, url, close } = await openBrowser();
try {
  await Promise.all(SCENES.map(async ([name, query, act]) => {
    const { page, errors } = await openPage({ newContext: async (options) => {
      const made = await browser.newContext(options);
      await made.addInitScript(takeOverClock);
      return made;
    } }, url + query, SCREEN);
    await page.addStyleTag({ content: STAGE });
    await page.evaluate(() => {
      document.body.insertAdjacentHTML('beforeend', `<div id="film-caption"></div><div id="film-ring"></div>
        <svg id="film-cursor" viewBox="0 0 24 24"><path d="M4 2.5v17l4.6-4.3 3 6.6 3-1.4-3-6.4h6.3z" fill="#fff" stroke="#000" stroke-width="1.3" stroke-linejoin="round"/></svg>`);
    });
    const encoder = ffmpeg('-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
      '-vf', 'scale=1920:1080:out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', `${OUT}/${name}.mp4`);
    const done = finished(encoder);
    const film = new Film(page, await page.context().newCDPSession(page), encoder);
    await act(film, page);
    encoder.stdin.end();
    await done;
    if (errors.length) throw new Error(errors.join('\n'));
    console.log(`${name}: ${(film.frames / FPS).toFixed(1)} s`);
  }));
} finally {
  await close();
}

await writeFile(`${OUT}/list.txt`, SCENES.map(([name]) => `file '${name}.mp4'\n`).join(''));
await finished(ffmpeg('-f', 'concat', '-safe', '0', '-i', `${OUT}/list.txt`, '-c', 'copy', '-movflags', '+faststart', 'web/media/heisenbleed.mp4'));
// GitHub plays pictures, not videos, from inside a repo.
await finished(ffmpeg('-i', 'web/media/heisenbleed.mp4', '-vf',
  'fps=12,scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
  'web/media/heisenbleed.gif'));
