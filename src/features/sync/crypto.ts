/**
 * End-to-end encryption for sync. From the sync code (never sent anywhere)
 * we derive, with HKDF-SHA-256:
 *   - spaceId:    a public, opaque folder name on the server;
 *   - key:        an AES-256-GCM key that seals every record;
 *   - writeToken: proves to the server that a write comes from a device that
 *                 knows the code (the space id alone shows up in URLs and logs).
 * The server only ever stores ciphertext.
 */
const enc = new TextEncoder();
const dec = new TextDecoder();
const SALT = enc.encode('cookyecat-notes/sync/v1');

export interface SyncSpace {
  spaceId: string;
  key: CryptoKey;
  writeToken: string;
}

const hex = (bytes: ArrayBuffer): string => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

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
  const tokenBits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: SALT, info: enc.encode('write-token') }, base, 256);
  return { spaceId: hex(idBits), key, writeToken: hex(tokenBits) };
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

// --- Sync records (v2) -------------------------------------------------------
//
// v1 bound only the record key, so whoever could write to the server could
// still delete a note (a deletion carried nothing encrypted) or put back an old
// copy under a newer revision. v2 seals every record, deletions included, with
// its key, revision and deleted flag as additional data, and marks the blob
// with a leading version byte.

const V2 = 2;
const recordAad = (recordKey: string, rev: number, deleted: boolean): Uint8Array<ArrayBuffer> =>
  enc.encode(`ccn-record-v2|${recordKey}|${rev}|${deleted ? 1 : 0}`);

/** Seals a sync record; `value` is null for a deletion (an encrypted tombstone). */
export async function sealRecord(key: CryptoKey, recordKey: string, rev: number, value: unknown): Promise<string> {
  const deleted = value === null;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: recordAad(recordKey, rev, deleted) },
    key,
    enc.encode(JSON.stringify(deleted ? { deleted: true } : value)),
  );
  const out = new Uint8Array(1 + iv.length + ct.byteLength);
  out[0] = V2;
  out.set(iv, 1);
  out.set(new Uint8Array(ct), 1 + iv.length);
  return toBase64(out);
}

/**
 * v1 content binds only the record key, so whoever can write to the server
 * could replay an old v1 blob under a newer revision and roll a note back.
 * Every app since 1.21 writes v2; a v1 record newer than this (a week after
 * 1.21, so devices still on the old version had time to update) is treated
 * like a forged one: ignored, and this device's copy wins back the server.
 */
export const V1_CUTOFF = Date.UTC(2026, 11, 19);

export type Opened<T> = { ok: true; data: T | null } | { ok: false; forged: boolean };

/**
 * Opens a record received from the server. A deletion counts only if it
 * carries a v2 tombstone sealed for exactly that key and revision: one without
 * it (forged, or from a version before 1.21) comes back as `forged`. Content
 * still accepts v1 blobs written before V1_CUTOFF.
 */
export async function openRecord<T>(
  key: CryptoKey,
  item: { key: string; rev: number; deleted: boolean; blob: string | null },
): Promise<Opened<T>> {
  if (!item.blob) return { ok: false, forged: true };
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = fromBase64(item.blob);
  } catch {
    return { ok: false, forged: item.deleted };
  }
  if (bytes[0] === V2 && bytes.length > 1 + 12 + 16) {
    try {
      const pt = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: bytes.subarray(1, 13), additionalData: recordAad(item.key, item.rev, item.deleted) },
        key,
        bytes.subarray(13),
      );
      return { ok: true, data: item.deleted ? null : (JSON.parse(dec.decode(pt)) as T) };
    } catch {
      /* maybe a v1 blob whose random IV starts with 0x02 */
    }
  }
  if (item.deleted || item.rev >= V1_CUTOFF) return { ok: false, forged: true };
  try {
    return { ok: true, data: await open<T>(key, item.key, item.blob) };
  } catch {
    return { ok: false, forged: false };
  }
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
