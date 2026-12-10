import { useSettings } from '@/features/settings/settingsStore';

/**
 * Gyroscope parallax. The board's cards read --tilt-x / --tilt-y (-1…1) in
 * CSS, relative to how the phone was being held (the baseline drifts slowly
 * so any comfortable posture becomes "flat").
 *
 * Performance (it lagged on iPhone in 1.5.x when written on <html>):
 * - the variables are written on the board element only ([data-tilt-scope]),
 *   so a style recalc touches the cards and nothing else;
 * - nothing is written while the page scrolls (scrolling has priority);
 * - writes are skipped when the change is too small to see;
 * - the sensor is only listened to while the setting is on.
 */
type OrientationCtor = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };
export type TiltPermission = 'unsupported' | 'prompt' | 'granted' | 'denied';

const RANGE_DEG = 18;
const SCROLL_QUIET_MS = 160;
let running = false;
let permission: TiltPermission = 'prompt';
let lastEventAt = 0;

export const tiltSupported =
  typeof window !== 'undefined' && 'DeviceOrientationEvent' in window && matchMedia('(pointer: coarse)').matches;

const needsPermission = (): boolean =>
  typeof (window.DeviceOrientationEvent as OrientationCtor | undefined)?.requestPermission === 'function';

if (typeof window !== 'undefined' && (!tiltSupported || !needsPermission())) permission = tiltSupported ? 'granted' : 'unsupported';

export function tiltPermission(): TiltPermission {
  return permission;
}

/** Last time the sensor sent a reading (0 = never in this session). */
export function lastTiltEventAt(): number {
  return lastEventAt;
}

/** iOS needs a tap to grant motion access; call from a click handler. */
export async function requestTiltPermission(): Promise<boolean> {
  const ctor = window.DeviceOrientationEvent as OrientationCtor | undefined;
  if (!ctor?.requestPermission) return tiltSupported;
  try {
    permission = (await ctor.requestPermission()) === 'granted' ? 'granted' : 'denied';
  } catch {
    // Thrown when not called from a gesture: still undecided.
  }
  return permission === 'granted';
}

export function startDeviceTilt(): () => void {
  if (!tiltSupported || running) return () => {};
  running = true;
  const root = document.documentElement;
  let base: { b: number; g: number } | null = null;
  let target = { x: 0, y: 0 };
  let cur = { x: 0, y: 0 };
  let written = { x: 9, y: 9 };
  let raf = 0;
  let scrolledAt = 0;
  let listening = false;

  const reduced = (): boolean =>
    useSettings.getState().reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;

  const onOrient = (e: DeviceOrientationEvent): void => {
    if (e.beta === null || e.gamma === null) return;
    lastEventAt = performance.now();
    if (permission !== 'granted') permission = 'granted';
    if (reduced()) return;
    if (!base) base = { b: e.beta, g: e.gamma };
    base.b += (e.beta - base.b) * 0.01; // slow re-centring
    base.g += (e.gamma - base.g) * 0.01;
    const clamp = (v: number): number => Math.max(-1, Math.min(1, v / RANGE_DEG));
    target = { x: clamp(e.gamma - base.g), y: clamp(e.beta - base.b) };
    if (!raf) raf = requestAnimationFrame(frame);
  };

  const frame = (): void => {
    raf = 0;
    if (performance.now() - scrolledAt < SCROLL_QUIET_MS) {
      raf = requestAnimationFrame(frame);
      return;
    }
    cur = { x: cur.x + (target.x - cur.x) * 0.18, y: cur.y + (target.y - cur.y) * 0.18 };
    if (Math.abs(cur.x - written.x) + Math.abs(cur.y - written.y) > 0.004) {
      written = cur;
      if (root.dataset.tilt === undefined) root.dataset.tilt = '';
      root.style.setProperty('--shine-x', cur.x.toFixed(3));
      for (const el of document.querySelectorAll<HTMLElement>('[data-tilt-scope]')) {
        el.style.setProperty('--tilt-x', cur.x.toFixed(3));
        el.style.setProperty('--tilt-y', cur.y.toFixed(3));
      }
    }
    if (Math.abs(target.x - cur.x) + Math.abs(target.y - cur.y) > 0.002) raf = requestAnimationFrame(frame);
  };

  const onScroll = (): void => {
    scrolledAt = performance.now();
  };

  const clear = (): void => {
    delete root.dataset.tilt;
    root.style.removeProperty('--shine-x');
    for (const el of document.querySelectorAll<HTMLElement>('[data-tilt-scope]')) {
      el.style.removeProperty('--tilt-x');
      el.style.removeProperty('--tilt-y');
    }
    written = { x: 9, y: 9 };
    base = null;
  };

  // iPhone forgets the motion permission between visits: ask again on the
  // first tap (answered instantly, without a prompt, if already allowed).
  const onGesture = (): void => {
    void requestTiltPermission().then((ok) => {
      if (permission === 'denied') useSettings.getState().set('tilt', false);
      if (ok || permission === 'denied') stopAsking();
    });
  };
  const askOnGesture = (): void => {
    window.addEventListener('click', onGesture, { capture: true });
    window.addEventListener('touchend', onGesture, { capture: true, passive: true });
  };
  const stopAsking = (): void => {
    window.removeEventListener('click', onGesture, { capture: true });
    window.removeEventListener('touchend', onGesture, { capture: true });
  };

  const listen = (on: boolean): void => {
    if (on === listening) return;
    listening = on;
    if (on) {
      window.addEventListener('deviceorientation', onOrient);
      window.addEventListener('scroll', onScroll, { capture: true, passive: true });
      if (needsPermission() && permission !== 'granted') askOnGesture();
    } else {
      window.removeEventListener('deviceorientation', onOrient);
      window.removeEventListener('scroll', onScroll, { capture: true });
      stopAsking();
      cancelAnimationFrame(raf);
      raf = 0;
      clear();
    }
  };

  listen(useSettings.getState().tilt);
  const offSettings = useSettings.subscribe((s) => listen(s.tilt));

  return () => {
    running = false;
    listen(false);
    offSettings();
  };
}
