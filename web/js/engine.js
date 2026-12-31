// Thin wrapper over the WASM module. Used by the worker and by the Node tests.

const FIRST_CAPACITY = 1 << 14;
export const HEADER_SIZE = 16;

export class Engine {
  static async load(bytes) {
    const module = await WebAssembly.compile(bytes);
    const engine = new Engine();
    engine.module = module;
    await engine.reset();
    return engine;
  }

  /** A trapped instance cannot be used again, so recovery is a new one. */
  async reset() {
    const instance = await WebAssembly.instantiate(this.module, {});
    this.exports = instance.exports;
    this.exports.__wasm_call_ctors?.();
  }

  /** Runs one model. `headerOnly` skips copying the graph out, for quick counts. */
  run({ bug, fixed, actors, maxStates, headerOnly = false }) {
    let capacity = headerOnly ? HEADER_SIZE : FIRST_CAPACITY;
    for (;;) {
      const pointer = this.exports.blood_alloc(capacity * 4, 16) >>> 0;
      if (pointer === 0) throw new Error('out of memory');
      const length = this.exports.hb_run(bug, fixed ? 1 : 0, actors, maxStates, pointer, capacity);
      if (length < 0) {
        this.exports.blood_free(pointer, capacity * 4);
        throw new Error('bad input');
      }
      const fits = length <= capacity;
      const data = new Int32Array(this.exports.memory.buffer, pointer, Math.min(length, capacity)).slice();
      this.exports.blood_free(pointer, capacity * 4);
      if (fits || headerOnly) return data;
      capacity = length;
    }
  }
}
