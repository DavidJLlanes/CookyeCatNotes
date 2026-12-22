import { useEffect } from 'react';
import { useReducedEffects } from '@/ui/useReducedEffects';
import { useSettings } from '@/features/settings/settingsStore';

type Orientation = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> };
export function supportsTilt() {
  return typeof DeviceOrientationEvent !== 'undefined' && window.isSecureContext;
}
export async function allowTilt() {
  if (!supportsTilt()) return false;
  const sensor = DeviceOrientationEvent as Orientation;
  try { return !sensor.requestPermission || await sensor.requestPermission() === 'granted'; }
  catch { return false; }
}

let users = 0;
let release: (() => void) | undefined;

function listen() {
  let target = 0, current = 0, frame = 0;
  let previous = -1;
  const root = document.documentElement;
  const paint = () => {
    frame = 0;
    current += (target - current) * .23;
    const value = Math.round(current * 50 + 50);
    if (previous !== value) {
      root.style.setProperty('--tilt-position', value + '%');
      previous = value;
    }
    if (Math.abs(current - target) > .005) frame = requestAnimationFrame(paint);
  };
  const update = (e: DeviceOrientationEvent) => {
    if (document.hidden || e.gamma == null || e.beta == null) return;
    const angle = (screen.orientation?.angle ?? 0) * Math.PI / 180;
    const lean = e.gamma * Math.cos(angle) + e.beta * Math.sin(angle);
    target = Math.min(1,Math.max(-1,lean / 32));
    if (!frame) frame = requestAnimationFrame(paint);
  };
  window.addEventListener('deviceorientation', update, {passive:true});
  return () => {
    window.removeEventListener('deviceorientation', update);
    cancelAnimationFrame(frame);
    root.style.removeProperty('--tilt-position');
  };
}

export function useTilt() {
  const active = useSettings(s => s.binding.tilt);
  const reduced = useReducedEffects();
  useEffect(() => {
    if (!active || reduced || !supportsTilt()) return;
    if (++users === 1) release = listen();
    return () => { if (--users === 0) release?.(); };
  },[active,reduced]);
}
