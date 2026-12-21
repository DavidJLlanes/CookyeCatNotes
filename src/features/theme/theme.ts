import { useEffect } from 'react';
import { flushSync } from 'react-dom';
import { useSettings, type ThemePreference } from '@/features/settings/settingsStore';
import { useMediaQuery } from '@/ui/useMediaQuery';

export type ResolvedTheme = 'light' | 'dark';

const THEME_COLOR: Record<ResolvedTheme, string> = { light: '#F6F2EC', dark: '#14110f' };

export function useResolvedTheme(): ResolvedTheme {
  const pref = useSettings((s) => s.theme);
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)');
  return pref === 'system' ? (systemDark ? 'dark' : 'light') : pref;
}

/** Note colour the browser/status bar takes while that note is open (null = the page's paper). */
let noteTint: string | null = null;

function currentTheme(): ResolvedTheme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

/**
 * Paints the browser/status bar. Always derived from the current theme (and the
 * open note's colour, read from the current theme's tokens), never from a value
 * remembered earlier: a stale light colour used to stay on top of the dark app.
 */
function syncThemeColor(theme: ResolvedTheme = currentTheme()): void {
  const tint = noteTint
    ? getComputedStyle(document.documentElement).getPropertyValue(`--note-${noteTint}`).trim()
    : '';
  const color = tint || THEME_COLOR[theme];
  // One element, changed in place (WebKit follows the content of the meta it already knows).
  const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
  metas.forEach((m, i) => i > 0 && m.remove());
  let meta = metas[0];
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  meta.setAttribute('content', color);
}

/**
 * iOS 26+ colours the status bar from the page itself: the solid strip at the
 * top (.statusCap) or, under a full-screen layer such as a sheet, the page's
 * background colour. iOS recomputes that background only when the root's style
 * changes, and during the theme's circular reveal it still sees the OLD page,
 * so the bar stayed one theme behind (black over light, cream over dark).
 * Once the reveal has ended the root's background is changed for two frames
 * (an invisible step of one unit) so iOS takes the new colour.
 */
function refreshPageBackground(): void {
  const root = document.documentElement;
  const bg = getComputedStyle(root).backgroundColor;
  const m = bg.match(/\d+(\.\d+)?/g);
  if (!m || m.length < 3) return;
  const [r = 0, g = 0, b = 0] = m.map(Number);
  root.style.backgroundColor = `rgb(${r}, ${g}, ${b > 0 ? b - 1 : b + 1})`;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      root.style.removeProperty('background-color');
    }),
  );
}

/** The open note asks for its colour on the browser/status bar; null gives it back. */
export function setNoteTint(color: string | null): void {
  noteTint = color || null;
  syncThemeColor();
}

/** Applies the resolved theme to <html> and the browser chrome colour. */
export function useApplyTheme(): void {
  const theme = useResolvedTheme();
  const accent = useSettings((s) => s.accent);
  const reduced = useSettings((s) => s.reducedMotion);
  useEffect(() => {
    document.documentElement.dataset.accent = accent;
  }, [accent]);
  // The app's own "reduced animations" choice also stills the CSS animations (see global.css).
  useEffect(() => {
    document.documentElement.dataset.motion = reduced ? 'reduced' : 'full';
  }, [reduced]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    syncThemeColor(theme);
    // Also when the theme changes without the toggle (system appearance, Ajustes).
    requestAnimationFrame(refreshPageBackground);
  }, [theme]);
}

/**
 * Switches theme with a circular reveal that grows from (x, y), using the
 * View Transitions API where available and an instant swap elsewhere.
 */
export function switchTheme(next: ThemePreference, origin?: { x: number; y: number }): void {
  const apply = (): void => {
    flushSync(() => useSettings.getState().set('theme', next));
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const resolved = next === 'system' ? (systemDark ? 'dark' : 'light') : next;
    document.documentElement.dataset.theme = resolved;
    syncThemeColor(resolved);
  };
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches || useSettings.getState().reducedMotion;
  if (!doc.startViewTransition || reduce) {
    apply();
    requestAnimationFrame(refreshPageBackground);
    return;
  }
  const x = origin?.x ?? window.innerWidth / 2;
  const y = origin?.y ?? 0;
  const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  // iOS reads the status bar colour from what the reveal shows first: the OLD
  // page. Paint the top strip in the new theme before that picture is taken,
  // so the bar changes the moment the toggle is tapped, not when the reveal ends.
  const root = document.documentElement;
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.capTheme = next === 'system' ? (systemDark ? 'dark' : 'light') : next;
  const transition = doc.startViewTransition(apply) as { ready: Promise<void>; finished?: Promise<void> };
  const settle = (): void => {
    delete root.dataset.capTheme;
    // The page background (what iOS uses under full-screen layers) catches up too.
    requestAnimationFrame(refreshPageBackground);
  };
  if (transition.finished) void transition.finished.then(settle, settle);
  else window.setTimeout(settle, 700);
  void transition.ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
      { duration: 560, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' },
    );
  });
}
