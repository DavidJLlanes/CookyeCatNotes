import { create } from 'zustand';
import { usePrivacy } from '@/features/privacy/privacyStore';
import { setNotificationPrivacy } from '@/features/reminders/notificationPrivacy';
import { useSettings } from '@/features/settings/settingsStore';
import { isServerConfigured, reconcile, startState, type Reconcile } from './authFlow';
import { passwordState } from './password';
import { SESSION_STORAGE_KEY, forgetSession, hasSession } from './serverAuth';

/**
 * - locked: password required (app content isn't rendered at all)
 * - setup:  create a password (first run, or after "change")
 * - change / remove: confirm the current password first
 * - open:   app visible
 * - checking: asking the server whether a password exists (brief, at launch)
 */
export type LockMode = 'checking' | 'offline' | 'lost' | 'locked' | 'setup' | 'change' | 'remove' | 'open';

/** Password protection is on, on the server or on this device. */
export const lockEnabled = (): boolean => isServerConfigured() === true || passwordState() === 'on';

/**
 * Last moment the app was unlocked and in use. Only matters when the person
 * chose an auto-lock time in Ajustes (default «Nunca»), and for browsers
 * unlocked before sessions existed.
 */
const ACTIVE_KEY = 'ccn.activeAt';
function markActive(): void {
  try {
    localStorage.setItem(ACTIVE_KEY, String(Date.now()));
  } catch {
    /* storage blocked */
  }
}
function activeAt(): number {
  try {
    return Number(localStorage.getItem(ACTIVE_KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
}

export interface OpenFacts {
  session: boolean;
  local: 'unset' | 'off' | 'on';
  activeAt: number;
  lockAfterMin: number;
  now: number;
}

/** The auto-lock time chosen in Ajustes has run out (never with «Nunca»). */
export function autoLockDue({ activeAt: at, lockAfterMin: min, now }: OpenFacts): boolean {
  if (min < 0) return false;
  return !at || min === 0 || now - at >= min * 60_000;
}

/**
 * This browser is signed in and can open without asking. A saved session is
 * enough: once the password has been typed here, only «Bloquear ahora» (or
 * an auto-lock time the person chose) asks for it again. A server that is
 * down, restarting or updating has no say in it.
 */
export function staysOpen(f: OpenFacts): boolean {
  if (autoLockDue(f)) return false;
  // Browsers unlocked before sessions existed (local password only).
  return f.session || (f.local === 'on' && f.activeAt > 0);
}

const facts = (): OpenFacts => ({
  session: hasSession(),
  local: passwordState(),
  activeAt: activeAt(),
  lockAfterMin: useSettings.getState().lockAfterMin,
  now: Date.now(),
});

interface LockState {
  mode: LockMode;
  /** True when the screen was opened from settings and can be cancelled. */
  cancellable: boolean;
  /** Why the lock screen is asking: 'migrate' = one last time, to move this device's password to the server. */
  notice: 'migrate' | 'sync' | 'changed' | null;
  go(mode: LockMode, cancellable?: boolean): void;
}

const initial = (): LockMode => (staysOpen(facts()) ? 'open' : 'checking');

export const useLock = create<LockState>()((set) => ({
  mode: initial(),
  cancellable: false,
  notice: null,
  go: (mode, cancellable = false) => {
    if (mode === 'open') markActive();
    else if (mode === 'locked') {
      // Signing out: the only place a session is dropped on purpose.
      try {
        localStorage.removeItem(ACTIVE_KEY);
      } catch {
        /* storage blocked */
      }
      // With Face ID / fingerprint on this device the session waits aside, so
      // unlocking that way signs the browser back in (see resumeSession).
      forgetSession({ park: usePrivacy.getState().credentialId !== null });
    }
    set({ mode, cancellable, notice: mode === 'open' ? null : useLock.getState().notice });
    // Every password change (created, removed, found on the server) ends here.
    setNotificationPrivacy(lockEnabled());
  },
}));
setNotificationPrivacy(lockEnabled());

function ask(notice: LockState['notice']): void {
  useLock.getState().go('locked');
  useLock.setState({ notice });
}

const NOTICE: Record<Exclude<Reconcile, 'ok'>, LockState['notice']> = { changed: 'changed', migrate: 'migrate', join: 'sync' };

let reconciling = false;
let lastReconcile = 0;
/** Signed-in browser: catch up with the server in the background (never locks on errors). */
function catchUp(): void {
  if (reconciling || useLock.getState().mode !== 'open') return;
  reconciling = true;
  lastReconcile = Date.now();
  void reconcile()
    .then((r) => {
      setNotificationPrivacy(lockEnabled());
      if (r !== 'ok' && useLock.getState().mode === 'open') ask(NOTICE[r]);
    })
    .finally(() => {
      reconciling = false;
    });
}

/** Decide the start screen (also re-run by «Reintentar» on the offline screen). */
export function resolveStart(): void {
  if (useLock.getState().mode === 'open') return catchUp();
  void startState().then((state) => {
    const lock = useLock.getState();
    if (lock.mode === 'open') return catchUp();
    if (lock.mode !== 'checking' && lock.mode !== 'offline' && lock.mode !== 'lost') return;
    lock.go(state);
  });
}
resolveStart();

if (typeof window !== 'undefined') {
  const onLeave = (): void => {
    if (useLock.getState().mode === 'open') markActive();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') return onLeave();
    const { mode } = useLock.getState();
    if (mode !== 'open') return;
    if (lockEnabled() && autoLockDue(facts())) return useLock.getState().go('locked');
    // Back in the app: pick up a password change or the shared sync space.
    if (Date.now() - lastReconcile > 60_000) catchUp();
  });
  window.addEventListener('pagehide', onLeave);
  // iOS may kill a backgrounded page without any event: keep the mark fresh
  // while the app is open and visible, and on every touch.
  setInterval(() => {
    if (document.visibilityState === 'visible') onLeave();
  }, 15_000);
  window.addEventListener('pointerdown', onLeave, { passive: true });

  // Other tabs of this browser: unlocking in one opens all of them, and
  // «Bloquear ahora» in one locks all of them.
  window.addEventListener('storage', (e) => {
    if (e.key !== SESSION_STORAGE_KEY && e.key !== null) return;
    const lock = useLock.getState();
    if (hasSession()) {
      if (lock.mode === 'locked' || lock.mode === 'checking' || lock.mode === 'offline' || lock.mode === 'lost') lock.go('open');
    } else if (lock.mode === 'open' && passwordState() === 'on' && isServerConfigured() !== false) {
      lock.go('locked');
    }
  });
}
