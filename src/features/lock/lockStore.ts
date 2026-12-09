import { create } from 'zustand';
import { useSettings } from '@/features/settings/settingsStore';
import { isServerConfigured, joinSyncFromSession, startState } from './authFlow';
import { passwordState } from './password';
import { forgetSession } from './serverAuth';

/**
 * - locked: password required (app content isn't rendered at all)
 * - setup:  create a password (first run, or after "change")
 * - change / remove: confirm the current password first
 * - open:   app visible
 * - checking: asking the server whether a password exists (brief, at launch)
 */
export type LockMode = 'checking' | 'offline' | 'locked' | 'setup' | 'change' | 'remove' | 'open';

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
  /** Why the lock screen is asking: 'migrate' = one last time, to move this device's password to the server. */
  notice: 'migrate' | 'sync' | null;
  go(mode: LockMode, cancellable?: boolean): void;
}

// A tab that was just in use reopens straight away; otherwise ask the server.
const initial = (): LockMode => (passwordState() === 'on' && recentlyActive() ? 'open' : 'checking');

export const useLock = create<LockState>()((set) => ({
  mode: initial(),
  cancellable: false,
  notice: null,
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
    set({ mode, cancellable, notice: mode === 'open' ? null : useLock.getState().notice });
  },
}));

/** Decide the start screen (also re-run by «Reintentar» on the offline screen). */
export function resolveStart(): void {
  void startState().then((state) => {
    const lock = useLock.getState();
    // A password that only exists on this device (set before it moved to the
    // server, and never typed since): ask once more, even if the app was open,
    // so it gets uploaded and every other browser asks for the same one.
    if (isServerConfigured() === false && passwordState() === 'on') {
      if (lock.mode === 'checking' || lock.mode === 'open') {
        lock.go('locked');
        useLock.setState({ notice: 'migrate' });
      }
      return;
    }
    if (lock.mode === 'open' && isServerConfigured()) {
      void joinSyncFromSession().then((ok) => {
        if (!ok && useLock.getState().mode === 'open') {
          useLock.getState().go('locked');
          useLock.setState({ notice: 'sync' });
        }
      });
      return;
    }
    if (lock.mode !== 'checking' && lock.mode !== 'offline') return;
    lock.go(state === 'locked' && recentlyActive() && passwordState() === 'on' ? 'open' : state);
  });
}
resolveStart();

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
