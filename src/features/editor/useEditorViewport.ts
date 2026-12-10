import { useLayoutEffect, useState } from 'react';

interface EditorViewport {
  height: number;
  top: number;
  keyboardOpen: boolean;
}

/** Size the editor to the visible screen, including Safari's keyboard pan.
 * Do not turn the hidden viewport into padding: that leaves an empty strip
 * when iOS changes its layout viewport or safe-area inset during dismissal.
 */
export function useEditorViewport(): EditorViewport {
  const measure = (): EditorViewport => {
    const vv = window.visualViewport;
    return {
      height: vv?.height ?? window.innerHeight,
      top: vv?.offsetTop ?? 0,
      keyboardOpen: window.innerHeight - (vv?.height ?? window.innerHeight) > 100,
    };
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
