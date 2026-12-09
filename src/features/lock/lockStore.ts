import { create } from 'zustand';
import { useSettings } from '@/features/settings/settingsStore';
import { passwordState } from './password';

/**
 * - locked: password required (app content isn't rendered at all)
 * - setup:  create a password (first run, or after "change")
 * - change / remove: confirm the current password first
 * - open:   app visible
 */
export type LockMode = 'locked' | 'setup' | 'change' | 'remove' | 'open';

/**
 * Last moment the app was unlocked and in use, per tab (sessionStorage), so a
 * reload or a quick trip to another app doesn't ask for the password again.
 */
const ACTIVE_KEY = 'ccn.activeAt';
const relockMs = (): number => useSettings.getState().lockAfterMin * 60_000;
function markActive(): void {
  try {
    sessionStorage.setItem(ACTIVE_KEY, String(Date.now()));
  } catch {
    /* storage blocked */
  }
}
function recentlyActive(): boolean {
  try {
    const at = Number(sessionStorage.getItem(ACTIVE_KEY) ?? 0);
    return relockMs() > 0 && Date.now() - at < relockMs();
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

const initial = (): LockMode => {
  const s = passwordState();
  if (s === 'on') return recentlyActive() ? 'open' : 'locked';
  return s === 'unset' ? 'setup' : 'open';
};

export const useLock = create<LockState>()((set) => ({
  mode: initial(),
  cancellable: false,
  go: (mode, cancellable = false) => {
    if (mode === 'open') markActive();
    else if (mode === 'locked') sessionStorage.removeItem(ACTIVE_KEY);
    set({ mode, cancellable });
  },
}));

if (typeof document !== 'undefined') {
  const onLeave = (): void => {
    if (useLock.getState().mode === 'open') markActive();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') return onLeave();
    if (useLock.getState().mode === 'open' && passwordState() === 'on' && !recentlyActive()) {
      useLock.getState().go('locked');
    }
  });
  window.addEventListener('pagehide', onLeave);
}
