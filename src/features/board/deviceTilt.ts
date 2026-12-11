import { useSettings } from '@/features/settings/settingsStore';

/**
 * Gyroscope parallax. Visible note cards read --tilt-x / --tilt-y (-1…1)
 * from their own style, and the create-button glint reads --shine-x.
 *
 * Writing those variables on <html> or on the whole board restyles every
 * note on every sample (the wall dropped frames once a few dozen cards were
 * mounted). Instead:
 * - only cards intersecting the viewport are updated;
 * - the shine variable lives on the button, not the document;
 * - nothing is written while the page scrolls or a card is being dragged;
 * - samples smaller than the eye can see are skipped;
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
  const live = new Set<HTMLElement>();
  let io: IntersectionObserver | null = null;
  let mo: MutationObserver | null = null;

  const reduced = (): boolean =>
    useSettings.getState().reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;

  const releaseCard = (card: HTMLElement): void => {
    live.delete(card);
    card.removeAttribute('data-tilt-live');
    card.style.removeProperty('--tilt-x');
    card.style.removeProperty('--tilt-y');
  };

  const watchCards = (): void => {
    io?.disconnect();
    mo?.disconnect();
    for (const card of [...live]) releaseCard(card);
    io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const card = entry.target as HTMLElement;
          if (!entry.isIntersecting || !card.isConnected) releaseCard(card);
          else live.add(card);
        }
      },
      { root: null, rootMargin: '80px' },
    );
    const scopes = new Set<Element>();
    const bind = (scope: Element): void => {
      if (scopes.has(scope)) return;
      scopes.add(scope);
      for (const card of scope.querySelectorAll<HTMLElement>('[data-note-card]')) io?.observe(card);
    };
    const scanScopes = (node: ParentNode): void => {
      if (node instanceof Element && node.matches('[data-tilt-scope]')) bind(node);
      for (const scope of node.querySelectorAll<HTMLElement>('[data-tilt-scope]')) bind(scope);
    };
    const observeAdded = (node: Element): void => {
      if (node.matches('[data-note-card]')) io?.observe(node);
      else for (const card of node.querySelectorAll<HTMLElement>('[data-note-card]')) io?.observe(card);
    };
    mo = new MutationObserver((records) => {
      for (const record of records) {
        const node = record.target;
        if (!(node instanceof Element)) continue;
        const scope = node.closest('[data-tilt-scope]');
        if (scope) {
          if (!scopes.has(scope)) bind(scope);
          for (const added of record.addedNodes) {
            if (added instanceof Element) observeAdded(added);
          }
          continue;
        }
        for (const added of record.addedNodes) {
          if (!(added instanceof Element)) continue;
          if (added.matches('[data-tilt-scope]') || added.querySelector('[data-tilt-scope]')) scanScopes(added);
        }
      }
    });
    scanScopes(document.body);
    mo.observe(document.body, { childList: true, subtree: true });
  };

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
    if (performance.now() - scrolledAt < SCROLL_QUIET_MS || root.dataset.boardDrag !== undefined) return;
    cur = { x: cur.x + (target.x - cur.x) * 0.18, y: cur.y + (target.y - cur.y) * 0.18 };
    const moved = Math.abs(cur.x - written.x) + Math.abs(cur.y - written.y) > 0.012;
    const poseX = moved ? cur.x : written.x === 9 ? cur.x : written.x;
    const poseY = moved ? cur.y : written.y === 9 ? cur.y : written.y;
    const sx = poseX.toFixed(3);
    const sy = poseY.toFixed(3);
    const tilted = Math.abs(poseX) + Math.abs(poseY) > 0.02;
    if (moved) {
      written = { x: Number(sx), y: Number(sy) };
      if (tilted) {
        if (root.dataset.tilt === undefined) root.dataset.tilt = '';
        document.querySelector<HTMLElement>('[data-shine]')?.style.setProperty('--shine-x', sx);
      } else if (root.dataset.tilt !== undefined) {
        delete root.dataset.tilt;
        document.querySelector<HTMLElement>('[data-shine]')?.style.removeProperty('--shine-x');
      }
    }
    for (const card of live) {
      if (!card.isConnected) {
        releaseCard(card);
        continue;
      }
      if (!tilted) {
        if (card.hasAttribute('data-tilt-live')) releaseCard(card);
        continue;
      }
      if (!moved && card.hasAttribute('data-tilt-live') && card.style.getPropertyValue('--tilt-x') === sx) continue;
      card.setAttribute('data-tilt-live', '');
      card.style.setProperty('--tilt-x', sx);
      card.style.setProperty('--tilt-y', sy);
    }
    if (Math.abs(target.x - cur.x) + Math.abs(target.y - cur.y) > 0.004) raf = requestAnimationFrame(frame);
  };

  const onScroll = (): void => {
    scrolledAt = performance.now();
  };

  const clear = (): void => {
    delete root.dataset.tilt;
    root.style.removeProperty('--shine-x');
    document.querySelector<HTMLElement>('[data-shine]')?.style.removeProperty('--shine-x');
    for (const card of [...live]) releaseCard(card);
    for (const card of document.querySelectorAll<HTMLElement>('[data-tilt-live]')) releaseCard(card);
    io?.disconnect();
    mo?.disconnect();
    io = null;
    mo = null;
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
      watchCards();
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
