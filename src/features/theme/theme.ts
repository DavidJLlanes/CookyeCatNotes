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
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
  const meta = document.createElement('meta');
  meta.name = 'theme-color';
  meta.content = color;
  document.head.appendChild(meta);
  // During the circular reveal iOS still sees the OLD page (a snapshot), so a
  // nudge right now reads the previous theme's colour. Look again once it ends.
  nudgeStatusBar();
  window.clearTimeout(lateNudge);
  lateNudge = window.setTimeout(nudgeStatusBar, 800);
}

let lateNudge = 0;

/**
 * iOS 26+ ignores theme-color and copies the status bar colour from the strip
 * at the top of the page (.statusCap), but it does not always notice when only
 * that strip's colour changes. Moving the strip by a pixel for a couple of
 * frames, and scrolling a pixel and back, makes it look again.
 */
let nudging = 0;
function nudgeStatusBar(): void {
  if (typeof window === 'undefined') return;
  const root = document.documentElement;
  cancelAnimationFrame(nudging);
  nudging = requestAnimationFrame(() => {
    root.dataset.statusNudge = '';
    const y = window.scrollY;
    const room = document.scrollingElement ? document.scrollingElement.scrollHeight - window.innerHeight : 0;
    const step = y < room ? 1 : y > 0 ? -1 : 0;
    if (step) window.scrollTo(0, y + step);
    nudging = requestAnimationFrame(() => {
      nudging = requestAnimationFrame(() => {
        delete root.dataset.statusNudge;
        if (step && Math.abs(window.scrollY - (y + step)) < 1) window.scrollTo(0, y);
      });
    });
  });
}

// Coming back to the app (home-screen app reopened, tab shown again): read again.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') nudgeStatusBar();
  });
  window.addEventListener('pageshow', () => nudgeStatusBar());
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
    return;
  }
  const x = origin?.x ?? window.innerWidth / 2;
  const y = origin?.y ?? 0;
  const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const transition = doc.startViewTransition(apply) as { ready: Promise<void>; finished?: Promise<void> };
  // The status bar must be read from the real page, not the transition's snapshot.
  void transition.finished?.then(() => requestAnimationFrame(nudgeStatusBar));
  void transition.ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
      { duration: 560, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' },
    );
  });
}
