import { ACTOR_COUNTS, BUGS, letterOf, rowsOf } from './catalog.js';
import { ACTOR_COLORS, DENSITY_LIMIT } from './graph-art.js';
import { explore, growth } from './engine-client.js';
import { GraphView } from './graph-view.js';
import { LANGUAGES, pickLanguage } from './languages.js';
import { Narrator } from './narrator.js';
import { loadTranslator } from './i18n.js';
import { pathTo, statesOf } from './report.js';
import { readLocation, writeLocation } from './location.js';
import { download, drawPoster, shareLink, shareText, toPng } from './share.js';
import { sound } from './sound.js';

const LANGUAGE_KEY = 'heisenbleed.language';
const LANGUAGE_NAMES = { en: ['EN', 'English'], 'pt-BR': ['PT', 'Português (Brasil)'], es: ['ES', 'Español'] };
const BLEED_SECONDS = 0.45;
const PLAY_SECONDS = 1.5;

const $ = (id) => document.getElementById(id);
const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');

const link = readLocation(location.search);
const app = {
  bug: link.bug,
  version: link.version,
  actors: link.actors,
  language: pickLanguage({ fromLink: link.language, saved: savedLanguage(), preferred: navigator.languages }),
  /** idle: nothing has run. running: the graph is growing or bleeding. graph: explore. manual: break it. */
  mode: 'idle',
  hasRun: false,
  report: null,
  path: [],
  step: 0,
  playing: false,
  selected: null,
  hand: [],
  turn: 0,
  growthTurn: 0,
};
let t;
let narrator;
let view;
const timers = new Set();

function savedLanguage() {
  try { return localStorage.getItem(LANGUAGE_KEY); } catch { return null; }
}

function later(seconds, action) {
  const timer = setTimeout(() => {
    timers.delete(timer);
    action();
  }, seconds * 1000);
  timers.add(timer);
}

function cancelTimers() {
  for (const timer of timers) clearTimeout(timer);
  timers.clear();
}

/** Builds an element: make('li', { class: 'x', onclick }, 'text', child). */
function make(tag, attributes = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else if (name === 'style') element.style.cssText = value;
    else if (value !== null && value !== undefined && value !== false) element.setAttribute(name, value);
  }
  element.append(...children);
  return element;
}

function chip(actor) {
  return make('span', { class: 'chip', style: `--actor:${ACTOR_COLORS[actor]}`, 'aria-hidden': 'true' }, letterOf(actor));
}

// Copy

function renderCopy() {
  document.documentElement.lang = app.language;
  document.title = t.text('meta.title');
  const meta = {
    'meta[name="description"]': 'meta.description',
    'meta[property="og:title"]': 'meta.title',
    'meta[property="og:description"]': 'meta.description',
    'meta[property="og:image:alt"]': 'meta.image-alt',
    'meta[name="twitter:title"]': 'meta.title',
    'meta[name="twitter:description"]': 'meta.description',
  };
  for (const [selector, key] of Object.entries(meta)) document.querySelector(selector).content = t.text(key);
  document.querySelector('meta[property="og:locale"]').content = { en: 'en_US', 'pt-BR': 'pt_BR', es: 'es_ES' }[app.language];

  for (const element of document.querySelectorAll('[data-i18n]')) element.textContent = t.text(element.dataset.i18n);
  for (const element of document.querySelectorAll('[data-i18n-label]')) {
    const label = t.text(element.dataset.i18nLabel);
    element.setAttribute('aria-label', label);
    if (element.matches('.icon')) element.title = label;
  }
  const profile = ['Felipe Bossolani', 'https://github.com/felipebossolani'];
  for (const element of document.querySelectorAll('[data-credit]')) fillLinks(element, 'about.credit', { name: profile });
  fillLinks($('about-made'), 'about.made', {
    blood: ['Blood', 'https://github.com/anomalyco/blood'],
    verify: ['verify', 'https://github.com/anomalyco/blood/tree/dev/pkg/verify'],
    tla: ['TLA+', 'https://en.wikipedia.org/wiki/TLA%2B'],
  });

  $('bugs').replaceChildren(...BUGS.map((bug) => make('button', {
    type: 'button',
    'aria-pressed': String(bug === app.bug),
    onclick: () => choose({ bug }),
  }, t.text(`bugs.${bug.slug}.name`))));
  $('languages').replaceChildren(...LANGUAGES.map((language) => make('button', {
    type: 'button',
    lang: language,
    title: LANGUAGE_NAMES[language][1],
    'aria-label': LANGUAGE_NAMES[language][1],
    'aria-pressed': String(language === app.language),
    onclick: () => setLanguage(language),
  }, LANGUAGE_NAMES[language][0])));
  renderSound();
}

/** Text with links in it: each {name} becomes an anchor. */
function fillLinks(element, key, links) {
  const names = Object.keys(links);
  const marked = t.text(key, Object.fromEntries(names.map((name) => [name, `\u0000${name}\u0000`])));
  element.replaceChildren(...marked.split('\u0000').map((piece) => {
    if (!names.includes(piece)) return piece;
    const [text, href] = links[piece];
    return make('a', { href, target: '_blank', rel: 'noopener' }, text);
  }));
}

function renderSound() {
  const label = t.text(sound.on ? 'ui.sound-off' : 'ui.sound-on');
  $('sound').setAttribute('aria-pressed', String(sound.on));
  $('sound').setAttribute('aria-label', label);
  $('sound').title = label;
  $('sound').querySelector('use').setAttribute('href', sound.on ? '#i-sound' : '#i-mute');
}

async function setLanguage(language) {
  app.language = language;
  try { localStorage.setItem(LANGUAGE_KEY, language); } catch { /* private mode: the choice lasts for this visit */ }
  t = await loadTranslator(language);
  if (app.language !== language) return;
  narrator = new Narrator(t, app.bug, app.version);
  const focused = document.activeElement?.closest('#languages');
  renderCopy();
  renderAll();
  updateAddress();
  if (focused) $('languages').querySelector('[aria-pressed="true"]').focus();
}

function updateAddress() {
  const language = new URLSearchParams(location.search).has('lang') || savedLanguage() ? app.language : null;
  history.replaceState(null, '', writeLocation({ ...app, language }) + location.hash);
}

// Choosing what to look at

function choose(change) {
  Object.assign(app, change);
  updateAddress();
  load();
}

async function load() {
  const turn = ++app.turn;
  cancelTimers();
  app.playing = false;
  app.selected = null;
  app.hand = [];
  narrator = new Narrator(t, app.bug, app.version);
  $('launch').hidden = app.hasRun;
  try {
    const report = await explore(app.bug.code, app.version === 'fixed', app.actors);
    if (turn !== app.turn) return;
    app.report = report;
  } catch (error) {
    if (turn === app.turn) showFailure(error);
    return;
  }
  app.path = app.report.verdict === 'violated' ? app.report.witness : app.report.finish;
  app.step = 0;
  if (app.hasRun) {
    run();
  } else {
    app.mode = 'idle';
    view.showStart(app.report);
    renderAll();
  }
}

function showFailure(error) {
  console.error(error);
  $('launch').hidden = true;
  setVerdict('open', { title: t.text('ui.failed'), detail: '' });
}

function run() {
  cancelTimers();
  app.hasRun = true;
  app.mode = 'running';
  app.selected = null;
  app.step = 0;
  $('launch').hidden = true;
  view.show(app.report);
  renderAll();
}

/** Every layer is on screen: now the page says what it found. */
function onGrown() {
  if (app.mode !== 'running') return;
  if (app.report.verdict !== 'violated') {
    finishRun();
    if (app.report.verdict === 'proved') {
      view.calm();
      sound.proved();
    }
    return;
  }
  const total = app.path.length;
  const seconds = calmMotion.matches ? 0 : BLEED_SECONDS;
  view.setPath(app.path, 'blood', { veil: true });
  view.fillTo(total, seconds);
  for (let i = 0; i < total; i++) later(i * seconds, () => sound.step(i));
  later(total * seconds, () => {
    app.step = total;
    finishRun();
    sound.bug();
  });
}

function finishRun() {
  app.mode = 'graph';
  renderAll();
}

// Moving along a path

function tone() {
  return app.report.verdict === 'violated' ? 'blood' : 'calm';
}

function goTo(step, { seconds = 0.3 } = {}) {
  app.step = Math.max(0, Math.min(app.path.length, step));
  closeCard({ render: false });
  view.setPath(app.path, tone(), { showAhead: true, veil: true });
  view.fillTo(app.step, seconds);
  view.setCursor(statesOf(app.report, app.path)[app.step].id);
  renderPosition();
}

function stopPlaying() {
  if (!app.playing) return;
  app.playing = false;
  cancelTimers();
  renderPlayer();
}

function togglePlay() {
  if (app.playing) {
    stopPlaying();
    return;
  }
  app.playing = true;
  if (app.step === app.path.length) goTo(0, { seconds: 0 });
  const advance = () => {
    goTo(app.step + 1, { seconds: PLAY_SECONDS * 0.55 });
    const last = app.step === app.path.length;
    if (last && tone() === 'blood') later(PLAY_SECONDS * 0.55, () => sound.bug());
    else sound.step(app.step);
    if (last) app.playing = false;
    else later(PLAY_SECONDS, advance);
    renderPlayer();
  };
  later(0.45, advance);
  renderPlayer();
}

// Break It Yourself

function startByHand() {
  cancelTimers();
  app.playing = false;
  app.hasRun = true;
  app.mode = 'manual';
  app.hand = [];
  $('launch').hidden = true;
  view.show(app.report, { grown: true });
  updateHand();
  $('choices').querySelector('button')?.focus({ preventScroll: true });
}

function handState() {
  return statesOf(app.report, app.hand).at(-1);
}

function handMoves() {
  const state = handState();
  return state.broken ? [] : state.out.filter((edge) => edge.to !== edge.from);
}

function updateHand() {
  const state = handState();
  const moves = handMoves();
  const shortest = app.report.witness;
  closeCard({ render: false });
  view.setPath(app.hand, state.broken ? 'blood' : 'pale', { veil: true, secret: !state.broken });
  view.fillTo(app.hand.length, 0.3);
  view.setCursor(state.id);
  view.setOptions(moves.map((edge) => edge.to));
  view.setGhost(state.broken && app.hand.length > shortest.length ? shortest : []);
  renderAll();
}

function moveByHand(edge) {
  const hadFocus = $('choices').contains(document.activeElement);
  app.hand.push(edge);
  if (handState().broken) sound.bug();
  else sound.step(app.hand.length);
  updateHand();
  if (hadFocus) ($('choices').querySelector('button') ?? $('undo')).focus({ preventScroll: true });
}

function leaveHand() {
  app.mode = 'running';
  view.show(app.report, { grown: true });
  renderAll();
  onGrown();
  $('break').focus({ preventScroll: true });
}

// Looking at one state

function select(id) {
  if (app.mode === 'idle' || app.mode === 'running') return;
  if (id === null) {
    closeCard();
    return;
  }
  if (app.mode === 'manual') {
    const move = handMoves().find((edge) => edge.to === id);
    if (move) {
      moveByHand(move);
      return;
    }
  }
  stopPlaying();
  app.selected = id;
  view.setSelected(id);
  renderCard();
  renderPosition();
  view.reveal(id, coveredByCard());
  const state = app.report.states[id];
  $('live').textContent = [
    stateTitle(state),
    state.broken ? t.text('state.broken') : '',
    ...narrator.fields(state).map(({ label, value }) => `${label}: ${value}`),
  ].filter(Boolean).join('. ');
}

function closeCard({ render = true } = {}) {
  const hadFocus = $('card').contains(document.activeElement);
  app.selected = null;
  view.setSelected(null);
  $('card').hidden = true;
  if (hadFocus) $('graph').focus({ preventScroll: true });
  if (render) renderPosition();
}

/** How much of the graph the open card hides, and on which side. */
function coveredByCard() {
  const card = $('card').getBoundingClientRect();
  const graph = $('graph').getBoundingClientRect();
  return card.width > graph.width * 0.7
    ? { bottom: graph.bottom - card.top }
    : { right: graph.right - card.left };
}

function stateTitle(state) {
  return state.id === 0 ? t.text('state.start') : t.text('state.title', { number: state.id + 1 });
}

function onGraphKey(event) {
  if (app.mode === 'idle' || app.mode === 'running') return;
  const { report } = app;
  const state = report.states[app.selected ?? currentState().id];
  const layer = report.layers[state.depth];
  const moves = {
    ArrowLeft: () => layer[state.order - 1]?.id,
    ArrowRight: () => layer[state.order + 1]?.id,
    ArrowUp: () => (state.arrival >= 0 ? report.edges[state.arrival].from : undefined),
    ArrowDown: () => state.out.find((edge) => report.states[edge.to].depth > state.depth)?.to,
  };
  if (event.key in moves) {
    const id = app.selected === null ? state.id : moves[event.key]();
    // Arrows only look around, even while breaking it by hand.
    if (id !== undefined) lookAt(id);
  } else if (event.key === '+' || event.key === '=') view.zoomAt(view.width / 2, view.height / 2, 1.3);
  else if (event.key === '-') view.zoomAt(view.width / 2, view.height / 2, 1 / 1.3);
  else if (event.key === '0') view.fit();
  else if (event.key === 'Escape') closeCard();
  else return;
  event.preventDefault();
}

function lookAt(id) {
  const { mode } = app;
  app.mode = 'graph';
  select(id);
  app.mode = mode;
}

// Rendering

function currentState() {
  const path = app.mode === 'manual' ? app.hand : app.path.slice(0, app.step);
  return statesOf(app.report, path).at(-1);
}

function setVerdict(toneName, { title, detail }) {
  const box = $('verdict');
  const icons = { bug: 'i-drop', proved: 'i-check', open: 'i-question', hand: 'i-hand', none: 'i-drop' };
  if ($('verdict-title').textContent !== title) $('verdict-title').textContent = title;
  if ($('verdict-detail').textContent !== detail) $('verdict-detail').textContent = detail;
  if (box.dataset.tone !== toneName) {
    box.dataset.tone = toneName;
    box.querySelector('use').setAttribute('href', `#${icons[toneName]}`);
  }
}

function renderVerdict() {
  const { report } = app;
  if (app.mode === 'idle') setVerdict('none', { title: '', detail: '' });
  else if (app.mode === 'running') setVerdict('none', { title: t.text('ui.running'), detail: '' });
  else if (app.mode === 'manual') setVerdict(handState().broken ? 'bug' : 'hand', handVerdict());
  else setVerdict({ violated: 'bug', proved: 'proved' }[report.verdict] ?? 'open', narrator.verdict(report));
}

function handVerdict() {
  const count = app.hand.length;
  const shortest = app.report.witness.length;
  if (handState().broken) {
    return {
      title: t.text(count === shortest ? 'manual.found-shortest' : 'manual.found', { count, shortest }),
      detail: '',
    };
  }
  if (handMoves().length === 0) {
    return {
      title: t.text(app.report.verdict === 'proved' ? 'manual.survived-fixed' : 'manual.survived'),
      detail: t.text('manual.taken', { count }),
    };
  }
  return {
    title: t.text('manual.title'),
    detail: count > 0
      ? t.text('manual.taken', { count })
      : t.text(app.version === 'fixed' ? 'manual.hint-fixed' : 'manual.hint'),
  };
}

function renderAll() {
  if (!app.report) return;
  for (const [i, button] of [...$('bugs').children].entries()) {
    button.setAttribute('aria-pressed', String(BUGS[i] === app.bug));
  }
  for (const button of $('versions').children) {
    button.setAttribute('aria-pressed', String(button.dataset.version === app.version));
  }
  const tab = $('bugs').children[BUGS.indexOf(app.bug)];
  $('bugs').scrollTo({ left: tab.offsetLeft - ($('bugs').clientWidth - tab.offsetWidth) / 2 });
  $('actors').value = app.actors;
  $('actors-value').textContent = t.number(app.actors);
  $('story').textContent = narrator.text('story');
  $('density').hidden = app.mode === 'idle' || app.report.states.length <= DENSITY_LIMIT;
  const ready = app.mode === 'graph' || app.mode === 'manual';
  if (ready) $('counter').textContent = t.text('ui.states', { count: app.report.states.length });
  else $('counter').textContent = '';
  $('dock').hidden = app.mode === 'manual';
  $('manual').hidden = app.mode !== 'manual';
  for (const id of ['share', 'fit']) $(id).disabled = !ready;
  $('steps-section').hidden = !ready;
  renderVerdict();
  renderPrograms();
  renderSteps();
  renderChoices();
  renderGrowth();
  renderPosition();
  if (app.selected !== null) renderCard();
}

/** Everything that follows the current step or the selected state. */
function renderPosition() {
  const selected = app.selected === null ? null : app.report.states[app.selected];
  const state = selected ?? currentState();
  const path = selected ? pathTo(app.report, selected) : app.mode === 'manual' ? app.hand : app.path.slice(0, app.step);
  const ran = path.at(-1);
  for (const row of $('programs').querySelectorAll('.line')) {
    const actors = row.dataset.actors.split(',').map(Number);
    const line = Number(row.dataset.line);
    const here = actors.filter((actor) => state.lines[actor] === line);
    row.querySelector('.chips').replaceChildren(...here.map(chip));
    const justRan = ran && ran.line === line && actors.includes(ran.actor);
    row.toggleAttribute('data-ran', Boolean(justRan));
    row.style.setProperty('--actor', justRan ? ACTOR_COLORS[ran.actor] : 'transparent');
  }
  $('values').replaceChildren(...valueRows(state));

  const at = app.mode === 'manual' ? app.hand.length : app.step;
  [...$('steps').children].forEach((item, i) => {
    const button = item.firstElementChild;
    if (!selected && i + 1 === at) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  });
  renderPlayer();
}

function valueRows(state) {
  return [
    ...narrator.fields(state).flatMap(({ label, value }) => [make('dt', {}, label), make('dd', {}, value)]),
    ...state.phases.flatMap((_, actor) => [
      make('dt', { 'aria-label': narrator.actor(actor) }, chip(actor)),
      make('dd', { class: 'status' }, narrator.status(state, actor)),
    ]),
  ];
}

function renderPlayer() {
  const ready = app.mode === 'graph' && app.path.length > 0;
  const total = app.path.length;
  $('previous').disabled = !ready || app.step === 0;
  $('next').disabled = !ready || app.step === total;
  $('play').disabled = !ready;
  const label = t.text(app.playing ? 'ui.pause' : 'ui.play');
  $('play').setAttribute('aria-label', label);
  $('play').title = label;
  $('play').querySelector('use').setAttribute('href', app.playing ? '#i-pause' : '#i-play');
  $('step').textContent = ready ? t.text('ui.step-of', { step: app.step, total }) : '';
}

/** One listing per program, with the actors that run it. */
function renderPrograms() {
  const groups = new Map();
  for (let actor = 0; actor < app.actors; actor++) {
    const program = app.bug.programOf(actor, app.version);
    groups.set(program, [...(groups.get(program) ?? []), actor]);
  }
  $('programs').replaceChildren(...[...groups].map(([program, actors]) => make('div', { class: 'program' },
    make('p', { class: 'program-name' }, narrator.text(`programs.${program}`)),
    make('ol', { lang: 'en' }, ...app.bug.programs[app.version][program].map((line, i) => make('li', {
      class: 'line',
      'data-line': i + 1,
      'data-actors': actors.join(','),
    }, make('b', {}, String(i + 1)), make('code', {}, rowsOf(line).join('\n')), make('span', { class: 'chips' })))),
  )));
}

function renderSteps() {
  const { report } = app;
  const byHand = app.mode === 'manual';
  const path = byHand ? app.hand : app.path;
  $('steps-title').textContent = byHand
    ? t.text('manual.taken', { count: path.length })
    : t.text(report.verdict === 'violated' ? 'ui.steps-bug' : 'ui.steps-finish');
  $('steps').replaceChildren(...path.map((edge, i) => make('li', {}, make('button', {
    type: 'button',
    onclick: () => {
      if (byHand) lookAt(edge.to);
      else {
        stopPlaying();
        goTo(i + 1);
      }
    },
  }, make('span', { class: 'index' }, t.number(i + 1)), chip(edge.actor), make('span', {}, narrator.step(report, edge))))));
}

function renderChoices() {
  if (app.mode !== 'manual') return;
  $('choices').replaceChildren(...handMoves().map((edge) => {
    const code = rowsOf(app.bug.programs[app.version][app.bug.programOf(edge.actor, app.version)][edge.line - 1])
      .map((row) => row.trim()).join(' ');
    return make('button', {
      type: 'button',
      class: 'choice',
      style: `--actor:${ACTOR_COLORS[edge.actor]}`,
      'aria-label': t.text('manual.run-line', { actor: narrator.actor(edge.actor), line: edge.line, code }),
      onclick: () => moveByHand(edge),
    }, chip(edge.actor), make('span', { lang: 'en' }, code));
  }));
  $('undo').disabled = $('restart').disabled = app.hand.length === 0;
}

async function renderGrowth() {
  const turn = ++app.growthTurn;
  const sizes = await growth(app.bug.code, app.version === 'fixed', ACTOR_COUNTS).catch(() => []);
  if (turn !== app.growthTurn) return;
  const most = Math.max(...sizes.map(({ states }) => states));
  $('growth').replaceChildren(...sizes.map(({ actors, states }) => make('li', {
    'aria-current': actors === app.actors ? 'true' : null,
  },
  make('span', {}, t.text('ui.growth-row', { actors })),
  make('span', { class: 'bar-line', style: `width:${(states / most) * 100}%`, 'aria-hidden': 'true' }),
  make('span', { class: 'count' }, t.text('ui.states', { count: states })))));
}

function renderCard() {
  const state = app.report.states[app.selected];
  const path = pathTo(app.report, state);
  const notes = [t.text('state.distance', { count: state.depth })];
  if (state.broken) notes.push(t.text('state.broken'));
  else if (state.succeeded) notes.push(t.text('state.succeeded'));
  $('card').hidden = false;
  $('card-title').textContent = stateTitle(state);
  $('card-note').textContent = state.id === 0 ? t.text('ui.start') : notes.join(' · ');
  $('card-note').dataset.broken = String(state.broken);
  $('card-values').replaceChildren(...valueRows(state));
  $('card-how-title').hidden = path.length === 0;
  $('card-how').replaceChildren(...path.map((edge) => make('li', {}, narrator.step(app.report, edge))));
  $('card').scrollTop = 0;
}

// Sharing

let toastTimer = 0;
function toast(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3500);
}

async function share() {
  const base = location.origin + location.pathname;
  const text = shareText(t, narrator, app.report, shareLink(app, base));
  try {
    const blob = await toPng(drawPoster(t, narrator, app.report));
    const file = new File([blob], `heisenbleed-${app.bug.slug}-${app.version}.png`, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file], text })) {
      try {
        await navigator.share({ files: [file], text });
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
        // Sharing is there but refused this time: fall through to the download.
      }
    }
    download(file);
  } catch (error) {
    console.error(error);
    toast(t.text('share.failed'));
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    toast(t.text('share.copied'));
  } catch {
    $('share-text').value = text;
    $('share-box').showModal();
    $('share-text').select();
  }
}

// The bottom sheet on phones

function toggleSheet(open = !$('sheet').classList.contains('open')) {
  $('sheet').classList.toggle('open', open);
  $('handle').setAttribute('aria-expanded', String(open));
}

function listen() {
  $('run').addEventListener('click', () => {
    if (!app.report) return;
    run();
    $('graph').focus({ preventScroll: true });
  });
  for (const button of $('versions').children) {
    button.addEventListener('click', () => {
      if (button.dataset.version !== app.version) choose({ version: button.dataset.version });
    });
  }
  $('actors').addEventListener('input', (event) => choose({ actors: Number(event.target.value) }));
  $('play').addEventListener('click', togglePlay);
  $('previous').addEventListener('click', () => { stopPlaying(); goTo(app.step - 1); });
  $('next').addEventListener('click', () => { stopPlaying(); goTo(app.step + 1); });
  $('fit').addEventListener('click', () => view.fit());
  $('break').addEventListener('click', startByHand);
  $('undo').addEventListener('click', () => { app.hand.pop(); updateHand(); });
  $('restart').addEventListener('click', () => { app.hand = []; updateHand(); });
  $('leave').addEventListener('click', leaveHand);
  $('share').addEventListener('click', share);
  $('card-close').addEventListener('click', () => closeCard());
  $('graph').addEventListener('keydown', onGraphKey);
  $('sound').addEventListener('click', () => { sound.toggle(); renderSound(); });
  $('about-open').addEventListener('click', () => $('about').showModal());
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog || event.target.closest('[data-close]')) dialog.close();
    });
  }
  let dragFrom = null;
  let swallowClick = false;
  $('handle').addEventListener('pointerdown', (event) => { dragFrom = event.clientY; });
  $('handle').addEventListener('pointerup', (event) => {
    const moved = dragFrom === null ? 0 : event.clientY - dragFrom;
    dragFrom = null;
    if (Math.abs(moved) > 12) {
      toggleSheet(moved < 0);
      swallowClick = true;
    }
  });
  $('handle').addEventListener('click', () => {
    if (swallowClick) swallowClick = false;
    else toggleSheet();
  });
  window.addEventListener('popstate', () => {
    const { bug, version, actors } = readLocation(location.search);
    Object.assign(app, { bug, version, actors });
    load();
  });
}

async function start() {
  t = await loadTranslator(app.language);
  narrator = new Narrator(t, app.bug, app.version);
  view = new GraphView($('graph'), {
    onSelect: select,
    onLayer: (index, count) => {
      if (app.mode !== 'running') return;
      sound.layer(index);
      const seen = app.report.layers.slice(0, index + 1).reduce((sum, layer) => sum + layer.length, 0);
      $('counter').textContent = t.text('ui.states', { count: seen });
      if (index + 1 === count) $('live').textContent = '';
    },
    onGrown,
    formatNumber: (value) => t.number(value),
  });
  renderCopy();
  listen();
  $('story').textContent = narrator.text('story');
  await load();
  document.documentElement.dataset.ready = 'true';
}

start();
