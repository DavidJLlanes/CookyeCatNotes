import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { httpError } from './sync.js';

const scrypt = promisify(scryptCb);

/**
 * Single app password (no users). The browser never sends the password
 * itself: it derives two keys with PBKDF2 and sends only the "auth" half,
 * which we store as an scrypt hash. The other half stays in the browser and
 * encrypts the "vault" (the sync code), so this server can verify logins but
 * can never read the vault or the notes.
 *
 * auth.json = { salt, hash, hashSalt, vault }
 *   salt     – public PBKDF2 salt handed to browsers
 *   hash     – scrypt(authKey, hashSalt)
 *   vault    – opaque encrypted blob (sync code), or null
 */
const HEX_KEY = /^[a-f0-9]{64}$/;
const B64 = /^[A-Za-z0-9+/=]{8,4096}$/;

/** Failed logins: after 5 misses, wait 30 s (doubling up to 15 min). */
const FREE_TRIES = 5;
const BASE_LOCK_MS = 30_000;
const MAX_LOCK_MS = 15 * 60_000;

export class AuthStore {
  constructor(dir, now = () => Date.now()) {
    this.file = join(dir, 'auth.json');
    this.now = now;
    this.data = null;
    this.failures = 0;
    this.lockedUntil = 0;
  }

  async load() {
    try {
      this.data = JSON.parse(await readFile(this.file, 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      this.data = null;
    }
  }

  async save() {
    const tmp = `${this.file}.tmp`;
    await writeFile(tmp, JSON.stringify(this.data), { mode: 0o600 });
    await rename(tmp, this.file);
  }

  status() {
    return this.data ? { configured: true, salt: this.data.salt } : { configured: false };
  }

  async #hash(authKey, hashSalt) {
    return (await scrypt(authKey, Buffer.from(hashSalt, 'base64'), 32)).toString('base64');
  }

  async #matches(authKey) {
    if (!this.data || !HEX_KEY.test(authKey ?? '')) return false;
    const got = Buffer.from(await this.#hash(authKey, this.data.hashSalt), 'base64');
    const want = Buffer.from(this.data.hash, 'base64');
    return got.length === want.length && timingSafeEqual(got, want);
  }

  /** Verifies with brute-force protection. Throws 429 while cooling down, 401 on a miss. */
  async verify(authKey) {
    const t = this.now();
    if (t < this.lockedUntil) throw httpError(429, `retry in ${Math.ceil((this.lockedUntil - t) / 1000)}s`);
    if (await this.#matches(authKey)) {
      this.failures = 0;
      return;
    }
    this.failures += 1;
    if (this.failures >= FREE_TRIES) {
      const step = this.failures - FREE_TRIES;
      this.lockedUntil = t + Math.min(MAX_LOCK_MS, BASE_LOCK_MS * 2 ** step);
    }
    throw httpError(401, 'wrong password');
  }

  async #write(salt, authKey, vault) {
    if (!B64.test(salt ?? '') || !HEX_KEY.test(authKey ?? '')) throw httpError(400, 'invalid key');
    if (vault != null && !B64.test(vault)) throw httpError(400, 'invalid vault');
    const hashSalt = randomBytes(16).toString('base64');
    this.data = { salt, hashSalt, hash: await this.#hash(authKey, hashSalt), vault: vault ?? null };
    await this.save();
  }

  /** First-time setup only. */
  async setup({ salt, authKey, vault }) {
    if (this.data) throw httpError(409, 'already configured');
    await this.#write(salt, authKey, vault);
  }

  async login({ authKey }) {
    await this.verify(authKey);
    return { vault: this.data.vault };
  }

  async change({ authKey, salt, newAuthKey, vault }) {
    await this.verify(authKey);
    await this.#write(salt, newAuthKey, vault);
  }

  async setVault({ authKey, vault }) {
    await this.verify(authKey);
    if (vault != null && !B64.test(vault)) throw httpError(400, 'invalid vault');
    this.data.vault = vault ?? null;
    await this.save();
  }

  async remove({ authKey }) {
    await this.verify(authKey);
    this.data = null;
    const { rm } = await import('node:fs/promises');
    await rm(this.file, { force: true });
  }
}
