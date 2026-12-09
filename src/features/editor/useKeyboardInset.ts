import { useEffect, useState } from 'react';

/**
 * Height of the on-screen keyboard. iOS overlays the keyboard on the layout
 * viewport, so docked toolbars must lift by this amount to stay visible.
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    let raf = 0;
    const update = (): void => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
      });
    };
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    update();
    return () => {
      cancelAnimationFrame(raf);
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
  return inset;
}
