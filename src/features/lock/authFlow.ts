import { deriveSpace } from '@/features/sync/crypto';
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
  knownSalt,
  sessionKeys,
  sessionSalt,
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
export type StartState = 'locked' | 'setup' | 'open' | 'offline' | 'lost';

let serverConfigured: boolean | null = null;

/** Decides what to show at launch. */
export async function startState(): Promise<StartState> {
  // Only a browser with nothing to open needs to wait for the server.
  const remote = await probe(passwordState() === 'unset' && serverAuthAvailable);
  serverConfigured = remote?.configured ?? null;
  if (remote?.configured) return 'locked';
  const local = passwordState();
  // The password lives on the server: if it can't be reached, never offer to
  // create a new one silently on a fresh browser.
  if (remote === null && serverAuthAvailable && local === 'unset') return 'offline';
  // The server had a password and lost it: a new browser must not create a
  // different one (that would split the notes). A signed-in browser puts it
  // back by itself; until then, say so.
  if (remote && !remote.configured && remote.lost && local === 'unset') return 'lost';
  // Not on the server yet: this device's state decides.
  return local === 'on' ? 'locked' : local === 'unset' ? 'setup' : 'open';
}

export function isServerConfigured(): boolean | null {
  return serverConfigured;
}

/** Sync space id and write token of this code, sent with a setup as proof (see server auth.setup). */
async function spaceOf(code: string): Promise<{ space: string; token: string } | undefined> {
  return deriveSpace(code).then((s) => ({ space: s.spaceId, token: s.writeToken }), () => undefined);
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
 * The vault on the server is the one source of truth for the sync code, so
 * every browser ends up in the same space. A browser that was syncing into
 * another space switches to the vault's one; `enable` marks every local note
 * for upload, so nothing it had is lost. Only an empty (or unreadable) vault
 * is filled with this browser's code. Returns true when it switched.
 */
async function followVault(keys: Keys, vault: string | null): Promise<boolean> {
  const fromVault = vault ? await openVault(keys, vault).then((v) => v.syncCode, () => null) : null;
  if (fromVault) {
    if (fromVault === useSync.getState().code) return false;
    useSync.getState().enable(fromVault);
    return true;
  }
  await api.setVault(keys, await vaultFor(keys, ensureSyncCode())).catch(() => {});
  return false;
}

/**
 * What an already signed-in browser learns from the server:
 *  - 'ok':      nothing to do (also when the server can't be reached: a
 *               network error, a restart or an update never signs you out);
 *  - 'changed': the server positively rejects this browser's key, i.e. the
 *               password was changed on another device: ask for the new one;
 *  - 'migrate': a password that only exists on this device must be uploaded;
 *  - 'join':    an old unlock left no session and no sync code: ask once.
 */
export type Reconcile = 'ok' | 'changed' | 'migrate' | 'join';

export async function reconcile(): Promise<Reconcile> {
  const remote = await probe();
  if (!remote) return 'ok';
  serverConfigured = remote.configured;
  const keys = await sessionKeys();
  if (!keys) {
    if (!remote.configured) return passwordState() === 'on' ? 'migrate' : 'ok';
    return useSync.getState().code ? 'ok' : 'join';
  }
  if (!remote.configured) {
    // The server lost its password (reinstalled, restored from a backup…).
    // This browser still knows the exact keys, so it puts them back as they
    // were: same password everywhere, and nobody is asked anything.
    const salt = sessionSalt();
    if (!salt) return passwordState() === 'on' ? 'migrate' : 'ok';
    try {
      const code = ensureSyncCode();
      await api.setup(salt, keys, await vaultFor(keys, code), await spaceOf(code));
      serverConfigured = true;
    } catch {
      /* another browser restored it first, or offline: checked again next time */
    }
    return 'ok';
  }
  const salt = sessionSalt();
  if (salt && salt !== remote.salt) return 'changed';
  try {
    const { vault } = await api.login(keys);
    if (!salt) rememberSession(keys, remote.salt);
    await followVault(keys, vault);
    return 'ok';
  } catch (e) {
    if (!(e instanceof AuthFailure) || e.reason !== 'wrong') return 'ok';
    // Ask again only if the server still has a password with the same salt.
    const again = await probe();
    return again?.configured && again.salt === remote.salt ? 'changed' : 'ok';
  }
}

/** Throws AuthFailure. */
export async function unlock(password: string): Promise<void> {
  const remote = await probe();
  if (remote?.configured && remote.salt) {
    const keys = await deriveKeys(password, remote.salt);
    const { vault } = await api.login(keys);
    serverConfigured = true;
    rememberSession(keys, remote.salt);
    await setPassword(password); // offline cache
    if (await followVault(keys, vault)) useUi.getState().toast(t.lock.syncing);
    return;
  }
  // No server answer (offline) or not configured yet: check the local copy.
  if (!(await checkPassword(password))) throw new AuthFailure('wrong');
  if (remote && !remote.configured) {
    // First unlock since the server learnt about passwords: move it there.
    await createOnServer(password).catch(() => {});
    return;
  }
  // Offline: still sign this browser in, so it never has to ask again once
  // the server is back (the salt is public and was saved last time).
  const salt = knownSalt();
  if (salt) rememberSession(await deriveKeys(password, salt), salt);
}

async function createOnServer(password: string): Promise<void> {
  const salt = newSalt();
  const keys = await deriveKeys(password, salt);
  const code = ensureSyncCode();
  await api.setup(salt, keys, await vaultFor(keys, code), await spaceOf(code));
  serverConfigured = true;
  rememberSession(keys, salt);
}

/** First password ever (or after removal). Throws AuthFailure('conflict') if another browser was faster. */
export async function create(password: string): Promise<void> {
  const remote = await probe();
  if (remote?.configured) throw new AuthFailure('conflict');
  if (remote) await createOnServer(password);
  await setPassword(password);
}

let verifiedOld: string | null = null;

/**
 * Changing or removing the password only on this device while the server
 * keeps the old one would leave them out of step: the screen would say
 * "saved", and the next unlock would want the old password again. Without an
 * answer from a server that has (or may have) the password, stop instead.
 */
function requireServer(remote: Awaited<ReturnType<typeof probe>>): void {
  if (remote === null && serverAuthAvailable && serverConfigured !== false) throw new AuthFailure('needs-server');
}

/** Step 1 of "change": checks the current password and keeps it in memory. */
export async function verifyCurrent(password: string): Promise<void> {
  const remote = await probe();
  requireServer(remote);
  if (remote?.configured && remote.salt) {
    await api.login(await deriveKeys(password, remote.salt));
  } else if (!(await checkPassword(password))) throw new AuthFailure('wrong');
  verifiedOld = password;
}

/** Step 2 of "change". */
export async function change(next: string): Promise<void> {
  const old = verifiedOld;
  const remote = await probe();
  // Kept for a retry once the connection is back.
  requireServer(remote);
  verifiedOld = null;
  if (remote?.configured && remote.salt && old) {
    const oldKeys = await deriveKeys(old, remote.salt);
    const salt = newSalt();
    const keys = await deriveKeys(next, salt);
    // The vault holds the only copy of the sync code other browsers can reach:
    // carry over the server's, and never replace it with an empty one.
    const { vault } = await api.login(oldKeys);
    const saved = vault ? await openVault(oldKeys, vault).then((v) => v.syncCode, () => null) : null;
    await api.change(oldKeys, salt, keys, await vaultFor(keys, saved ?? ensureSyncCode()));
    rememberSession(keys, salt);
  } else if (remote && !remote.configured) {
    await createOnServer(next);
  }
  await setPassword(next);
}

export async function remove(password: string): Promise<void> {
  const remote = await probe();
  requireServer(remote);
  if (remote?.configured && remote.salt) {
    await api.remove(await deriveKeys(password, remote.salt));
    serverConfigured = false;
  } else if (!(await checkPassword(password))) throw new AuthFailure('wrong');
  // Password off first, so other open tabs don't read the dropped session as a lock.
  disablePassword();
  forgetSession();
}

export const isChanging = (): boolean => verifiedOld !== null;

export function cancelChange(): void {
  verifiedOld = null;
}
