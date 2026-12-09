/**
 * Tiny synthesised sound kit (Web Audio). No audio files: every sound is
 * generated on the fly, so it is instant, offline and weighs nothing.
 */

export type SoundName = 'tap' | 'soft' | 'pop' | 'toggle' | 'whoosh' | 'drop' | 'chime' | 'pick' | 'trash';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

function audio(): { ctx: AudioContext; out: GainNode } | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    master = ctx.createGain();
    master.gain.value = 0.55;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return { ctx, out: master! };
}

/** iOS only lets audio start from a user gesture: call once on first pointerdown. */
export function unlockAudio(): void {
  const a = audio();
  if (!a) return;
  const buffer = a.ctx.createBuffer(1, 1, 22050);
  const src = a.ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(a.out);
  src.start(0);
}

interface ToneOpts {
  type?: OscillatorType;
  from: number;
  to?: number;
  duration: number;
  gain: number;
  delay?: number;
  attack?: number;
}

function tone(a: { ctx: AudioContext; out: GainNode }, o: ToneOpts): void {
  const t0 = a.ctx.currentTime + (o.delay ?? 0);
  const osc = a.ctx.createOscillator();
  const g = a.ctx.createGain();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.from, t0);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + o.duration);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(o.gain, t0 + (o.attack ?? 0.004));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.duration);
  osc.connect(g).connect(a.out);
  osc.start(t0);
  osc.stop(t0 + o.duration + 0.02);
}

function noise(a: { ctx: AudioContext; out: GainNode }, duration: number, gain: number, from: number, to: number): void {
  const t0 = a.ctx.currentTime;
  const len = Math.floor(a.ctx.sampleRate * duration);
  const buffer = a.ctx.createBuffer(1, len, a.ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.ctx.createBufferSource();
  src.buffer = buffer;
  const filter = a.ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.2;
  filter.frequency.setValueAtTime(from, t0);
  filter.frequency.exponentialRampToValueAtTime(to, t0 + duration);
  const g = a.ctx.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  src.connect(filter).connect(g).connect(a.out);
  src.start(t0);
}

const SOUNDS: Record<SoundName, (a: { ctx: AudioContext; out: GainNode }) => void> = {
  tap: (a) => tone(a, { type: 'triangle', from: 1800, to: 900, duration: 0.045, gain: 0.18 }),
  soft: (a) => tone(a, { type: 'sine', from: 900, to: 600, duration: 0.05, gain: 0.12 }),
  pick: (a) => {
    tone(a, { type: 'sine', from: 660, to: 990, duration: 0.09, gain: 0.16 });
  },
  pop: (a) => {
    tone(a, { type: 'sine', from: 320, to: 880, duration: 0.11, gain: 0.3, attack: 0.002 });
    tone(a, { type: 'triangle', from: 1320, duration: 0.06, gain: 0.06, delay: 0.03 });
  },
  toggle: (a) => {
    tone(a, { type: 'triangle', from: 1200, duration: 0.03, gain: 0.14 });
    tone(a, { type: 'triangle', from: 1600, duration: 0.04, gain: 0.12, delay: 0.045 });
  },
  whoosh: (a) => noise(a, 0.22, 0.22, 600, 3200),
  trash: (a) => {
    noise(a, 0.18, 0.2, 2400, 400);
    tone(a, { type: 'sine', from: 220, to: 110, duration: 0.16, gain: 0.18, delay: 0.05 });
  },
  drop: (a) => {
    tone(a, { type: 'sine', from: 180, to: 90, duration: 0.12, gain: 0.32 });
    tone(a, { type: 'triangle', from: 900, to: 700, duration: 0.04, gain: 0.08 });
  },
  chime: (a) => {
    [880, 1108.73, 1318.51].forEach((f, i) =>
      tone(a, { type: 'sine', from: f, duration: 0.6, gain: 0.14, delay: i * 0.07, attack: 0.01 }),
    );
  },
};

export function playSound(name: SoundName): void {
  const a = audio();
  if (a) SOUNDS[name](a);
}
