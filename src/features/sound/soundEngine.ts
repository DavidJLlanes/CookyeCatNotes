/**
 * Tiny synthesised sound kit (Web Audio). No audio files: every sound is
 * generated on the fly, so it is instant, offline and weighs nothing.
 */

export type SoundName = 'tap' | 'soft' | 'pop' | 'toggle' | 'whoosh' | 'drop' | 'chime' | 'pick' | 'trash' | 'page' | 'ink';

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
    master.gain.value = 0.7;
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
  // A sheet of paper turning: a dry rustle that falls in pitch, and the faint touch of it landing.
  page: (a) => {
    noise(a, 0.16, 0.11, 5200, 1800);
    tone(a, { type: 'sine', from: NOTE.A3, to: NOTE.D3, duration: 0.07, gain: 0.05, delay: 0.1 });
  },
  // A pen's quick stroke across the line, then a tiny lift.
  ink: (a) => {
    noise(a, 0.12, 0.08, 2600, 5200);
    tone(a, { type: 'sine', from: NOTE.B5, to: NOTE.E6, duration: 0.06, gain: 0.06, delay: 0.08 });
  },
  trash: (a) => {
    noise(a, 0.18, 0.16, 2400, 400);
    tone(a, { type: 'sine', from: NOTE.A3, to: NOTE.D3, duration: 0.18, gain: 0.16, delay: 0.05 });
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
  if (!a) return;
  if (!pan || typeof a.ctx.createStereoPanner !== 'function') return SOUNDS[name](a);
  const panner = a.ctx.createStereoPanner();
  panner.pan.value = Math.max(-1, Math.min(1, pan));
  panner.connect(a.out);
  SOUNDS[name]({ ctx: a.ctx, out: panner as unknown as GainNode });
  setTimeout(() => panner.disconnect(), 1500);
}
