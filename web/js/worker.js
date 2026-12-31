import { Engine } from './engine.js';

const ready = fetch(new URL('../heisenbleed.wasm', import.meta.url))
  .then((response) => {
    if (!response.ok) throw new Error(`wasm: HTTP ${response.status}`);
    return response.arrayBuffer();
  })
  .then((bytes) => Engine.load(bytes));

self.onmessage = async ({ data: { id, request } }) => {
  try {
    const engine = await ready;
    try {
      const data = engine.run(request);
      self.postMessage({ id, data }, [data.buffer]);
    } catch (error) {
      await engine.reset();
      throw error;
    }
  } catch (error) {
    self.postMessage({ id, error: String(error?.message ?? error) });
  }
};
