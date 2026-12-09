/**
 * App password, kept only on this device: a PBKDF2-SHA-256 hash with a
 * random salt in localStorage (the password itself is never stored or sent).
 */
const KEY = 'ccn.lock';
const ITERATIONS = 310_000;

type LockRecord = { v: 1; salt: string; hash: string; iterations: number } | { v: 1; disabled: true };

const enc = new TextEncoder();
const b64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function read(): LockRecord | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as LockRecord) : null;
  } catch {
    return null;
  }
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
  const base = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, 256));
}

/** 'unset' = never configured, 'off' = turned off in settings, 'on' = required at start. */
export function passwordState(): 'unset' | 'off' | 'on' {
  const r = read();
  if (!r) return 'unset';
  return 'disabled' in r ? 'off' : 'on';
}

export async function setPassword(password: string): Promise<void> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, ITERATIONS);
  localStorage.setItem(KEY, JSON.stringify({ v: 1, salt: b64(salt), hash: b64(hash), iterations: ITERATIONS } satisfies LockRecord));
}

export async function checkPassword(password: string): Promise<boolean> {
  const r = read();
  if (!r || 'disabled' in r) return true;
  const got = await derive(password, unb64(r.salt), r.iterations);
  const want = unb64(r.hash);
  // Constant-time comparison.
  let diff = got.length ^ want.length;
  for (let i = 0; i < want.length; i++) diff |= (got[i] ?? 0) ^ want[i]!;
  return diff === 0;
}

export function disablePassword(): void {
  localStorage.setItem(KEY, JSON.stringify({ v: 1, disabled: true } satisfies LockRecord));
}

/** Last resort when the password is forgotten: wipes everything on this device. */
export async function eraseDevice(): Promise<void> {
  localStorage.clear();
  sessionStorage.clear();
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase('cookyecatnotes');
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
  window.location.reload();
}
