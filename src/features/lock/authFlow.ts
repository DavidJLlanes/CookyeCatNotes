import { generateSyncCode } from '@/features/sync/syncCode';
import { useSync } from '@/features/sync/syncStore';
import { useUi } from '@/features/shell/uiStore';
import { t } from '@/i18n';
import { checkPassword, disablePassword, passwordState, setPassword } from './password';
import {
  AuthFailure,
  api,
  deriveKeys,
  forgetSession,
  newSalt,
  openVault,
  probe,
  rememberSession,
  sealVault,
  sessionKeys,
  serverAuthAvailable,
  type Keys,
} from './serverAuth';

/**
 * The app password, end to end:
 *  - the VPS is the source of truth, so every browser shares one password;
 *  - a local hash is cached after each success, so the app also opens offline;
 *  - the password unlocks the vault, which carries the sync code, so a new
 *    browser that logs in gets the notes automatically.
 */
export type StartState = 'locked' | 'setup' | 'open' | 'offline';

let serverConfigured: boolean | null = null;

/** Decides what to show at launch. */
export async function startState(): Promise<StartState> {
  const remote = await probe();
  serverConfigured = remote?.configured ?? null;
  if (remote?.configured) return 'locked';
  const local = passwordState();
  // The password lives on the server: if it can't be reached, never offer to
  // create a new one silently on a fresh browser.
  if (remote === null && serverAuthAvailable && local === 'unset') return 'offline';
  // Not on the server yet: this device's state decides.
  return local === 'on' ? 'locked' : local === 'unset' ? 'setup' : 'open';
}

export function isServerConfigured(): boolean | null {
  return serverConfigured;
}

async function vaultFor(keys: Keys, code: string | null): Promise<string | null> {
  return code ? sealVault(keys, { syncCode: code }) : null;
}

/** Sync is how notes follow the password: make sure there is a code. */
function ensureSyncCode(): string {
  const s = useSync.getState();
  if (s.code) return s.code;
  const code = generateSyncCode();
  s.enable(code);
  return code;
}

/**
 * Sync is automatic: it rides on the password. A browser that is already
 * unlocked but not syncing yet joins using its saved session. Returns false
 * when it can't (no saved session), so the caller asks for the password once.
 */
export async function joinSyncFromSession(): Promise<boolean> {
  if (useSync.getState().code || !serverConfigured) return true;
  const keys = await sessionKeys();
  if (!keys) return false;
  try {
    const { vault } = await api.login(keys);
    const { syncCode } = vault ? await openVault(keys, vault).catch(() => ({ syncCode: null })) : { syncCode: null };
    if (syncCode) useSync.getState().enable(syncCode);
    else await api.setVault(keys, await vaultFor(keys, ensureSyncCode()));
    return true;
  } catch (e) {
    // Offline: try next time. Wrong key (password changed elsewhere): ask.
    return !(e instanceof AuthFailure && e.reason === 'wrong');
  }
}

/** Throws AuthFailure. */
export async function unlock(password: string): Promise<void> {
  const remote = await probe();
  if (remote?.configured && remote.salt) {
    const keys = await deriveKeys(password, remote.salt);
    const { vault } = await api.login(keys);
    serverConfigured = true;
    rememberSession(keys);
    await setPassword(password); // offline cache
    if (vault) {
      const { syncCode } = await openVault(keys, vault).catch(() => ({ syncCode: null }));
      if (syncCode && useSync.getState().code !== syncCode) {
        useSync.getState().enable(syncCode);
        useUi.getState().toast(t.lock.syncing);
      } else if (!syncCode) {
        await api.setVault(keys, await vaultFor(keys, ensureSyncCode())).catch(() => {});
      }
    } else {
      await api.setVault(keys, await vaultFor(keys, ensureSyncCode())).catch(() => {});
    }
    return;
  }
  // No server answer (offline) or not configured yet: check the local copy.
  if (!(await checkPassword(password))) throw new AuthFailure('wrong');
  if (remote && !remote.configured) {
    // First unlock since the server learnt about passwords: move it there.
    await createOnServer(password).catch(() => {});
  }
}

async function createOnServer(password: string): Promise<void> {
  const salt = newSalt();
  const keys = await deriveKeys(password, salt);
  await api.setup(salt, keys, await vaultFor(keys, ensureSyncCode()));
  serverConfigured = true;
  rememberSession(keys);
}

/** First password ever (or after removal). Throws AuthFailure('conflict') if another browser was faster. */
export async function create(password: string): Promise<void> {
  const remote = await probe();
  if (remote?.configured) throw new AuthFailure('conflict');
  if (remote) await createOnServer(password);
  await setPassword(password);
}

let verifiedOld: string | null = null;

/** Step 1 of "change": checks the current password and keeps it in memory. */
export async function verifyCurrent(password: string): Promise<void> {
  const remote = await probe();
  if (remote?.configured && remote.salt) {
    await api.login(await deriveKeys(password, remote.salt));
  } else if (!(await checkPassword(password))) throw new AuthFailure('wrong');
  verifiedOld = password;
}

/** Step 2 of "change". */
export async function change(next: string): Promise<void> {
  const old = verifiedOld;
  verifiedOld = null;
  const remote = await probe();
  if (remote?.configured && remote.salt && old) {
    const oldKeys = await deriveKeys(old, remote.salt);
    const salt = newSalt();
    const keys = await deriveKeys(next, salt);
    await api.change(oldKeys, salt, keys, await vaultFor(keys, useSync.getState().code));
    rememberSession(keys);
  } else if (remote && !remote.configured) {
    await createOnServer(next);
  }
  await setPassword(next);
}

export async function remove(password: string): Promise<void> {
  const remote = await probe();
  if (remote?.configured && remote.salt) {
    await api.remove(await deriveKeys(password, remote.salt));
    serverConfigured = false;
  } else if (!(await checkPassword(password))) throw new AuthFailure('wrong');
  forgetSession();
  disablePassword();
}

export const isChanging = (): boolean => verifiedOld !== null;

export function cancelChange(): void {
  verifiedOld = null;
}

// A new sync code (enabled or joined later) is saved in the vault, so other
// browsers that log in pick it up.
useSync.subscribe((s, prev) => {
  if (!s.code || s.code === prev.code) return;
  void sessionKeys().then(async (keys) => {
    if (keys && serverConfigured) await api.setVault(keys, await vaultFor(keys, s.code)).catch(() => {});
  });
});
