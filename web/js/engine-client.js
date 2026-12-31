import { decode } from './report.js';

/** The explorer stops here and the page then says "not proved". */
export const MAX_STATES = 20000;

const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
const waiting = new Map();
const cache = new Map();
let nextId = 1;

worker.onmessage = ({ data: { id, data, error } }) => {
  const { resolve, reject } = waiting.get(id);
  waiting.delete(id);
  if (error) reject(new Error(error));
  else resolve(data);
};
worker.onerror = (event) => {
  for (const { reject } of waiting.values()) reject(new Error(event.message || 'worker failed'));
  waiting.clear();
};

function ask(request) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    waiting.set(id, { resolve, reject });
    worker.postMessage({ id, request: { maxStates: MAX_STATES, ...request } });
  });
}

function remember(key, make) {
  if (!cache.has(key)) {
    const promise = make();
    cache.set(key, promise);
    promise.catch(() => cache.delete(key));
  }
  return cache.get(key);
}

export function explore(bug, fixed, actors) {
  return remember(`run ${bug} ${fixed} ${actors}`, async () => decode(await ask({ bug, fixed, actors })));
}

/** Real state counts for each number of actors. */
export function growth(bug, fixed, sizes) {
  return remember(`growth ${bug} ${fixed}`, () =>
    Promise.all(sizes.map(async (actors) => {
      const header = await ask({ bug, fixed, actors, headerOnly: true });
      return { actors, states: header[2] };
    })));
}
