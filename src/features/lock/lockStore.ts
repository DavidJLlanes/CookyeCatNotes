import { create } from 'zustand';
import { useSettings } from '@/features/settings/settingsStore';
import { isServerConfigured, startState } from './authFlow';
import { passwordState } from './password';
import { forgetSession } from './serverAuth';

/**
 * - locked: password required (app content isn't rendered at all)
 * - setup:  create a password (first run, or after "change")
 * - change / remove: confirm the current password first
 * - open:   app visible
 * - checking: asking the server whether a password exists (brief, at launch)
 */
export type LockMode = 'checking' | 'locked' | 'setup' | 'change' | 'remove' | 'open';

/** Password protection is on, on the server or on this device. */
export const lockEnabled = (): boolean => isServerConfigured() === true || passwordState() === 'on';

/**
 * Last moment the app was unlocked and in use. Kept in localStorage (not
 * sessionStorage) because Safari and iOS home-screen apps discard the tab's
 * session whenever they evict the page in the background: with it, coming
 * back within the chosen time never asks for the password again.
 */
const ACTIVE_KEY = 'ccn.activeAt';
const relockMs = (): number => useSettings.getState().lockAfterMin * 60_000;
function markActive(): void {
  try {
    localStorage.setItem(ACTIVE_KEY, String(Date.now()));
  } catch {
    /* storage blocked */
  }
}
function recentlyActive(): boolean {
  try {
    const at = Number(localStorage.getItem(ACTIVE_KEY) ?? 0);
    if (!at) return false; // never unlocked here, or locked by hand
    const min = useSettings.getState().lockAfterMin;
    if (min < 0) return true; // "Nunca": stays unlocked on this device
    return min > 0 && Date.now() - at < relockMs();
  } catch {
    return false;
  }
}

interface LockState {
  mode: LockMode;
  /** True when the screen was opened from settings and can be cancelled. */
  cancellable: boolean;
  go(mode: LockMode, cancellable?: boolean): void;
}

// A tab that was just in use reopens straight away; otherwise ask the server.
const initial = (): LockMode => (passwordState() === 'on' && recentlyActive() ? 'open' : 'checking');

export const useLock = create<LockState>()((set) => ({
  mode: initial(),
  cancellable: false,
  go: (mode, cancellable = false) => {
    if (mode === 'open') markActive();
    else if (mode === 'locked') {
      try {
        localStorage.removeItem(ACTIVE_KEY);
      } catch {
        /* storage blocked */
      }
      forgetSession();
    }
    set({ mode, cancellable });
  },
}));

if (useLock.getState().mode === 'checking') {
  void startState().then((state) => {
    if (useLock.getState().mode !== 'checking') return;
    useLock.getState().go(state === 'locked' && recentlyActive() && passwordState() === 'on' ? 'open' : state);
  });
}

if (typeof document !== 'undefined') {
  const onLeave = (): void => {
    if (useLock.getState().mode === 'open') markActive();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') return onLeave();
    if (useLock.getState().mode === 'open' && lockEnabled() && !recentlyActive()) {
      useLock.getState().go('locked');
    }
  });
  window.addEventListener('pagehide', onLeave);
  // iOS may kill a backgrounded page without any event: keep the mark fresh
  // while the app is open and visible, and on every touch.
  setInterval(() => {
    if (document.visibilityState === 'visible') onLeave();
  }, 15_000);
  window.addEventListener('pointerdown', onLeave, { passive: true });
}
