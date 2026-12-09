/**
 * End-to-end encryption for sync. From the sync code (never sent anywhere)
 * we derive, with HKDF-SHA-256:
 *   - spaceId: a public, opaque folder name on the server;
 *   - key:     an AES-256-GCM key that seals every record.
 * The server only ever stores ciphertext.
 */
const enc = new TextEncoder();
const dec = new TextDecoder();
const SALT = enc.encode('cookyecat-notes/sync/v1');

export interface SyncSpace {
  spaceId: string;
  key: CryptoKey;
}

export async function deriveSpace(code: string): Promise<SyncSpace> {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'HKDF', false, ['deriveBits', 'deriveKey']);
  const idBits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: SALT, info: enc.encode('space-id') }, base, 256);
  const key = await crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: SALT, info: enc.encode('record-key') },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
  const spaceId = [...new Uint8Array(idBits)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { spaceId, key };
}

/** Encrypts a JSON value; the record key is bound as additional data so blobs can't be swapped. */
export async function seal(key: CryptoKey, recordKey: string, value: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: enc.encode(recordKey) },
    key,
    enc.encode(JSON.stringify(value)),
  );
  const out = new Uint8Array(iv.length + ct.byteLength);
  out.set(iv);
  out.set(new Uint8Array(ct), iv.length);
  return toBase64(out);
}

export async function open<T>(key: CryptoKey, recordKey: string, blob: string): Promise<T> {
  const bytes = fromBase64(blob);
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.subarray(0, 12), additionalData: enc.encode(recordKey) },
    key,
    bytes.subarray(12),
  );
  return JSON.parse(dec.decode(pt)) as T;
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
