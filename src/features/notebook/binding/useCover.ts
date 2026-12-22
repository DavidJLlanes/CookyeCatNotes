import { useState, useCallback, useEffect } from 'react';
import { useReducedEffects } from '@/ui/useReducedEffects';
import { feedback } from '@/features/sound/feedback';

const OPENED_KEY = 'ccn.notebook.opened';

/** Whether this session plays the first opening: decided once, then never again once that binder goes. */
let firstOpening: 'unknown' | 'opening' | 'done' = 'unknown';

/** The very first time the planner is shown on a device, its cover opens; never again after that. */
function useFirstOpening(): [boolean, () => void] {
  const [opening, setOpening] = useState(() => {
    if (firstOpening === 'unknown') {
      firstOpening = 'done';
      try {
        const reduced =
          window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduced';
        if (!reduced && !localStorage.getItem(OPENED_KEY)) {
          // Marked now, not when the cover finishes: turning to the other divider (or
          // leaving) mid-way used to close the binder and play the whole opening again.
          localStorage.setItem(OPENED_KEY, '1');
          firstOpening = 'opening';
        }
      } catch {
        /* storage unavailable: no opening */
      }
    }
    return firstOpening === 'opening';
  });
  useEffect(
    () => () => {
      firstOpening = 'done';
    },
    [],
  );
  const done = useCallback(() => {
    firstOpening = 'done';
    setOpening(false);
  }, []);
  return [opening, done];
}


export function useCover(startClosed: boolean, still: boolean) {
  const [intro, endIntro] = useFirstOpening();
  const reduced = useReducedEffects();
  const [state, setState] = useState<'open' | 'closed' | 'opening' | 'closing'>(() =>
    startClosed ? 'closed' : intro && !still && !reduced ? 'opening' : 'open',
  );
  const closed = state === 'closed' || state === 'closing';
  const moving = state === 'opening' || state === 'closing';
  const settle = useCallback(() => {
    endIntro();
    setState(closed ? 'closed' : 'open');
  }, [closed, endIntro]);

  // A backgrounded tab or reduced-motion switch may cancel animationend.
  useEffect(() => {
    if (!moving) return;
    if (reduced) { settle(); return; }
    const timer = window.setTimeout(settle, 1100);
    return () => window.clearTimeout(timer);
  }, [moving, reduced, settle]);

  const toggle = () => {
    if (moving) return;
    feedback(closed ? 'pick' : 'drop');
    setState(reduced ? (closed ? 'open' : 'closed') : (closed ? 'opening' : 'closing'));
  };
  return { state, closed, moving, toggle, settle };
}
