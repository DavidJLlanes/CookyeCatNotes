import { useLayoutEffect, useState } from 'react';

interface EditorViewport {
  height: number;
  top: number;
  keyboardOpen: boolean;
}

interface ViewportBaseline {
  landscape: boolean;
  max: number;
}

const baselines = new WeakMap<object, ViewportBaseline>();

function recordBaseline(vv: VisualViewport | null | undefined, height: number): number {
  const key = vv ?? window;
  const width = vv?.width ?? window.innerWidth;
  const landscape = width > 0 && height > 0 && width > height;
  const prev = baselines.get(key);
  const top = vv?.offsetTop ?? 0;
  const candidate = Math.max(height + top, window.innerHeight);
  if (!prev || prev.landscape !== landscape) {
    baselines.set(key, { landscape, max: candidate });
    return candidate;
  }
  if (candidate > prev.max) prev.max = candidate;
  return prev.max;
}

// Track the resting viewport height before any editor opens so browsers that
// resize window.innerHeight with the keyboard (`interactive-widget=resizes-content`)
// still detect `keyboardOpen` reliably and drop the home-indicator inset.
if (typeof window !== 'undefined') {
  const track = (): void => {
    const vv = window.visualViewport;
    recordBaseline(vv, vv?.height ?? window.innerHeight);
  };
  track();
  window.visualViewport?.addEventListener('resize', track);
  window.addEventListener('resize', track);
}

/** Size the editor to the visible screen, including Safari's keyboard pan.
 * Do not turn the hidden viewport into padding: that leaves an empty strip
 * when iOS changes its layout viewport or safe-area inset during dismissal.
 */
export function useEditorViewport(): EditorViewport {
  const measure = (): EditorViewport => {
    const vv = window.visualViewport;
    const height = vv?.height ?? window.innerHeight;
    const top = vv?.offsetTop ?? 0;
    const resting = recordBaseline(vv, height);
    const width = vv?.width ?? window.innerWidth;
    const landscape = width > 0 && height > 0 && width > height;
    const screenSide =
      typeof window.screen !== 'undefined' && window.screen.height > 0
        ? landscape
          ? Math.min(window.screen.width || window.screen.height, window.screen.height)
          : Math.max(window.screen.width || 0, window.screen.height)
        : 0;
    const keyboardOpen =
      resting - height > 100 ||
      window.innerHeight - height > 100 ||
      (screenSide > 0 && height < screenSide * 0.72);
    return { height, top, keyboardOpen };
  };
  const [viewport, setViewport] = useState(measure);
  useLayoutEffect(() => {
    const vv = window.visualViewport;
    const update = (): void => setViewport(measure());
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    update();
    return () => {
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);
  return viewport;
}
