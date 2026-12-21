// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type State = 'suspended' | 'running' | 'closed' | 'interrupted';

class FakeParam {
  value = 0;
  setValueAtTime() { return this; }
  exponentialRampToValueAtTime() { return this; }
  linearRampToValueAtTime() { return this; }
  setTargetAtTime() { return this; }
}
class FakeNode {
  gain = new FakeParam();
  frequency = new FakeParam();
  pan = new FakeParam();
  Q = new FakeParam();
  type = '';
  buffer: unknown = null;
  connect<T>(n: T) { return n; }
  disconnect() {}
  start() { FakeContext.started++; }
  stop() {}
}

class FakeContext {
  static all: FakeContext[] = [];
  static started = 0;
  static allowResume = true;
  state: State = 'suspended';
  currentTime = 0;
  sampleRate = 44100;
  destination = new FakeNode();
  onstatechange: (() => void) | null = null;
  constructor() { FakeContext.all.push(this); }
  set(state: State) { this.state = state; this.onstatechange?.(); }
  resume() { if (FakeContext.allowResume && this.state !== 'closed') this.set('running'); return Promise.resolve(); }
  close() { this.set('closed'); return Promise.resolve(); }
  createGain() { return new FakeNode(); }
  createDynamicsCompressor() { return new FakeNode(); }
  createOscillator() { return new FakeNode(); }
  createBiquadFilter() { return new FakeNode(); }
  createBufferSource() { return new FakeNode(); }
  createStereoPanner() { return new FakeNode(); }
  createBuffer(_c: number, len: number) { return { getChannelData: () => new Float32Array(len) }; }
}

let now = 0;
async function engine() {
  vi.resetModules();
  return import('./soundEngine');
}

beforeEach(() => {
  FakeContext.all = [];
  FakeContext.started = 0;
  FakeContext.allowResume = true;
  now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  (window as unknown as { AudioContext: unknown }).AudioContext = FakeContext;
});
afterEach(() => vi.restoreAllMocks());

describe('soundEngine', () => {
  it('plays a sound that was asked for while the context was waking up', async () => {
    FakeContext.allowResume = false;
    const { playSound } = await engine();
    playSound('tap');
    expect(FakeContext.started).toBe(0);
    FakeContext.all[0]!.set('running');
    expect(FakeContext.started).toBeGreaterThan(0);
  });

  it('drops stale sounds instead of bursting them out late', async () => {
    FakeContext.allowResume = false;
    const { playSound } = await engine();
    playSound('tap');
    now += 2000;
    FakeContext.all[0]!.set('running');
    expect(FakeContext.started).toBe(0);
  });

  it('re-arms the unlock when the context is interrupted while on screen', async () => {
    const { armAudioUnlock, playSound } = await engine();
    const off = armAudioUnlock();
    window.dispatchEvent(new Event('click'));
    const c = FakeContext.all[0]!;
    expect(c.state).toBe('running');
    FakeContext.allowResume = false;
    c.set('interrupted');
    playSound('tap');
    const before = FakeContext.started;
    FakeContext.allowResume = true;
    window.dispatchEvent(new Event('touchend'));
    expect(c.state).toBe('running');
    expect(FakeContext.started).toBeGreaterThan(before + 1);
    off();
  });

  it('replaces a context whose clock stopped moving', async () => {
    const { unlockAudio, playSound } = await engine();
    unlockAudio();
    expect(FakeContext.all).toHaveLength(1);
    now += 5000; // clock never advanced
    playSound('tap');
    expect(FakeContext.all).toHaveLength(2);
    expect(FakeContext.all[0]!.state).toBe('closed');
  });

  it('replaces a context that an earlier tap could not wake', async () => {
    FakeContext.allowResume = false;
    const { unlockAudio } = await engine();
    unlockAudio();
    now += 1000;
    FakeContext.allowResume = true;
    unlockAudio();
    expect(FakeContext.all).toHaveLength(2);
    expect(FakeContext.all[1]!.state).toBe('running');
  });

  it('rebuilds after recording ends so iPhone gets its output back', async () => {
    const { unlockAudio, setRecordingSession } = await engine();
    unlockAudio();
    setRecordingSession(false); // no recording yet: nothing to rebuild
    expect(FakeContext.all[0]!.state).toBe('running');
    setRecordingSession(true);
    setRecordingSession(false);
    expect(FakeContext.all[0]!.state).toBe('closed');
  });
});
