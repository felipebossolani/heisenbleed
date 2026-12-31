// A few soft notes made in code. Silent until the person turns sound on.

let context = null;
let output = null;

export const sound = {
  get on() { return context !== null; },

  toggle() {
    if (context) {
      context.close();
      context = null;
      return false;
    }
    context = new AudioContext();
    output = context.createGain();
    output.gain.value = 0.22;
    output.connect(context.destination);
    return true;
  },

  /** One layer of states appears. */
  layer(index) {
    note({ from: 220 * 2 ** ((index * 2) / 12), length: 0.16, level: 0.25, type: 'triangle' });
  },

  /** One step of the path. */
  step(index) {
    note({ from: 330 - index * 18, to: 250 - index * 16, length: 0.22, level: 0.4 });
  },

  /** The path reached the bug: a low drop. */
  bug() {
    note({ from: 190, to: 62, length: 0.9, level: 0.9 });
    note({ from: 760, to: 300, length: 0.16, level: 0.25, delay: 0.42 });
  },

  proved() {
    [261.6, 329.6, 392].forEach((from, i) => note({ from, length: 1.3, level: 0.3, delay: i * 0.09 }));
  },
};

function note({ from, to = from, length, level, type = 'sine', delay = 0 }) {
  if (!context) return;
  const start = context.currentTime + delay;
  const tone = context.createOscillator();
  const volume = context.createGain();
  tone.type = type;
  tone.frequency.setValueAtTime(from, start);
  tone.frequency.exponentialRampToValueAtTime(to, start + length);
  volume.gain.setValueAtTime(0.0001, start);
  volume.gain.exponentialRampToValueAtTime(level, start + 0.012);
  volume.gain.exponentialRampToValueAtTime(0.0001, start + length);
  tone.connect(volume).connect(output);
  tone.start(start);
  tone.stop(start + length + 0.05);
}
