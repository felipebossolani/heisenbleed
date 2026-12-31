// Copy, pseudocode and models must agree in every language.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { ACTOR_COUNTS, BUGS, VERSIONS } from '../web/js/catalog.js';
import { LANGUAGES, matchLanguage, pickLanguage } from '../web/js/languages.js';
import { readLocation, writeLocation } from '../web/js/location.js';
import { Narrator } from '../web/js/narrator.js';
import { shareLink, shareText } from '../web/js/share.js';
import { explore, readMessages, translatorFor } from './helpers.mjs';

function flatten(node, path = []) {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === 'string' ? [[[...path, key].join('.'), value]] : flatten(value, [...path, key]));
}

const placeholders = (text) => [...text.matchAll(/\{[\w-]+\}/g)].map(([name]) => name).sort();

test('every language has the same keys and the same placeholders', async () => {
  const english = flatten(await readMessages('en'));
  for (const language of LANGUAGES) {
    const other = new Map(flatten(await readMessages(language)));
    assert.deepEqual([...other.keys()].sort(), english.map(([key]) => key).sort(), language);
    for (const [key, text] of english) {
      assert.ok(other.get(key).trim(), `${language} ${key} is empty`);
      assert.deepEqual(placeholders(other.get(key)), placeholders(text), `${language} ${key}`);
    }
  }
});

test('Heisenbleed is never translated, and nothing promises "bug-free"', async () => {
  for (const language of LANGUAGES) {
    const text = JSON.stringify(await readMessages(language));
    assert.match(text, /Heisenbleed/);
    assert.doesNotMatch(text, /bug-free|sem bugs|livre de bugs|sin errores|libre de errores/i);
  }
});

test('every key the page asks for exists', async () => {
  const english = await translatorFor('en');
  const files = (await readdir(new URL('../web/js/', import.meta.url))).map((name) => `js/${name}`);
  for (const file of ['index.html', ...files]) {
    const source = await readFile(new URL(`../web/${file}`, import.meta.url), 'utf8');
    const keys = source.matchAll(/['"]((?:meta|ui|state|manual|verdict|values|share|about)\.[a-z-]+)['"]/g);
    for (const [, key] of keys) assert.ok(english.has(key), `${file}: ${key}`);
  }
});

test('no visible copy is hardcoded in the page', async () => {
  const html = await readFile(new URL('../web/index.html', import.meta.url), 'utf8');
  const body = html.slice(html.indexOf('</svg>\n\n')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  assert.equal(body, 'Heisenbleed 2');
});

test('pseudocode lines and model actions match one to one', async () => {
  for (const bug of BUGS) {
    for (const version of VERSIONS) {
      const used = new Map();
      for (const actors of ACTOR_COUNTS) {
        const report = await explore(bug, version, actors);
        for (const { actor, line } of report.edges) {
          const program = bug.programOf(actor, version);
          used.set(program, (used.get(program) ?? new Set()).add(line));
        }
      }
      for (const [program, lines] of Object.entries(bug.programs[version])) {
        const expected = lines.map((_, i) => i + 1);
        assert.deepEqual([...used.get(program)].sort(), expected, `${bug.slug} ${version} ${program}`);
      }
      assert.equal(used.size, Object.keys(bug.programs[version]).length, `${bug.slug} ${version}`);
    }
  }
});

test('every state, step and verdict has words in every language', async () => {
  for (const language of LANGUAGES) {
    const translator = await translatorFor(language);
    for (const bug of BUGS) {
      for (const version of VERSIONS) {
        const narrator = new Narrator(translator, bug, version);
        for (const program of Object.keys(bug.programs[version])) narrator.text(`programs.${program}`);
        for (const actors of ACTOR_COUNTS) {
          const report = await explore(bug, version, actors);
          narrator.verdict(report);
          for (const edge of report.edges) narrator.step(report, edge);
          for (const state of report.states) {
            narrator.fields(state);
            for (let actor = 0; actor < actors; actor++) narrator.status(state, actor);
          }
        }
      }
    }
  }
});

test('the explanations tell the story the path really follows', async () => {
  const stories = {
    'double-spend': ['enough', 'enough', 'withdraw', 'withdraw'],
    'double-charge': ['send', 'charge', 'timeout', 'send', 'charge'],
    deadlock: ['lock-orders', 'lock-stock'],
    'stale-cache': ['miss', 'read-old', 'write', 'clear', 'fill-old'],
    'lost-job': ['take', 'ack', 'crash-lost'],
  };
  for (const bug of BUGS) {
    for (const actors of ACTOR_COUNTS) {
      const report = await explore(bug, 'broken', actors);
      const keys = report.witness.map((edge) =>
        bug.stepKey(edge, report.states[edge.from], report.states[edge.to], 'broken'));
      assert.deepEqual(keys, stories[bug.slug], `${bug.slug} ${actors}`);
    }
  }
});

test('the opening bug says exactly what went wrong', async () => {
  const narrator = new Narrator(await translatorFor('en'), BUGS[0], 'broken');
  const verdict = narrator.verdict(await explore(BUGS[0], 'broken', 2));
  assert.equal(verdict.title, 'Both checked the balance before either one withdrew. Balance: -100.');
  const fixed = new Narrator(await translatorFor('en'), BUGS[0], 'fixed');
  const report = await explore(BUGS[0], 'fixed', 2);
  assert.equal(fixed.verdict(report).title, `Proved for this model: ${report.states.length} states, 0 violations`);
});

test('a walk that stopped early is called not proved', async () => {
  for (const [language, words] of [['en', /^Not proved/], ['pt-BR', /^Não provado/], ['es', /^No demostrado/]]) {
    const narrator = new Narrator(await translatorFor(language), BUGS[0], 'fixed');
    assert.match(narrator.verdict(await explore(BUGS[0], 'fixed', 4, 10)).title, words);
  }
});

test('language: link, then saved choice, then browser, then English', () => {
  assert.equal(pickLanguage({ fromLink: 'es', saved: 'pt-BR', preferred: ['en'] }), 'es');
  assert.equal(pickLanguage({ fromLink: 'xx', saved: 'pt-BR', preferred: ['en'] }), 'pt-BR');
  assert.equal(pickLanguage({ fromLink: null, saved: null, preferred: ['fr-FR', 'es-MX'] }), 'es');
  assert.equal(pickLanguage({ fromLink: null, saved: null, preferred: ['fr'] }), 'en');
  assert.equal(matchLanguage('pt-PT'), 'pt-BR');
});

test('deep links survive a round trip and bad ones open the first scene', () => {
  for (const bug of BUGS) {
    for (const version of VERSIONS) {
      for (const actors of ACTOR_COUNTS) {
        const place = { bug, version, actors, language: 'pt-BR' };
        assert.deepEqual(readLocation(writeLocation(place)), place);
      }
    }
  }
  assert.deepEqual(readLocation('?bug=nope&version=x&actors=99'), { bug: BUGS[0], version: 'broken', actors: 2, language: null });
});

test('shared text carries real numbers, the link and the signature last', async () => {
  for (const [language, by] of [['en', 'by @felipebossolani'], ['pt-BR', 'por @felipebossolani'], ['es', 'por @felipebossolani']]) {
    for (const version of VERSIONS) {
      const translator = await translatorFor(language);
      const report = await explore(BUGS[0], version, 2);
      const link = shareLink({ bug: BUGS[0], version, actors: 2, language }, 'https://example.test/');
      const text = shareText(translator, new Narrator(translator, BUGS[0], version), report, link);
      assert.ok(text.endsWith(by));
      assert.ok(text.includes(`?bug=double-spend&version=${version}&actors=2&lang=${language}`));
      assert.ok(text.includes(String(report.states.length)));
    }
  }
});
