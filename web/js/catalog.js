// What the page knows about each bug besides its copy: the pseudocode, which program each actor
// runs, and what the integers in a state mean. Line N of a program is line N of the model in
// engine/<bug>.blood; tests/catalog.test.mjs checks that the two match one to one.

const LETTERS = ['A', 'B', 'C', 'D'];
export const ACTOR_COUNTS = [2, 3, 4];

export function letterOf(actor) {
  return LETTERS[actor];
}

const deadlockTail = ['work, then unlock both', 'once all are done: exit'];
const LOCKS = ['orders', 'stock'];

export const BUGS = [
  {
    slug: 'double-spend',
    code: 0,
    programs: {
      broken: {
        withdrawal: ['if balance < 100: refuse', 'balance = balance - 100'],
      },
      fixed: {
        withdrawal: [['atomically:', '  if balance < 100: refuse', '  balance = balance - 100']],
      },
    },
    programOf: () => 'withdrawal',
    fields: [{ key: 'balance', slot: 0, type: 'number' }],
    phases: ['new', 'checked', 'paid', 'refused'],
    stepKey(edge, before, after) {
      const phase = after.phases[edge.actor];
      if (phase === 1) return 'enough';
      if (phase === 3) return 'refused';
      return edge.line === 1 ? 'check-and-withdraw' : 'withdraw';
    },
  },
  {
    slug: 'double-charge',
    code: 1,
    programs: {
      broken: {
        attempt: ['send("charge 100")', 'server: charged += 100', 'on answer: done', 'on timeout: next attempt'],
      },
      fixed: {
        attempt: [
          'send("charge 100", key)',
          ['server: if key is new:', '          charged += 100'],
          'on answer: done',
          'on timeout: next attempt, same key',
        ],
      },
    },
    programOf: () => 'attempt',
    fields: [
      { key: 'charged', slot: 0, type: 'number' },
      { key: 'key-seen', slot: 1, type: 'yes-no', only: 'fixed' },
    ],
    phases: ['waiting', 'sent', 'handled', 'answered', 'timed-out', 'timed-out-handled'],
    stepKey(edge, before, after) {
      if (edge.line === 2) return after.shared[0] > before.shared[0] ? 'charge' : 'skip';
      return ['', 'send', '', 'answer', 'timeout'][edge.line];
    },
  },
  {
    slug: 'deadlock',
    code: 2,
    programs: {
      broken: {
        'orders-first': ['lock(orders)', 'lock(stock)', ...deadlockTail],
        'stock-first': ['lock(stock)', 'lock(orders)', ...deadlockTail],
      },
      fixed: {
        'orders-first': ['lock(orders)', 'lock(stock)', ...deadlockTail],
      },
    },
    programOf: (actor, version) => (version === 'broken' && actor % 2 === 1 ? 'stock-first' : 'orders-first'),
    fields: LOCKS.map((key, slot) => ({ key, slot, type: 'owner' })),
    phases: ['new', 'has-first', 'has-both', 'finished'],
    stepKey(edge, before, after) {
      if (edge.line === 3) return 'unlock';
      if (edge.line === 4) return 'exit';
      return `lock-${LOCKS[after.shared[0] !== before.shared[0] ? 0 : 1]}`;
    },
  },
  {
    slug: 'stale-cache',
    code: 3,
    programs: {
      broken: {
        reader: ['if cached: return it', 'value = db.read()', 'cache.set(value)'],
        writer: ['db.write(new)', 'cache.delete()'],
      },
      fixed: {
        reader: [
          'if cached: return it',
          'value, v = db.read(), cache.version',
          'if cache.version == v: cache.set(value)',
        ],
        writer: ['db.write(new)', ['cache.delete()', 'cache.version += 1']],
      },
    },
    programOf: (actor) => (actor === 1 ? 'writer' : 'reader'),
    fields: [
      { key: 'database', slot: 0, type: 'value' },
      { key: 'cache', slot: 1, type: 'value' },
      { key: 'version', slot: 2, type: 'number', only: 'fixed' },
    ],
    phases: {
      reader: ['start', 'missed', 'has-old', 'has-new', 'has-new', 'done'],
      writer: ['before-write', 'written', 'done'],
    },
    stepKey(edge, before, after, version) {
      if (edge.actor === 1) {
        if (edge.line === 1) return 'write';
        return version === 'fixed' ? 'clear-and-bump' : 'clear';
      }
      const holdsOld = (state) => state.phases[edge.actor] === 2;
      if (edge.line === 1) return before.shared[1] === 0 ? 'miss' : 'hit';
      if (edge.line === 2) return holdsOld(after) ? 'read-old' : 'read-new';
      const held = before.phases[edge.actor] === 4 ? 1 : 0;
      if (version === 'fixed' && before.shared[2] !== held) return 'rejected';
      return holdsOld(before) ? 'fill-old' : 'fill-new';
    },
  },
  {
    slug: 'lost-job',
    code: 4,
    programs: {
      broken: {
        worker: ['job = queue.take()', 'queue.ack(job)', 'do(job)', 'or, while holding the job: crash'],
      },
      fixed: {
        worker: [
          'job = queue.take()',
          'if job is not done yet: do(job)',
          'queue.ack(job)',
          'or, while holding the job: crash',
        ],
      },
    },
    programOf: () => 'worker',
    fields: [
      { key: 'job', slot: 0, type: 'job' },
      { key: 'times-done', slot: 1, type: 'number' },
    ],
    phases: {
      broken: ['idle', 'has-job', 'acked', 'finished', 'crashed'],
      fixed: ['idle', 'has-job', 'did-job', 'finished', 'crashed'],
    },
    stepKey(edge, before, after, version) {
      if (edge.line === 1) return 'take';
      if (edge.line === 4) {
        if (after.shared[0] === 0) return 'crash-returned';
        return 'crash-lost';
      }
      const does = version === 'fixed' ? 2 : 3;
      if (edge.line !== does) return 'ack';
      return after.shared[1] > before.shared[1] ? 'do' : 'skip';
    },
  },
];

export const VERSIONS = ['broken', 'fixed'];

export function bugBySlug(slug) {
  return BUGS.find((bug) => bug.slug === slug);
}

/** Fields worth showing in this version. */
export function fieldsOf(bug, version) {
  return bug.fields.filter((field) => !field.only || field.only === version);
}

export function phaseKey(bug, version, actor, phase) {
  const names = Array.isArray(bug.phases)
    ? bug.phases
    : bug.phases[bug.programOf(actor, version)] ?? bug.phases[version];
  return names[phase];
}

/** The rows of text one pseudocode step takes. */
export function rowsOf(line) {
  return Array.isArray(line) ? line : [line];
}
