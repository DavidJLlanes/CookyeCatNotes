/**
 * Tiny synthesised sound kit (Web Audio). No audio files: every sound is
 * generated on the fly, so it is instant, offline and weighs nothing.
 */

export type SoundName = 'tap' | 'soft' | 'pop' | 'toggle' | 'whoosh' | 'drop' | 'chime' | 'pick' | 'trash' | 'page' | 'ink' | 'pencil' | 'stamp' | 'pin' | 'openBook' | 'closeBook' | 'rings' | 'purr';

let volume = 0.65;
export function setSoundVolume(percent: number): void {
  volume = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) / 100 : 0.65;
  if (master && ctx) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.012);
}

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

type SessionType = 'auto' | 'playback' | 'ambient' | 'play-and-record';
type AudioSessionNav = Navigator & { audioSession?: { type: SessionType } };

/** Safari 16.4+ (iPhone, also Chrome on iPhone) exposes navigator.audioSession. */
export const audioSessionSupported = typeof navigator !== 'undefined' && !!(navigator as AudioSessionNav).audioSession;

let wantedSession: SessionType = 'auto';

function applySession(type: SessionType): void {
  const session = (navigator as AudioSessionNav).audioSession;
  if (!session || session.type === type) return;
  try {
    session.type = type;
  } catch {
    /* older engines reject unknown values: keep the default */
  }
}

/**
 * iPhone's silent switch mutes Web Audio by default ("ambient" session).
 * `playback` makes taps audible even when silenced, at the price of pausing
 * music from other apps, so it is opt-in. The context is rebuilt so the new
 * session applies to the very next sound.
 */
export function setPlayInSilentMode(on: boolean): void {
  wantedSession = on ? 'playback' : 'auto';
  applySession(wantedSession);
  if (ctx) {
    void ctx.close().catch(() => undefined);
    ctx = null;
    master = null;
  }
}

/** Voice recording needs the microphone session; give it back afterwards. */
export function setRecordingSession(on: boolean): void {
  applySession(on ? 'play-and-record' : wantedSession);
}

function audio(): { ctx: AudioContext; out: GainNode } | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  if (!ctx || ctx.state === 'closed') {
    applySession(wantedSession);
    ctx = new AudioContext({ latencyHint: 'interactive' });
    master = ctx.createGain();
    master.gain.value = volume;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
  }
  // iOS also reports "interrupted" (after a call, Siri or the screen locking).
  if (ctx.state !== 'running') void ctx.resume().catch(() => undefined);
  return { ctx, out: master! };
}

export type AudioState = 'unsupported' | 'idle' | 'locked' | 'running';

export function audioState(): AudioState {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return 'unsupported';
  if (!ctx) return 'idle';
  return ctx.state === 'running' ? 'running' : 'locked';
}

/** iOS only lets audio start from a user gesture: call from a tap/click/key handler. */
export function unlockAudio(): void {
  const a = audio();
  if (!a) return;
  const buffer = a.ctx.createBuffer(1, 1, 22050);
  const src = a.ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(a.out);
  src.start(0);
}

/**
 * Keeps trying to unlock on every kind of gesture until the context really
 * runs. On iPhone a touch's pointerdown is NOT a user activation (touchend and
 * click are), so a one-shot pointerdown unlock left the sounds mute forever.
 * Coming back to the app (which suspends/interrupts the context) re-arms it.
 */
export function armAudioUnlock(): () => void {
  const events = ['pointerdown', 'touchend', 'click', 'keydown'] as const;
  let armed = false;
  const onGesture = (): void => {
    unlockAudio();
    if (ctx?.state === 'running') disarm();
    else ctx?.addEventListener('statechange', onState);
  };
  const onState = (): void => {
    if (ctx?.state === 'running') disarm();
  };
  const arm = (): void => {
    if (armed) return;
    armed = true;
    events.forEach((e) => window.addEventListener(e, onGesture, { capture: true, passive: true }));
  };
  const disarm = (): void => {
    if (!armed) return;
    armed = false;
    events.forEach((e) => window.removeEventListener(e, onGesture, { capture: true }));
  };
  const onVisible = (): void => {
    if (document.visibilityState === 'visible' && ctx?.state !== 'running') arm();
  };
  arm();
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('pageshow', onVisible);
  return () => {
    disarm();
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('pageshow', onVisible);
  };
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

function noise(a: { ctx: AudioContext; out: GainNode }, duration: number, gain: number, from: number, to: number, delay = 0): void {
  const t0 = a.ctx.currentTime + delay;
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

/**
 * Every pitched sound lives on one scale (D major pentatonic) so any
 * sequence of taps sounds like a melody rather than random blips.
 * Volume follows importance: tiny UI ticks are whispers, results are fuller.
 */
const NOTE = {
  D4: 293.66, E4: 329.63, Fs4: 369.99, A4: 440, B4: 493.88,
  D5: 587.33, E5: 659.25, Fs5: 739.99, A5: 880, B5: 987.77,
  D6: 1174.66, E6: 1318.51, Fs6: 1479.98, A6: 1760,
  D3: 146.83, A3: 220,
} as const;

const SOUNDS: Record<SoundName, (a: { ctx: AudioContext; out: GainNode }) => void> = {
  purr: ({ ctx, out }) => {
    // Two soft breaths with a pulsing throat resonance audible on a small speaker.
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.4), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let phase = 0;
    let air = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / ctx.sampleRate;
      phase += (24 + 2 * Math.sin(4.5 * t)) * 2 * Math.PI / ctx.sampleRate;
      const breath = Math.sin(Math.PI * i / data.length) * (0.72 + 0.28 * Math.sin(t * 9));
      air = 0.93 * air + 0.07 * (Math.random() * 2 - 1);
      data[i] = breath * (0.58 + 0.42 * Math.cos(phase)) *
        (0.21 * Math.sin(phase * 5) + 0.09 * Math.sin(phase * 8) + air * 0.35);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(out);
    source.start();
  },
  tap: (a) => tone(a, { type: 'triangle', from: NOTE.A6, to: NOTE.A5, duration: 0.04, gain: 0.12 }),
  soft: (a) => tone(a, { type: 'sine', from: NOTE.D6, to: NOTE.A5, duration: 0.05, gain: 0.08 }),
  pick: (a) => tone(a, { type: 'sine', from: NOTE.E5, to: NOTE.B5, duration: 0.09, gain: 0.14 }),
  pop: (a) => {
    tone(a, { type: 'sine', from: NOTE.D4, to: NOTE.A5, duration: 0.11, gain: 0.26, attack: 0.002 });
    tone(a, { type: 'triangle', from: NOTE.D6, duration: 0.07, gain: 0.05, delay: 0.035 });
  },
  toggle: (a) => {
    tone(a, { type: 'triangle', from: NOTE.Fs5, duration: 0.035, gain: 0.11 });
    tone(a, { type: 'triangle', from: NOTE.A5, duration: 0.05, gain: 0.1, delay: 0.05 });
  },
  whoosh: (a) => noise(a, 0.22, 0.16, 600, 3200),
  page: (a) => {
    noise(a, 0.13, 0.09, 1600, 4800);
    noise(a, 0.24, 0.13, 4200, 760, 0.064);
    noise(a, 0.08, 0.08, 950, 330, 0.21);
  },
  pencil: (a) => {
    const grain = 3100 + Math.random() * 1100;
    noise(a, 0.065, 0.038, grain, 2100);
    noise(a, 0.047, 0.024, 2100, grain, 0.04);
  },
  stamp: (a) => {
    noise(a, 0.085, 0.24, 1800, 380);
    tone(a, { from: 230, to: 87, gain: 0.32, duration: 0.15, attack: 0.002 });
    noise(a, 0.05, 0.075, 1150, 2200, 0.097);
  },
  pin: (a) => {
    noise(a, 0.048, 0.14, 5100, 1800);
    tone(a, { from: 850, to: 260, gain: 0.12, duration: 0.045 });
    tone(a, { from: 2350, gain: 0.035, duration: 0.09, delay: 0.012 });
  },
  rings: (a) => {
    for (const delay of [0, 0.064]) {
      noise(a, 0.034, 0.09, 4900, 2000, delay);
      [1350, 2170, 3520].forEach((from, i) =>
        tone(a, { from, delay, duration: 0.19 - i * 0.04, gain: 0.046 / (1 + i) }));
    }
  },
  openBook: (a) => {
    SOUNDS.rings(a);
    noise(a, 0.27, 0.17, 430, 1350);
    noise(a, 0.18, 0.09, 2900, 1200, 0.12);
    tone(a, { from: 180, to: 105, gain: 0.16, duration: 0.16, delay: 0.23 });
  },
  closeBook: (a) => {
    noise(a, 0.19, 0.12, 3400, 640);
    noise(a, 0.12, 0.21, 1000, 360, 0.13);
    tone(a, { from: 158, to: 66, gain: 0.29, duration: 0.22, delay: 0.13 });
  },
  // A pen's quick stroke across the line, then a tiny lift.
  ink: (a) => {
    noise(a, 0.12, 0.08, 2600, 5200);
    tone(a, { type: 'sine', from: NOTE.B5, to: NOTE.E6, duration: 0.06, gain: 0.06, delay: 0.08 });
  },
  trash: (a) => {
    // Irregular creases, then a soft impact.
    for (const delay of [0, 0.024, 0.072, 0.091, 0.138, 0.19, 0.206, 0.26]) {
      noise(a, 0.055 + Math.random() * 0.05, 0.11, 2800 + Math.random() * 2800, 820, delay);
    }
    noise(a, 0.15, 0.15, 800, 280, 0.27);
  },
  drop: (a) => {
    tone(a, { type: 'sine', from: NOTE.A3, to: NOTE.D3, duration: 0.12, gain: 0.28 });
    tone(a, { type: 'triangle', from: NOTE.Fs5, duration: 0.04, gain: 0.06 });
  },
  chime: (a) => {
    [NOTE.D5, NOTE.Fs5, NOTE.A5, NOTE.D6].forEach((f, i) =>
      tone(a, { type: 'sine', from: f, duration: 0.7, gain: 0.12, delay: i * 0.07, attack: 0.01 }),
    );
  },
};

/**
 * Plays a sound, optionally placed in the stereo field (-1 left … 1 right)
 * so a tap on the left of the screen is heard a little to the left.
 */
export function playSound(name: SoundName, pan = 0): void {
  const a = audio();
  if (!a || !volume) return;
  if (!pan || typeof a.ctx.createStereoPanner !== 'function') return SOUNDS[name](a);
  const panner = a.ctx.createStereoPanner();
  panner.pan.value = Math.max(-1, Math.min(1, pan));
  panner.connect(a.out);
  SOUNDS[name]({ ctx: a.ctx, out: panner as unknown as GainNode });
  setTimeout(() => panner.disconnect(), 1500);
}
