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
    // On iOS the safe-area inset can become zero while the keyboard is open.
    // Measure it before that happens and keep it for the whole editor session.
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;padding-bottom:env(safe-area-inset-bottom,0px)';
    document.body.append(probe);
    const homeInset = parseFloat(getComputedStyle(probe).paddingBottom) || 0;
    probe.remove();
    let raf = 0;
    const update = (): void => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const hidden = window.innerHeight - vv.height - vv.offsetTop;
        setInset(Math.max(0, Math.round(hidden > 100 ? hidden - homeInset : hidden)));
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
