import { useEffect, useLayoutEffect, useState } from 'react';
import { useSettings } from '@/features/settings/settingsStore';
import { Switch } from '@/ui/Controls';
import { useReducedEffects } from '@/ui/useReducedEffects';
import './glass.css';

type OrientationAPI = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> };

export function GlassTilt() {
  const on = useSettings((s) => s.glassTilt);
  const reduced = useReducedEffects();
  const [denied, setDenied] = useState(false);
  if (!window.DeviceOrientationEvent || !navigator.maxTouchPoints) return null;
  if (reduced) return <small className="glass-hint">Los reflejos permanecen fijos con las animaciones reducidas.</small>;
  const change = async (enable: boolean) => {
    setDenied(false);
    if (enable) {
      const api = window.DeviceOrientationEvent as OrientationAPI;
      try {
        if (api.requestPermission && await api.requestPermission() !== 'granted') {
          setDenied(true);
          return;
        }
      } catch {
        setDenied(true);
        return;
      }
    }
    useSettings.getState().set('glassTilt', enable);
  };
  return <>
    <div className="glass-tilt">
      <span>Reflejos al inclinar</span>
      <Switch label="Reflejos al inclinar" checked={on} onChange={(enable) => void change(enable)} />
    </div>
    {denied && <small className="glass-hint" role="status">Sin acceso al movimiento, los reflejos responden al tacto.</small>}
  </>;
}

// Red moves the horizontal sample, green the vertical. Neutral grey leaves
// the centre unchanged. Only the thin outer rim bends the backdrop.
const map = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="100">
<defs>
<linearGradient id="x"><stop stop-color="#ff8000"/><stop offset=".04" stop-color="#808000"/><stop offset=".96" stop-color="#808000"/><stop offset="1" stop-color="#008000"/></linearGradient>
<linearGradient id="y" x2="0" y2="1"><stop stop-color="#80ff00"/><stop offset=".1" stop-color="#808000"/><stop offset=".9" stop-color="#808000"/><stop offset="1" stop-color="#800000"/></linearGradient>
</defs><rect width="100%" height="100%" fill="url(#x)"/><rect width="100%" height="100%" fill="url(#y)" opacity=".5"/></svg>`);

export function GlassEffects() {
  const enabled = useSettings((s) => s.liquidGlass);
  const tilt = useSettings((s) => s.glassTilt);
  const reduced = useReducedEffects();
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute('data-liquid', enabled);
    return () => root.removeAttribute('data-liquid');
  }, [enabled]);

  useEffect(() => {
    if (!enabled || reduced) return;
    const root = document.documentElement;
    let last = -100;
    let beta0: number | undefined;
    let gamma0: number | undefined;
    const light = (x: number, y: number, force = false) => {
      const time = performance.now();
      if (document.hidden || (!force && time - last < 45)) return;
      last = time;
      const clamp = (n: number) => Math.round(Math.max(8, Math.min(92, n)));
      root.style.setProperty('--glint-x', clamp(x) + '%');
      root.style.setProperty('--glint-y', clamp(y) + '%');
    };
    const orient = ({ beta, gamma }: DeviceOrientationEvent) => {
      if (beta == null || gamma == null || document.hidden) return;
      beta0 ??= beta;
      gamma0 ??= gamma;
      light(42 + (gamma - gamma0) * 1.6, 25 + (beta - beta0) * 1.3);
    };
    const point = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' || e.type === 'pointerdown') {
        light(100 * e.clientX / window.innerWidth, 100 * e.clientY / window.innerHeight, e.type === 'pointerdown');
      }
    };
    const reset = () => {
      beta0 = gamma0 = undefined;
      root.style.removeProperty('--glint-x');
      root.style.removeProperty('--glint-y');
    };
    if (tilt) window.addEventListener('deviceorientation', orient);
    window.addEventListener('pointermove', point, { passive: true });
    window.addEventListener('pointerdown', point, true);
    document.addEventListener('visibilitychange', reset);
    return () => {
      window.removeEventListener('deviceorientation', orient);
      window.removeEventListener('pointermove', point);
      window.removeEventListener('pointerdown', point, true);
      document.removeEventListener('visibilitychange', reset);
      reset();
    };
  }, [enabled, reduced, tilt]);

  if (!enabled) return null;
  return <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute', pointerEvents: 'none' }}>
    <defs>
      <filter id="cookye-glass-rim" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feImage href={map} preserveAspectRatio="none" x="0" y="0" width="100%" height="100%" result="rim" />
        <feDisplacementMap in="SourceGraphic" in2="rim" xChannelSelector="R" yChannelSelector="G" scale="20" />
      </filter>
    </defs>
  </svg>;
}
