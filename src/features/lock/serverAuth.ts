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

export type AuthError = 'wrong' | 'conflict' | 'offline' | 'needs-server' | { wait: number };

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

/**
 * Why the server couldn't answer, so the screen can say something useful:
 *  - network: this device has no connection;
 *  - down:    the service doesn't answer (restarting, updating or stopped);
 *  - old:     it answers but has no password API (server not updated);
 *  - route:   the web server isn't passing /notas-api to the service.
 */
export type Unreachable = 'network' | 'down' | 'old' | 'route';

type Status = { configured: true; salt: string } | { configured: false; lost?: boolean };

let lastProblem: Unreachable | null = null;
export const probeProblem = (): Unreachable | null => lastProblem;
/** What the server actually answered (status and start of the body), shown on the screen. */
let lastDetail = '';
export const probeDetail = (): string => lastDetail;

/** Reads the password status once. Exported for tests. */
export async function probeOnce(timeoutMs: number): Promise<Status | Unreachable> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${API}/auth`, { cache: 'no-store', signal: ctrl.signal });
  } catch (e) {
    lastDetail = `${(e as Error)?.name ?? 'Error'}: ${(e as Error)?.message ?? ''}`.slice(0, 120);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'network';
    // A timeout means the request got out but nobody answered in time.
    return (e as Error)?.name === 'AbortError' ? 'down' : 'network';
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text().catch(() => '');
  lastDetail = `HTTP ${res.status} · ${res.headers.get('content-type') ?? '?'} · ${text.replace(/\s+/g, ' ').slice(0, 90)}`;
  // A 404 page from the web server (HTML) means /notas-api isn't routed to the
  // service; the service's own 404 is JSON (an old version without /auth).
  if (res.status === 404 || res.status === 405) return /json/i.test(res.headers.get('content-type') ?? '') ? 'old' : 'route';
  if (!res.ok) return 'down'; // 502/503/504 from the proxy: service not running
  let body: { configured?: unknown; salt?: unknown; lost?: unknown } | undefined;
  try {
    body = JSON.parse(text) as typeof body;
  } catch {
    body = undefined;
  }
  // A web page instead of JSON: the request reached the web, not the service.
  if (body === undefined) return 'route';
  // Anything that isn't a clear answer counts as "can't reach it", never as "no password".
  if (typeof body?.configured !== 'boolean') return 'old';
  if (body.configured) return typeof body.salt === 'string' ? { configured: true, salt: body.salt } : 'old';
  return body.lost === true ? { configured: false, lost: true } : { configured: false };
}

/**
 * null when the server can't be reached (or isn't configured in this build).
 * `patient` retries a couple of times first: a fresh browser has nothing to
 * show without the server, and a phone's first request or a service that is
 * restarting after an update often needs a few seconds.
 */
export async function probe(patient = false): Promise<Status | null> {
  if (!serverAuthAvailable) return null;
  const waits = patient ? [0, 1500, 3500] : [0];
  for (const wait of waits) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    const r = await probeOnce(patient ? 8000 : 3500);
    if (typeof r === 'object') {
      lastProblem = null;
      return r;
    }
    lastProblem = r;
    if (r === 'old' || r === 'route') break; // won't fix itself in seconds
  }
  return null;
}

export const api = {
  /** `proof` (space id and write token, from the sync code) shows this browser is David's if the server lost its password. */
  setup: (salt: string, keys: Keys, vault: string | null, proof?: { space: string; token: string }) =>
    post('/auth/setup', { salt, authKey: keys.authKey, vault, space: proof?.space, token: proof?.token }),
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

/**
 * A locked browser that unlocks with Face ID / fingerprint instead of the
 * password: its session waits here while locked, so the biometric unlock
 * brings it back. Without it the browser stayed signed out of the server for
 * good (a renewed push subscription was then refused and reminders stopped).
 */
const PARKED_KEY = 'ccn.auth.parked';

export function rememberSession(keys: Keys, salt?: string): void {
  try {
    const prev = readSession();
    const next: StoredSession = { authKey: keys.authKey, vaultRaw: keys.vaultRaw, salt: salt ?? (prev?.authKey === keys.authKey ? prev.salt : undefined) };
    localStorage.setItem(SESSION_KEY, JSON.stringify(next));
    localStorage.removeItem(PARKED_KEY);
    if (next.salt) localStorage.setItem(SALT_KEY, next.salt);
  } catch {
    /* ignore */
  }
}

/** Signs out. `park` keeps the session aside for a biometric unlock (see PARKED_KEY). */
export function forgetSession({ park = false } = {}): void {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (park && raw) localStorage.setItem(PARKED_KEY, raw);
    else if (!park) localStorage.removeItem(PARKED_KEY);
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

/** After a biometric unlock: puts back the session parked when the app was locked. */
export function resumeSession(): boolean {
  try {
    const raw = localStorage.getItem(PARKED_KEY);
    if (!raw) return false;
    localStorage.setItem(SESSION_KEY, raw);
    localStorage.removeItem(PARKED_KEY);
    return readSession() !== null;
  } catch {
    return false;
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
