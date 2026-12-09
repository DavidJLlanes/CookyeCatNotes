import { open, seal } from '@/features/sync/crypto';

/**
 * Talks to the VPS for the single app password. The password never leaves
 * the browser: PBKDF2 turns it into an `authKey` (sent, so the server can
 * check it) and a `vaultKey` (kept here) that encrypts the vault — the sync
 * code — so any browser that knows the password gets the same notes.
 */
const API = import.meta.env.VITE_PUSH_API as string | undefined;
export const serverAuthAvailable = Boolean(API) && typeof crypto !== 'undefined' && Boolean(crypto.subtle);

const ITERATIONS = 310_000;
const enc = new TextEncoder();
const SESSION_KEY = 'ccn.auth';

export interface Keys {
  authKey: string;
  vaultKey: CryptoKey;
  /** Raw vault key bytes (base64) so the session survives a reload. */
  vaultRaw: string;
}

export type AuthError = 'wrong' | 'conflict' | 'offline' | { wait: number };

export class AuthFailure extends Error {
  constructor(readonly reason: AuthError) {
    super(typeof reason === 'string' ? reason : `wait ${reason.wait}`);
  }
}

const b64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (bytes: Uint8Array): string => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

export function newSalt(): string {
  return b64(crypto.getRandomValues(new Uint8Array(16)));
}

export async function deriveKeys(password: string, salt: string): Promise<Keys> {
  const base = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: ITERATIONS }, base, 512),
  );
  const raw = bits.slice(32);
  return { authKey: hex(bits.slice(0, 32)), vaultKey: await importVaultKey(raw), vaultRaw: b64(raw) };
}

function importVaultKey(raw: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export interface Vault {
  syncCode: string | null;
}

export const sealVault = (keys: Keys, vault: Vault): Promise<string> => seal(keys.vaultKey, 'vault', vault);
export const openVault = (keys: Keys, blob: string): Promise<Vault> => open<Vault>(keys.vaultKey, 'vault', blob);

async function call<T>(path: string, init?: RequestInit, timeoutMs = 8000): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, { cache: 'no-store', signal: ctrl.signal, ...init });
  } catch {
    throw new AuthFailure('offline');
  } finally {
    clearTimeout(timer);
  }
  if (res.ok) return (await res.json()) as T;
  if (res.status === 401) throw new AuthFailure('wrong');
  if (res.status === 409) throw new AuthFailure('conflict');
  if (res.status === 429) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new AuthFailure({ wait: Number(/(\d+)s/.exec(body.error ?? '')?.[1] ?? 30) });
  }
  throw new AuthFailure('offline');
}

const post = <T>(path: string, body: unknown): Promise<T> =>
  call<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 15000);

/** null when the server can't be reached (or isn't configured in this build). */
export async function probe(): Promise<{ configured: boolean; salt?: string } | null> {
  if (!serverAuthAvailable) return null;
  try {
    const r = await call<{ configured?: unknown; salt?: unknown }>('/auth', undefined, 3500);
    // Anything that isn't a clear answer (a proxy error page, a half-started
    // server) counts as "can't reach it", never as "no password".
    if (typeof r?.configured !== 'boolean') return null;
    if (r.configured && typeof r.salt !== 'string') return null;
    return r.configured ? { configured: true, salt: r.salt as string } : { configured: false };
  } catch {
    return null;
  }
}

export const api = {
  setup: (salt: string, keys: Keys, vault: string | null) => post('/auth/setup', { salt, authKey: keys.authKey, vault }),
  login: (keys: Keys) => post<{ vault: string | null }>('/auth/login', { authKey: keys.authKey }),
  change: (keys: Keys, salt: string, next: Keys, vault: string | null) =>
    post('/auth/change', { authKey: keys.authKey, salt, newAuthKey: next.authKey, vault }),
  setVault: (keys: Keys, vault: string | null) => post('/auth/vault', { authKey: keys.authKey, vault }),
  remove: (keys: Keys) => post('/auth/remove', { authKey: keys.authKey }),
  /** Asks the VPS to install the latest release (see server/src/index.js). */
  requestUpdate: (keys: Keys) => post('/update', { authKey: keys.authKey }),
};

// --- Session: this browser stays signed in until «Bloquear ahora» ----------
//
// The session is the ONLY thing that decides whether this browser is signed
// in. It is never dropped because of a network error, a server restart or a
// new version: only a manual lock, removing the password, or the server
// positively saying the password changed (see authFlow.reconcile).

interface StoredSession {
  authKey: string;
  vaultRaw: string;
  /** PBKDF2 salt the keys came from (sessions made before v1.6.6 lack it). */
  salt?: string;
}

/** The public salt is also kept apart from the session so the password can be checked offline after a manual lock. */
const SALT_KEY = 'ccn.authSalt';

export function rememberSession(keys: Keys, salt?: string): void {
  try {
    const prev = readSession();
    const next: StoredSession = { authKey: keys.authKey, vaultRaw: keys.vaultRaw, salt: salt ?? (prev?.authKey === keys.authKey ? prev.salt : undefined) };
    localStorage.setItem(SESSION_KEY, JSON.stringify(next));
    if (next.salt) localStorage.setItem(SALT_KEY, next.salt);
  } catch {
    /* ignore */
  }
}

export function forgetSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

function readSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<StoredSession>;
    return typeof s.authKey === 'string' && typeof s.vaultRaw === 'string' ? (s as StoredSession) : null;
  } catch {
    return null;
  }
}

/** True when this browser is signed in (synchronous, for the first frame). */
export const hasSession = (): boolean => readSession() !== null;

/** Salt of the current session, or of the last one this browser had. */
export function knownSalt(): string | null {
  try {
    return readSession()?.salt ?? localStorage.getItem(SALT_KEY);
  } catch {
    return null;
  }
}

export const sessionSalt = (): string | null => readSession()?.salt ?? null;

export async function sessionKeys(): Promise<Keys | null> {
  const s = readSession();
  if (!s) return null;
  try {
    return { authKey: s.authKey, vaultRaw: s.vaultRaw, vaultKey: await importVaultKey(unb64(s.vaultRaw)) };
  } catch {
    return null;
  }
}

export const SESSION_STORAGE_KEY = SESSION_KEY;
