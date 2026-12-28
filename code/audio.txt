import { duration as DURATION } from './tracks.ts';

// Original arrangements. Notes use MIDI pitches and times are in seconds.
// Render each track on demand. Playback, looping and fades run on the audio clock.
const RATE = 22050;
const FRAMES = DURATION * RATE;
export { FRAMES as framesPerChannel };
const TABLE = 8192;
const FADE = 0.09;

type Part = readonly [start: number, note: number];
interface Score {
  chords: number[][];
  melody: Part[];
  pad: number[];
  lead: number[];
  attack: number;
  length: number;
  detune: number;
  echo: number;
}

const scores: Score[] = [
  {
    // Studio · Dmaj9 — A6/9 — Bm9 — Gmaj9
    chords: [
      [38, 45, 54, 61, 64],
      [45, 52, 59, 61, 66],
      [47, 54, 57, 62, 73],
      [43, 50, 57, 59, 66],
    ],
    melody: [
      [0.5, 69],
      [2, 66],
      [3, 64],
      [5.5, 62],
      [7, 64],
      [8.5, 71],
      [10, 69],
      [12.5, 66],
      [13.5, 64],
      [15, 61],
      [16.5, 62],
      [18, 66],
      [19, 69],
      [21, 73],
      [22.5, 69],
      [24.5, 71],
      [26, 69],
      [27, 66],
      [29.5, 62],
    ],
    pad: [1, 0.25, 0.11, 0.036],
    lead: [1, 0.24, 0.095, 0.035, 0.02],
    attack: 0.14,
    length: 4.8,
    detune: 0.0021,
    echo: 0.75,
  },
  {
    // Palette · rolling harp figures over open fifths
    chords: [
      [41, 48, 57, 64, 67],
      [36, 43, 55, 59, 62],
      [45, 52, 55, 60, 64],
      [43, 50, 57, 60, 62],
    ],
    melody: [
      [0.1, 60],
      [0.6, 64],
      [1.1, 67],
      [1.6, 72],
      [3.1, 69],
      [4.6, 67],
      [5.1, 64],
      [6.6, 60],
      [8.1, 55],
      [8.6, 62],
      [9.1, 64],
      [9.6, 67],
      [11.1, 71],
      [12.6, 67],
      [13.1, 62],
      [14.6, 64],
      [16.1, 57],
      [16.6, 60],
      [17.1, 64],
      [17.6, 67],
      [19.1, 72],
      [20.6, 76],
      [21.1, 72],
      [22.6, 67],
      [24.1, 55],
      [24.6, 62],
      [25.1, 67],
      [25.6, 69],
      [27.1, 74],
      [28.6, 72],
      [29.1, 69],
      [30.6, 67],
    ],
    pad: [1, 0.15, 0.05],
    lead: [1, 0.34, 0.21, 0.09, 0.06, 0.035, 0.02],
    attack: 0.016,
    length: 2.85,
    detune: 0.0014,
    echo: 0.375,
  },
  {
    // Preview · F-sharp minor, with a quiet octave above the sustained notes
    chords: [
      [42, 49, 57, 61, 68],
      [38, 45, 54, 61, 64],
      [40, 47, 56, 59, 66],
      [37, 44, 52, 59, 63],
    ],
    melody: [
      [0.4, 61],
      [3.4, 69],
      [5, 68],
      [6.5, 64],
      [9, 66],
      [11, 61],
      [13.5, 64],
      [15, 66],
      [17, 71],
      [19.5, 68],
      [21, 66],
      [23, 64],
      [25, 63],
      [27.5, 59],
      [29, 56],
      [30.5, 61],
    ],
    pad: [1, 0.05, 0.08, 0.09, 0, 0.025],
    lead: [1, 0.045, 0.02, 0.14, 0, 0, 0, 0.045],
    attack: 0.32,
    length: 6.4,
    detune: 0.0035,
    echo: 1.125,
  },
];

function waveTable(partials: number[]) {
  return Float32Array.from({ length: TABLE }, (_, i) => {
    const phase = (i * Math.PI * 2) / TABLE;
    return partials.reduce((sum, level, n) => sum + level * Math.sin((n + 1) * phase), 0);
  });
}

type Stereo = [left: Float32Array, right: Float32Array];

/** Two gently detuned oscillators per note, with a different stereo balance. */
function addNote(
  [left, right]: Stereo,
  score: Score,
  wave: Float32Array,
  start: number,
  note: number,
  level: number,
  pan: number,
  lead = false,
) {
  const step = (440 * 2 ** ((note - 69) / 12) * TABLE) / RATE;
  const length = Math.round((lead ? score.length : 12) * RATE);
  const attack = (lead ? score.attack : 4) * RATE;
  const release = (lead ? 0.3 : 4) * RATE;
  const decay = lead ? Math.exp(-4.8 / length) : 1;
  const detuned = step * (1 + score.detune);
  const leftGain = 1 - pan;
  // Balance the wider chorus on the right against the stronger dry tone on the left.
  const rightGain = 1.14 * (1 + pan);
  let sample = Math.round(start * RATE + FRAMES) % FRAMES;
  let phase = 0;
  let second = TABLE / 8;
  for (let i = 0; i < length; i++) {
    const x = Math.min(1, i / attack, (length - i) / release);
    const gain = level * x * x * (3 - 2 * x);
    const fundamental = wave[phase & (TABLE - 1)];
    const chorus = wave[second & (TABLE - 1)];
    left[sample] += (0.8 * fundamental + 0.2 * chorus) * gain * leftGain;
    right[sample] += (0.48 * fundamental + 0.52 * chorus) * gain * rightGain;
    // Wrap overlapping attacks and release tails across both ends of the loop.
    if (++sample === FRAMES) sample = 0;
    phase += step;
    second += detuned;
    level *= decay;
  }
}

/** Band-limited noise with an eight-second swell. Crossfade the last second into the first. */
function surf(channel: Float32Array, seed: number) {
  let low = 0;
  let high = 0;
  const width = FRAMES / 4;
  const phase = (seed % 5) / 20;
  for (let i = 0; i < FRAMES + RATE; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2 ** 31 - 1;
    const swell = 0.5 + 0.5 * Math.cos(2 * Math.PI * (i / width + phase));
    low += 0.037 * (noise - low);
    high += (0.16 + 0.28 * swell) * (noise - high);
    const edge = Math.min(1, i / RATE, (FRAMES + RATE - i) / RATE);
    channel[i % FRAMES] += (high - low) * (0.004 + 0.018 * swell ** 2) * edge;
  }
}

/** Alternating echoes read from the dry signal, including the preceding cycle. */
function addSpace([left, right]: Stereo, seconds: number) {
  const dryLeft = left.slice();
  const dryRight = right.slice();
  const delay = Math.round(seconds * RATE);
  const reflection = Math.round(0.097 * RATE);
  for (let i = 0; i < FRAMES; i++) {
    const early = (FRAMES + i - reflection) % FRAMES;
    const first = (FRAMES + i - delay) % FRAMES;
    const second = (FRAMES + i - delay * 2) % FRAMES;
    const third = (FRAMES + i - delay * 3) % FRAMES;
    left[i] +=
      dryRight[early] * 0.09 +
      dryRight[first] * 0.23 +
      dryLeft[second] * 0.12 +
      dryRight[third] * 0.055;
    right[i] +=
      dryLeft[early] * 0.13 +
      dryLeft[first] * 0.14 +
      dryRight[second] * 0.19 +
      dryLeft[third] * 0.065;
  }
}

/** Share the same stereo mix between offline waveform generation and playback. */
export async function renderScore(channels: Stereo, index: number) {
  const score = scores[index];
  const pad = waveTable(score.pad);
  const lead = waveTable(score.lead);

  // On slower devices, give the interface a frame between phrases.
  for (const [bar, notes] of score.chords.entries()) {
    const started = performance.now();
    notes.forEach((note, i) => {
      const level = [0.035, 0.023, 0.022, 0.017, 0.013][i];
      const pan = [0, -0.23, 0.25, -0.32, 0.34][i];
      addNote(channels, score, pad, bar * 8 - 2, note, level, pan);
    });
    for (const [start, note] of score.melody) {
      if (Math.floor(start / 8) !== bar) continue;
      addNote(channels, score, lead, start, note, 0.046, 0.3 * Math.sin(start), true);
    }
    if (typeof requestAnimationFrame === 'function' && performance.now() - started > 7) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }
  addSpace(channels, score.echo);
  if (index === 1) {
    surf(channels[0], 47);
    surf(channels[1], 83);
  }
}

async function compose(context: AudioContext, index: number) {
  const buffer = context.createBuffer(2, FRAMES, RATE);
  await renderScore([buffer.getChannelData(0), buffer.getChannelData(1)], index);
  return buffer;
}

function wrap(seconds: number) {
  return ((seconds % DURATION) + DURATION) % DURATION;
}

interface Voice {
  source: AudioBufferSourceNode;
  envelope: GainNode;
  start: number;
}

/** Opt-in transport. Position, starts and fades all share the Web Audio clock. */
export function createSound() {
  const context = new AudioContext();
  const cache = new Map<number, Promise<AudioBuffer>>();
  let track = 0;
  let offset = 0;
  let active: Voice | undefined;
  let requested = false;
  let revision = 0;
  let suspendTimer: ReturnType<typeof setTimeout> | undefined;

  function position() {
    return active ? wrap(offset + context.currentTime - active.start) : offset;
  }

  function release() {
    if (!active) return;
    const { source, envelope, start } = active;
    active = undefined;
    const now = context.currentTime;
    // A seek during the attack must release from the current level.
    const level = Math.min(1, (now - start) / FADE);
    envelope.gain.cancelScheduledValues(now);
    envelope.gain.setValueAtTime(level, now);
    envelope.gain.linearRampToValueAtTime(0, now + FADE);
    source.stop(now + FADE);
  }

  function start(buffer: AudioBuffer) {
    const source = context.createBufferSource();
    const envelope = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.connect(envelope).connect(context.destination);
    source.onended = () => {
      source.disconnect();
      envelope.disconnect();
    };
    const now = context.currentTime;
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(1, now + FADE);
    source.start(now, offset);
    active = { source, envelope, start: now };
  }

  function mute() {
    requested = false;
    ++revision;
    offset = position();
    release();
    clearTimeout(suspendTimer);
    suspendTimer = setTimeout(
      () => {
        if (context.state !== 'closed') void context.suspend();
      },
      FADE * 1000 + 100,
    );
  }

  async function play() {
    const request = ++revision;
    requested = true;
    clearTimeout(suspendTimer);
    try {
      await context.resume();
      if (request !== revision || active) return;
      const index = track;
      let task = cache.get(index);
      if (!task) {
        task = compose(context, index);
        cache.set(index, task);
        task.catch(() => cache.delete(index));
      }
      const buffer = await task;
      if (request === revision) start(buffer);
    } catch (error) {
      if (request !== revision) return;
      mute();
      throw error;
    }
  }

  return {
    get playing() {
      return requested;
    },
    get position() {
      return position();
    },
    play,
    mute,
    tune(index: number) {
      if (!Number.isInteger(index) || !scores[index] || index === track) return;
      track = index;
      offset = 0;
      release();
      if (requested) void play().catch(mute);
    },
    seek(seconds: number) {
      if (!Number.isFinite(seconds)) return;
      const buffer = active?.source.buffer;
      release();
      offset = wrap(seconds);
      if (buffer) start(buffer);
    },
  };
}
