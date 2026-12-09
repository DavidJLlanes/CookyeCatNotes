import { animate, useMotionValue, type MotionValue } from 'motion/react';
import { useEffect, type RefObject } from 'react';
import { useSettings, type ViewMode } from '@/features/settings/settingsStore';
import { feedback } from '@/features/sound/feedback';
import { useReducedEffects } from '@/ui/useReducedEffects';
import { spring } from '@/ui/motion';

/** Views from most spacious (one column) to densest. Timeline isn't part of the zoom. */
const ZOOM_ORDER: ViewMode[] = ['list', 'masonry', 'grid'];
const COMMIT = 0.16;

function step(dir: 1 | -1): boolean {
  const s = useSettings.getState();
  const i = ZOOM_ORDER.indexOf(s.view);
  const next = ZOOM_ORDER[i + dir];
  if (i < 0 || !next) return false;
  s.set('view', next);
  feedback('pick');
  return true;
}

/**
 * Pinch the board like Photos: fingers together → denser view, apart → bigger
 * cards. The board follows the fingers (rubber-banded) and settles on a spring
 * while the cards glide into the new layout. Trackpad pinch (ctrl + wheel) too.
 */
export function usePinchViews(ref: RefObject<HTMLElement | null>): {
  scale: MotionValue<number>;
  originX: MotionValue<number>;
  originY: MotionValue<number>;
} {
  const reduced = useReducedEffects();
  const scale = useMotionValue(1);
  const originX = useMotionValue(0.5);
  const originY = useMotionValue(0.5);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let start = 0;
    let raw = 1;
    let pinching = false;
    let anchor: { id: string; top: number } | null = null;
    let anchorTimer = 0;
    const dist = (t: TouchList): number => Math.hypot(t[0]!.clientX - t[1]!.clientX, t[0]!.clientY - t[1]!.clientY);
    const setOrigin = (cx: number, cy: number): void => {
      const card = document.elementFromPoint(cx, cy)?.closest<HTMLElement>('[data-note-id]');
      anchor = card?.dataset.noteId ? { id: card.dataset.noteId, top: card.getBoundingClientRect().top } : null;
      const r = el.getBoundingClientRect();
      originX.set((cx - r.left) / Math.max(1, r.width));
      originY.set((cy - r.top) / Math.max(1, r.height));
    };
    // Soft limits: the board stretches a little, never flies away.
    const band = (raw: number): number => 1 + Math.tanh(raw - 1) * 0.35;

    const settle = (raw: number): void => {
      if (raw < 1 - COMMIT) step(1);
      else if (raw > 1 + COMMIT) step(-1);
      if (reduced) scale.set(1);
      else void animate(scale, 1, spring.bouncy);
      const saved = anchor;
      window.clearTimeout(anchorTimer);
      anchorTimer = window.setTimeout(
        () => {
          if (!saved) return;
          const card = el.querySelector<HTMLElement>('[data-note-id="' + CSS.escape(saved.id) + '"]');
          if (card) window.scrollBy({ top: card.getBoundingClientRect().top - saved.top, behavior: 'instant' });
        },
        reduced ? 50 : 600,
      );
    };

    const onStart = (e: TouchEvent): void => {
      if (e.touches.length !== 2) return;
      pinching = true;
      raw = 1;
      start = dist(e.touches);
      setOrigin(
        (e.touches[0]!.clientX + e.touches[1]!.clientX) / 2,
        (e.touches[0]!.clientY + e.touches[1]!.clientY) / 2,
      );
    };
    const onMove = (e: TouchEvent): void => {
      if (!pinching || e.touches.length !== 2) return;
      e.preventDefault(); // keep the browser from zooming the page
      raw = dist(e.touches) / start;
      if (!reduced) scale.set(band(raw));
    };
    const onEnd = (e: TouchEvent): void => {
      if (!pinching || e.touches.length > 1) return;
      pinching = false;
      settle(raw);
    };
    // iOS Safari fires its own gesture events for page zoom.
    const noGesture = (e: Event): void => e.preventDefault();

    // Trackpad pinch arrives as ctrl + wheel.
    let wheelAcc = 1;
    let wheelTimer = 0;
    const onWheel = (e: WheelEvent): void => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setOrigin(e.clientX, e.clientY);
      wheelAcc *= Math.exp(-e.deltaY / 120);
      if (!reduced) scale.set(band(wheelAcc));
      window.clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(() => {
        settle(wheelAcc);
        wheelAcc = 1;
      }, 140);
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    el.addEventListener('gesturestart', noGesture);
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
      el.removeEventListener('gesturestart', noGesture);
      el.removeEventListener('wheel', onWheel);
      window.clearTimeout(wheelTimer);
      window.clearTimeout(anchorTimer);
    };
  }, [ref, scale, originX, originY, reduced]);

  return { scale, originX, originY };
}
