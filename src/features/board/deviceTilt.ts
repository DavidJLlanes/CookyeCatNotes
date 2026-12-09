import { useSettings } from '@/features/settings/settingsStore';

/**
 * Gyroscope parallax: writes --tilt-x / --tilt-y (-1…1) on <html> from the
 * phone's orientation, relative to how it was being held (the baseline drifts
 * slowly so any comfortable posture becomes "flat"). Cards read the variables
 * in CSS, so this costs one style write per frame and no React renders.
 */
type OrientationCtor = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };

const RANGE_DEG = 18;
let running = false;

export const tiltSupported = typeof window !== 'undefined' && 'DeviceOrientationEvent' in window && matchMedia('(pointer: coarse)').matches;

/** iOS needs a tap to grant motion access; call from a click handler. */
export async function requestTiltPermission(): Promise<boolean> {
  const ctor = window.DeviceOrientationEvent as OrientationCtor | undefined;
  if (!ctor?.requestPermission) return true;
  try {
    return (await ctor.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

export function startDeviceTilt(): () => void {
  if (!tiltSupported || running) return () => {};
  running = true;
  const root = document.documentElement;
  let base: { b: number; g: number } | null = null;
  let target = { x: 0, y: 0 };
  let cur = { x: 0, y: 0 };
  let raf = 0;

  const reduced = (): boolean =>
    !useSettings.getState().tilt || useSettings.getState().reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;

  const onOrient = (e: DeviceOrientationEvent): void => {
    if (e.beta === null || e.gamma === null || reduced()) return;
    if (!base) base = { b: e.beta, g: e.gamma };
    base.b += (e.beta - base.b) * 0.01; // slow re-centring
    base.g += (e.gamma - base.g) * 0.01;
    const clamp = (v: number): number => Math.max(-1, Math.min(1, v / RANGE_DEG));
    target = { x: clamp(e.gamma - base.g), y: clamp(e.beta - base.b) };
    if (!raf) raf = requestAnimationFrame(frame);
  };

  const frame = (): void => {
    raf = 0;
    cur = { x: cur.x + (target.x - cur.x) * 0.18, y: cur.y + (target.y - cur.y) * 0.18 };
    root.dataset.tilt = '';
    root.style.setProperty('--tilt-x', cur.x.toFixed(3));
    root.style.setProperty('--tilt-y', cur.y.toFixed(3));
    if (Math.abs(target.x - cur.x) + Math.abs(target.y - cur.y) > 0.002) raf = requestAnimationFrame(frame);
  };

  const clear = (): void => {
    delete root.dataset.tilt;
    root.style.removeProperty('--tilt-x');
    root.style.removeProperty('--tilt-y');
  };
  const offSettings = useSettings.subscribe((s) => {
    if (!s.tilt) clear();
  });

  window.addEventListener('deviceorientation', onOrient);
  return () => {
    running = false;
    cancelAnimationFrame(raf);
    window.removeEventListener('deviceorientation', onOrient);
    offSettings();
    clear();
  };
}
