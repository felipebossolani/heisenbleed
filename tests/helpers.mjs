import { readFile } from 'node:fs/promises';
import { Engine } from '../web/js/engine.js';
import { Translator } from '../web/js/i18n.js';
import { decode } from '../web/js/report.js';

export const WASM = new URL('../web/heisenbleed.wasm', import.meta.url);

export async function loadEngine() {
  return Engine.load(await readFile(WASM));
}

const shared = loadEngine();

export async function explore(bug, version, actors, maxStates = 20000) {
  const engine = await shared;
  return decode(engine.run({ bug: bug.code, fixed: version === 'fixed', actors, maxStates }));
}

export async function readMessages(language) {
  return JSON.parse(await readFile(new URL(`../web/i18n/${language}.json`, import.meta.url), 'utf8'));
}

export async function translatorFor(language) {
  return new Translator(language, await readMessages(language));
}
