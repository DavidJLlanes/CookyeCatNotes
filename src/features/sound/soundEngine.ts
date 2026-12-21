import gentle from './purr-1.mp3';
import deep from './purr-2.mp3';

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
let recordingSession = false;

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
  const next: SessionType = on ? 'playback' : 'auto';
  if (next === wantedSession) return;
  wantedSession = next;
  applySession(wantedSession);
  rebuild();
}

/**
 * Voice recording needs the microphone session; give it back afterwards.
 * On iPhone, switching the session away and back leaves the old context
 * "running" but silent, so it is replaced once recording ends.
 */
export function setRecordingSession(on: boolean): void {
  if (on === recordingSession) return;
  recordingSession = on;
  applySession(on ? 'play-and-record' : wantedSession);
  if (!on) rebuild();
}

/*
 * Why sounds went missing "sometimes":
 * - The context can stop running while the app is on screen (iOS interrupts it
 *   for Siri, a notification, other audio or the microphone; a closed context
 *   after a settings change). Unlocking was only re-armed when the app came
 *   back from the background, so every later sound fell on a dead context.
 * - A sound played while the context was suspended was scheduled on a frozen
 *   clock: it was lost, or burst out late together with others.
 * - WebKit sometimes leaves a context "running" whose clock no longer moves.
 * Now any context that leaves "running" re-arms the unlock, sounds wait a
 * moment for it to resume (stale ones are dropped), and a stalled or
 * unrecoverable context is replaced on the next tap.
 */
const GESTURES = ['pointerdown', 'touchend', 'click', 'keydown'] as const;
/** A sound that waited longer than this for the context is dropped. */
const MAX_WAIT_MS = 400;
/** Schedules a hair ahead so attacks aren't clipped by a late render quantum. */
const LEAD = 0.008;

let armed = false;
let lastResumeAt = 0;
let clock = { t: 0, at: 0 };
const pending: { name: SoundName; pan: number; at: number }[] = [];

function arm(): void {
  if (armed || typeof window === 'undefined') return;
  armed = true;
  GESTURES.forEach((e) => window.addEventListener(e, unlockAudio, { capture: true, passive: true }));
}

function disarm(): void {
  if (!armed) return;
  armed = false;
  GESTURES.forEach((e) => window.removeEventListener(e, unlockAudio, { capture: true }));
}

function sampleClock(): void {
  clock = { t: ctx?.currentTime ?? 0, at: performance.now() };
}

/** A "running" context whose clock has (almost) not moved: WebKit's silent zombie. */
function stalled(): boolean {
  if (!ctx || ctx.state !== 'running') return false;
  const wall = (performance.now() - clock.at) / 1000;
  const moved = ctx.currentTime - clock.t;
  if (wall < 0.3) return false;
  const stuck = moved < wall * 0.2;
  if (!stuck) sampleClock();
  return stuck;
}

/** Drops the current context; the next sound or tap builds a fresh one. */
function rebuild(): void {
  const old = ctx;
  ctx = null;
  master = null;
  if (old) {
    old.onstatechange = null;
    void old.close().catch(() => undefined);
  }
  arm();
}

function resume(c: AudioContext): void {
  lastResumeAt = performance.now();
  void c.resume().catch(() => undefined);
}

function audio(): { ctx: AudioContext; out: GainNode } | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  if (!ctx || ctx.state === 'closed') {
    applySession(recordingSession ? 'play-and-record' : wantedSession);
    const c = new AudioContext({ latencyHint: 'interactive' });
    ctx = c;
    master = c.createGain();
    master.gain.value = volume;
    const comp = c.createDynamicsCompressor();
    master.connect(comp).connect(c.destination);
    sampleClock();
    c.onstatechange = () => {
      if (c !== ctx) return;
      if (c.state === 'running') {
        sampleClock();
        disarm();
        flush();
      } else arm();
    };
    if (c.state !== 'running') arm();
  }
  // iOS also reports "interrupted" (after a call, Siri or the screen locking).
  if (ctx.state !== 'running') resume(ctx);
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
  // A context that is stuck, or that an earlier tap could not wake, is replaced
  // now, inside this gesture, where a new one is allowed to start.
  if (ctx && (stalled() || (ctx.state !== 'running' && lastResumeAt && performance.now() - lastResumeAt > 500))) rebuild();
  const a = audio();
  if (!a) return;
  const buffer = a.ctx.createBuffer(1, 1, 22050);
  const src = a.ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(a.out);
  src.start(0);
  if (a.ctx.state === 'running') disarm();
}

/**
 * Keeps trying to unlock on every kind of gesture until the context really
 * runs. On iPhone a touch's pointerdown is NOT a user activation (touchend and
 * click are). It re-arms by itself whenever the context stops running, and on
 * return to the app.
 */
export function armAudioUnlock(): () => void {
  const onVisible = (): void => {
    if (document.visibilityState !== 'visible') return;
    if (!ctx || ctx.state !== 'running') arm();
    else sampleClock();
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

function flush(): void {
  const now = performance.now();
  const ready = pending.splice(0).filter((p) => now - p.at < MAX_WAIT_MS);
  ready.forEach((p) => playSound(p.name, p.pan));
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
  const t0 = a.ctx.currentTime + LEAD + (o.delay ?? 0);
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
  const t0 = a.ctx.currentTime + LEAD + delay;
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
  const attack = Math.min(duration * 0.1, 0.012);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(gain * 0.28, t0 + duration * 0.48);
  g.gain.linearRampToValueAtTime(0, t0 + duration);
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

// Decode once per clip. AudioBuffers can be reused after iOS changes session.
const clips = [deep, gentle] as const;
const decoded = new Map<string, Promise<AudioBuffer>>();
let nextClip = 0;
let purring: AudioContext | undefined;

async function purr(a: { ctx: AudioContext; out: GainNode }) {
  if (purring === a.ctx) return;
  purring = a.ctx;
  const url = clips[nextClip]!;
  nextClip = 1 - nextClip;
  const release = () => { if (purring === a.ctx) purring = undefined; };
  try {
    let pending = decoded.get(url);
    if (!pending) {
      pending = fetch(url).then((response) => {
        if (!response.ok) throw new Error('Audio unavailable');
        return response.arrayBuffer();
      }).then((bytes) => a.ctx.decodeAudioData(bytes));
      decoded.set(url, pending);
    }
    const buffer = await pending;
    if (a.ctx !== ctx || document.hidden || !volume) return release();
    const source = a.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(a.out);
    source.onended = release;
    source.start();
  } catch {
    decoded.delete(url);
    release();
  }
}

const SOUNDS: Record<SoundName, (a: { ctx: AudioContext; out: GainNode }) => void> = {
  purr: (a) => { void purr(a); },
  tap: (a) => {
    tone(a, { from: NOTE.E5, to: NOTE.D5, duration: 0.075, gain: 0.082 });
    noise(a, 0.034, 0.036, 1450, 620);
  },
  soft: (a) => tone(a, { from: NOTE.A4, to: NOTE.Fs4, duration: 0.085, gain: 0.064 }),
  pick: (a) => tone(a, { from: NOTE.Fs5, duration: 0.13, gain: 0.09 }),
  pop: (a) => {
    tone(a, { from: NOTE.D4, to: NOTE.A4, duration: 0.14, gain: 0.15 });
    tone(a, { from: NOTE.A5, duration: 0.095, gain: 0.028, delay: 0.021 });
  },
  toggle: (a) => {
    noise(a, 0.038, 0.045, 1850, 710);
    tone(a, { from: NOTE.D5, duration: 0.065, gain: 0.081 });
    tone(a, { from: NOTE.A4, duration: 0.085, gain: 0.092, delay: 0.032 });
  },
  whoosh: (a) => noise(a, 0.24, 0.092, 480, 1650),
  page: (a) => {
    const paper = 2350 + Math.random() * 350;
    noise(a, 0.14, 0.065, 820, paper);
    noise(a, 0.23, 0.082, paper, 590, 0.068);
    noise(a, 0.09, 0.065, 760, 330, 0.203);
  },
  pencil: (a) => {
    const grain = 2450 + Math.random() * 650;
    noise(a, 0.065, 0.038, grain, 2100);
    noise(a, 0.047, 0.024, 2100, grain, 0.04);
  },
  stamp: (a) => {
    noise(a, 0.085, 0.15, 1400, 380);
    tone(a, { from: 230, to: 87, gain: 0.21, duration: 0.15, attack: 0.002 });
    noise(a, 0.05, 0.075, 1150, 2200, 0.097);
  },
  pin: (a) => {
    noise(a, 0.048, 0.08, 2900, 1400);
    tone(a, { from: 850, to: 260, gain: 0.12, duration: 0.045 });
    tone(a, { from: 1650, gain: 0.023, duration: 0.09, delay: 0.012 });
  },
  rings: (a) => {
    for (const delay of [0, 0.064]) {
      noise(a, 0.034, 0.055, 2850, 1350, delay);
      [960, 1540, 2410].forEach((from, i) =>
        tone(a, { from, delay, duration: 0.19 - i * 0.04, gain: 0.033 / (1 + i) }));
    }
  },
  openBook: (a) => {
    SOUNDS.rings(a);
    noise(a, 0.27, 0.11, 430, 1350);
    noise(a, 0.18, 0.09, 2900, 1200, 0.12);
    tone(a, { from: 180, to: 105, gain: 0.16, duration: 0.16, delay: 0.23 });
  },
  closeBook: (a) => {
    noise(a, 0.19, 0.08, 2600, 640);
    noise(a, 0.12, 0.14, 1000, 360, 0.13);
    tone(a, { from: 158, to: 66, gain: 0.2, duration: 0.22, delay: 0.13 });
  },
  // A pen's quick stroke across the line, then a tiny lift.
  ink: (a) => {
    noise(a, 0.12, 0.052, 1750, 3100);
    noise(a, 0.055, 0.04, 2100, 960, 0.085);
  },
  trash: (a) => {
    // Irregular creases, then a soft impact.
    for (const delay of [0, 0.024, 0.072, 0.091, 0.138, 0.19, 0.206, 0.26]) {
      noise(a, 0.055 + Math.random() * 0.05, 0.068, 1850 + Math.random() * 1450, 820, delay);
    }
    noise(a, 0.15, 0.15, 800, 280, 0.27);
  },
  drop: (a) => {
    tone(a, { type: 'sine', from: NOTE.A3, to: NOTE.D3, duration: 0.12, gain: 0.18 });
    tone(a, { type: 'triangle', from: NOTE.Fs5, duration: 0.04, gain: 0.06 });
  },
  chime: (a) => {
    [NOTE.D4, NOTE.A4, NOTE.Fs5].forEach((f, i) =>
      tone(a, { type: 'sine', from: f, duration: 0.92, gain: 0.108 - i * 0.019, delay: i * 0.095, attack: 0.014 }),
    );
  },
};

/**
 * Plays a sound, optionally placed in the stereo field (-1 left … 1 right)
 * so a tap on the left of the screen is heard a little to the left.
 */
export function playSound(name: SoundName, pan = 0): void {
  if (!volume) return;
  if (stalled()) rebuild();
  const a = audio();
  if (!a) return;
  if (a.ctx.state !== 'running') {
    // Wait for the context to resume instead of scheduling on a frozen clock.
    pending.push({ name, pan, at: performance.now() });
    if (pending.length > 3) pending.shift();
    return;
  }
  if (name === 'purr' || !pan || typeof a.ctx.createStereoPanner !== 'function') return SOUNDS[name](a);
  const panner = a.ctx.createStereoPanner();
  panner.pan.value = Math.max(-1, Math.min(1, pan));
  panner.connect(a.out);
  SOUNDS[name]({ ctx: a.ctx, out: panner as unknown as GainNode });
  setTimeout(() => panner.disconnect(), 1500);
}
