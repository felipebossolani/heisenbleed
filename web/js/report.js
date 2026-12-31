// Decodes the integers written by engine/report.blood. Change both together.

const FORMAT = 1;
const HEADER_SIZE = 16;
const STATE_SIZE = 16;
const EDGE_SIZE = 4;

const FLAG_BROKEN = 1;
const FLAG_STUCK = 2;
const FLAG_SUCCEEDED = 4;

export const VERDICTS = ['proved', 'violated', 'bounded', 'unknown'];

export function decode(data) {
  if (data[0] !== FORMAT) throw new Error(`unknown report format ${data[0]}`);
  const [, verdict, stateCount, edgeCount, layerCount, witnessLength, finishLength, provedStates, complete, actors] = data;

  const states = [];
  const layers = Array.from({ length: layerCount }, () => []);
  let at = HEADER_SIZE;
  for (let id = 0; id < stateCount; id++, at += STATE_SIZE) {
    const flags = data[at + 4];
    const state = {
      id,
      depth: data[at],
      x: data[at + 1],
      order: data[at + 2],
      arrival: data[at + 3],
      broken: (flags & FLAG_BROKEN) !== 0,
      stuck: (flags & FLAG_STUCK) !== 0,
      succeeded: (flags & FLAG_SUCCEEDED) !== 0,
      shared: Array.from(data.subarray(at + 5, at + 8)),
      phases: Array.from(data.subarray(at + 8, at + 8 + actors)),
      lines: Array.from(data.subarray(at + 12, at + 12 + actors)),
      out: [],
    };
    states.push(state);
    layers[state.depth].push(state);
  }
  for (const layer of layers) layer.sort((a, b) => a.order - b.order);

  const edges = [];
  for (let id = 0; id < edgeCount; id++, at += EDGE_SIZE) {
    const edge = { id, from: data[at], to: data[at + 1], actor: data[at + 2], line: data[at + 3] };
    edges.push(edge);
    states[edge.from].out.push(edge);
  }

  const witness = Array.from(data.subarray(at, at + witnessLength), (id) => edges[id]);
  at += witnessLength;
  const finish = Array.from(data.subarray(at, at + finishLength), (id) => edges[id]);

  return {
    verdict: VERDICTS[verdict] ?? 'unknown',
    actors,
    provedStates,
    complete: complete === 1,
    states,
    edges,
    layers,
    witness,
    finish,
    violations: states.filter((state) => state.broken).length,
    widest: Math.max(...layers.map((layer) => layer.length)),
  };
}

/** The edges of a shortest path from the start to `state`. */
export function pathTo(report, state) {
  const path = [];
  while (state.arrival >= 0) {
    const edge = report.edges[state.arrival];
    path.unshift(edge);
    state = report.states[edge.from];
  }
  return path;
}

/** The states a path visits, the start included. */
export function statesOf(report, path) {
  return [report.states[0], ...path.map((edge) => report.states[edge.to])];
}
