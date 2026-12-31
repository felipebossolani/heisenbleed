// The compiled module, seen from JavaScript: what the page will really get.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { ACTOR_COUNTS, BUGS, VERSIONS } from '../web/js/catalog.js';
import { pathTo } from '../web/js/report.js';
import { explore, loadEngine, WASM } from './helpers.mjs';

const everyModel = BUGS.flatMap((bug) => VERSIONS.flatMap((version) => ACTOR_COUNTS.map((actors) => ({ bug, version, actors }))));

test('the module imports nothing and stays under 80 KB gzipped', async () => {
  const bytes = await readFile(WASM);
  assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(bytes)), []);
  const size = gzipSync(bytes, { level: 9 }).length;
  assert.ok(size < 80 * 1024, `${size} bytes`);
});

test('broken versions are violated and fixed versions are proved', async () => {
  for (const { bug, version, actors } of everyModel) {
    const report = await explore(bug, version, actors);
    const name = `${bug.slug} ${version} ${actors}`;
    assert.equal(report.verdict, version === 'broken' ? 'violated' : 'proved', name);
    assert.ok(report.complete, name);
    assert.ok(report.finish.length > 0, name);
    if (version === 'fixed') {
      assert.equal(report.violations, 0, name);
      assert.equal(report.provedStates, report.states.length, name);
    } else {
      assert.ok(report.states[report.witness.at(-1).to].broken, name);
    }
  }
});

test('the path to the bug is as short as a search over the decoded edges says', async () => {
  for (const { bug, actors } of everyModel.filter(({ version }) => version === 'broken')) {
    const report = await explore(bug, 'broken', actors);
    const distance = new Map([[0, 0]]);
    let found = null;
    for (const id of distance.keys()) {
      if (report.states[id].broken) { found = distance.get(id); break; }
      for (const { from, to } of report.edges) {
        if (from === id && !distance.has(to)) distance.set(to, distance.get(id) + 1);
      }
    }
    assert.equal(report.witness.length, found, `${bug.slug} ${actors}`);
  }
});

test('paths are connected and every state has one', async () => {
  for (const { bug, version, actors } of everyModel) {
    const report = await explore(bug, version, actors);
    for (const path of [report.witness, report.finish, ...report.states.map((state) => pathTo(report, state))]) {
      let at = 0;
      for (const edge of path) {
        assert.equal(edge.from, at);
        at = edge.to;
      }
    }
    for (const state of report.states) assert.equal(pathTo(report, state).length, state.depth);
  }
});

test('a fresh instance gives byte for byte the same report', async () => {
  const [one, two] = [await loadEngine(), await loadEngine()];
  for (const { bug, version, actors } of everyModel) {
    const request = { bug: bug.code, fixed: version === 'fixed', actors, maxStates: 20000 };
    assert.deepEqual(one.run(request), two.run(request));
  }
});

test('a walk that hits its limit is not a proof', async () => {
  const report = await explore(BUGS[0], 'fixed', 4, 10);
  assert.equal(report.verdict, 'bounded');
  assert.equal(report.provedStates, 0);
});

test('bad input is an error, not a crash', async () => {
  const engine = await loadEngine();
  assert.throws(() => engine.run({ bug: 99, fixed: false, actors: 2, maxStates: 10 }), /bad input/);
  assert.equal(engine.run({ bug: 0, fixed: true, actors: 2, maxStates: 100, headerOnly: true })[2], 5);
});
