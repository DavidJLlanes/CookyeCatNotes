import { create } from 'zustand';
import { passwordState } from './password';

/**
 * - locked: password required (app content isn't rendered at all)
 * - setup:  create a password (first run, or after "change")
 * - change / remove: confirm the current password first
 * - open:   app visible
 */
export type LockMode = 'locked' | 'setup' | 'change' | 'remove' | 'open';

/** Coming back after this long away asks for the password again. */
const RELOCK_AFTER_MS = 60_000;

interface LockState {
  mode: LockMode;
  /** True when the screen was opened from settings and can be cancelled. */
  cancellable: boolean;
  go(mode: LockMode, cancellable?: boolean): void;
}

const initial = (): LockMode => {
  const s = passwordState();
  return s === 'on' ? 'locked' : s === 'unset' ? 'setup' : 'open';
};

export const useLock = create<LockState>()((set) => ({
  mode: initial(),
  cancellable: false,
  go: (mode, cancellable = false) => set({ mode, cancellable }),
}));

let hiddenAt = 0;
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > RELOCK_AFTER_MS && passwordState() === 'on') {
      useLock.getState().go('locked');
    }
  });
}
