import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { copyFile, open, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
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

/**
 * Failed logins, counted per client IP: after 5 misses that IP waits 30 s
 * (doubling up to 15 min). A wider net counts misses from every IP together
 * and only kicks in after 50, so one stranger hammering the API can no longer
 * lock David out of his own notes, while a botnet still can't brute-force it:
 * once the wide net is closed, every address gets one try at most until it opens.
 */
const FREE_TRIES = 5;
const GLOBAL_FREE_TRIES = 50;
const BASE_LOCK_MS = 30_000;
const MAX_LOCK_MS = 15 * 60_000;
/** Remembered IPs (oldest forgotten first), so the table can't grow without bound. */
const MAX_TRACKED_IPS = 5000;

/**
 * Misses are counted per IPv4 address, but per /64 block for IPv6: anyone
 * with one IPv6 connection can use billions of addresses from their block.
 */
export function rateKey(ip) {
  const v4 = /^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip ?? '');
  if (v4) return v4[1];
  if (!String(ip).includes(':')) return String(ip);
  const [head, tail = ''] = String(ip).toLowerCase().split('%')[0].split('::');
  const a = head ? head.split(':') : [];
  const b = tail ? tail.split(':') : [];
  const full = String(ip).includes('::') ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b] : a;
  return `${full.slice(0, 4).map((h) => (h || '0').replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

class Backoff {
  failures = 0;
  lockedUntil = 0;
  constructor(free) {
    this.free = free;
  }
  miss(t) {
    this.failures += 1;
    if (this.failures >= this.free)
      this.lockedUntil = t + Math.min(MAX_LOCK_MS, BASE_LOCK_MS * 2 ** (this.failures - this.free));
  }
}

export class AuthStore {
  constructor(dir, now = () => Date.now()) {
    this.file = join(dir, 'auth.json');
    this.now = now;
    this.data = null;
    this.global = new Backoff(GLOBAL_FREE_TRIES);
    /** @type {Map<string, Backoff>} */
    this.byIp = new Map();
    /** No password now, but this server clearly had one (backup copy or synced notes). */
    this.lost = false;
    this.changing = Promise.resolve();
  }

  /**
   * Losing this file would make every browser ask to create a NEW password
   * (and split the notes), so a damaged or empty auth.json falls back to the
   * copy kept by the previous save instead of counting as "no password".
   */
  async load() {
    for (const file of [this.file, `${this.file}.bak`]) {
      try {
        const data = JSON.parse(await readFile(file, 'utf8'));
        if (data && typeof data.salt === 'string' && typeof data.hash === 'string') {
          this.data = data;
          // Restored from the copy: the damaged main file must not replace it.
          if (file !== this.file) await this.save({ keepBackup: true });
          return;
        }
      } catch (e) {
        if (e.code !== 'ENOENT' && !(e instanceof SyntaxError)) throw e;
      }
    }
    this.data = null;
    this.lost = await this.#hadPassword();
  }

  /** Signs that a password existed: browsers must not be offered to create a different one. */
  async #hadPassword() {
    const dir = join(this.file, '..');
    if (await stat(join(dir, 'auth.removed')).then(() => true, () => false)) return false;
    if (await stat(`${this.file}.bak`).then(() => true, () => false)) return true;
    const spaces = await readdir(join(dir, 'sync')).catch(() => []);
    return spaces.some((f) => f.endsWith('.json'));
  }

  /** Atomic and flushed to disk, so a power cut or a restart mid-update can't leave it empty. */
  async save({ keepBackup = false } = {}) {
    const tmp = `${this.file}.tmp`;
    const fh = await open(tmp, 'w', 0o600);
    try {
      await fh.writeFile(JSON.stringify(this.data));
      await fh.sync();
    } finally {
      await fh.close();
    }
    if (!keepBackup) await copyFile(this.file, `${this.file}.bak`).catch(() => {});
    await rename(tmp, this.file);
  }

  status() {
    if (this.data) return { configured: true, salt: this.data.salt };
    return this.lost ? { configured: false, lost: true } : { configured: false };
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

  /**
   * Verifies with brute-force protection. Throws 429 while cooling down, 401 on a miss.
   * `ip` is the caller's address (see clientIp in app.js); misses are counted per IP.
   */
  async verify(authKey, addr = 'local') {
    const ip = rateKey(addr);
    const t = this.now();
    const mine = this.byIp.get(ip);
    // The wide net only holds back addresses that have already missed: a
    // stranger hammering from many IPs can no longer lock David out, because
    // his own (clean) address still gets its try. A clean address that misses
    // while the net is closed is held back for as long as the net.
    const globalLocked = t < this.global.lockedUntil;
    const until = Math.max(mine ? this.global.lockedUntil : 0, mine?.lockedUntil ?? 0);
    if (t < until) throw httpError(429, `retry in ${Math.ceil((until - t) / 1000)}s`);
    // The attempt counts as a miss BEFORE scrypt runs: checking the lock and
    // recording the miss with an await in between let any number of guesses
    // sent at once slip past the lock. A right password takes it back.
    let entry = mine;
    if (!entry) {
      if (this.byIp.size >= MAX_TRACKED_IPS) this.byIp.delete(this.byIp.keys().next().value);
      entry = new Backoff(FREE_TRIES);
      this.byIp.set(ip, entry);
    }
    entry.miss(t);
    if (globalLocked) entry.lockedUntil = Math.max(entry.lockedUntil, this.global.lockedUntil);
    else this.global.miss(t);
    if (await this.#matches(authKey)) {
      if (this.byIp.get(ip) === entry) this.byIp.delete(ip);
      if (!globalLocked) this.global = new Backoff(GLOBAL_FREE_TRIES);
      return;
    }
    throw httpError(401, 'wrong password');
  }

  /** Stores new data; if the disk refuses it, memory keeps saying what the disk says. */
  async #replace(data) {
    const before = this.data;
    this.data = data;
    try {
      await this.save();
    } catch (e) {
      this.data = before;
      throw e;
    }
  }

  /** One change at a time: two at once would mix their files (and two setups could both win). */
  #exclusive(fn) {
    const next = this.changing.then(fn);
    this.changing = next.catch(() => {});
    return next;
  }

  async #write(salt, authKey, vault) {
    if (!B64.test(salt ?? '') || !HEX_KEY.test(authKey ?? '')) throw httpError(400, 'invalid key');
    if (vault != null && !B64.test(vault)) throw httpError(400, 'invalid vault');
    const hashSalt = randomBytes(16).toString('base64');
    await this.#replace({ salt, hashSalt, hash: await this.#hash(authKey, hashSalt), vault: vault ?? null });
    this.lost = false;
    await rm(join(this.file, '..', 'auth.removed'), { force: true });
  }

  /**
   * First-time setup only. When the server LOST its password, or David removed
   * it, but it still holds synced notes, only a browser that can write to one
   * of those sync spaces may set a password: it must name the space and bring
   * its write token (derived from the sync code, never in URLs or logs), so a
   * stranger who noticed the missing password can't claim the server first.
   * `prove(space, token)` is SyncStore.checkWrite. A space from before 1.21
   * that has no token yet is still accepted on its id alone.
   */
  setup(body, prove) {
    return this.#exclusive(() => this.#setup(body, prove));
  }

  async #setup({ salt, authKey, vault, space, token }, prove) {
    if (this.data) throw httpError(409, 'already configured');
    const dir = join(this.file, '..');
    const removed = await stat(join(dir, 'auth.removed')).then(() => true, () => false);
    if (this.lost || removed) {
      const spaces = await readdir(join(dir, 'sync')).catch(() => []);
      const known = spaces.filter((f) => /^[a-f0-9]{64}\.json$/.test(f));
      if (known.length) {
        if (!(typeof space === 'string' && known.includes(`${space}.json`))) throw httpError(403, 'proof required');
        if (prove && (await prove(space, token)) === 'denied') throw httpError(403, 'proof required');
      }
    }
    await this.#write(salt, authKey, vault);
  }

  /** True while a password exists (sync spaces can then only be opened with it). */
  get configured() {
    return Boolean(this.data);
  }

  async login({ authKey }, ip) {
    await this.verify(authKey, ip);
    // The password may have been removed while scrypt was checking this one.
    if (!this.data) throw httpError(401, 'wrong password');
    return { vault: this.data.vault };
  }

  change(body, ip) {
    return this.#exclusive(() => this.#change(body, ip));
  }

  async #change({ authKey, salt, newAuthKey, vault }, ip) {
    await this.verify(authKey, ip);
    await this.#write(salt, newAuthKey, vault);
  }

  setVault(body, ip) {
    return this.#exclusive(() => this.#setVault(body, ip));
  }

  async #setVault({ authKey, vault }, ip) {
    await this.verify(authKey, ip);
    if (vault != null && !B64.test(vault)) throw httpError(400, 'invalid vault');
    await this.#replace({ ...this.data, vault: vault ?? null });
  }

  remove(body, ip) {
    return this.#exclusive(() => this.#remove(body, ip));
  }

  async #remove({ authKey }, ip) {
    await this.verify(authKey, ip);
    this.data = null;
    await rm(this.file, { force: true });
    await rm(`${this.file}.bak`, { force: true });
    // Removed on purpose: not "lost".
    await writeFile(join(this.file, '..', 'auth.removed'), `${new Date().toISOString()}\n`);
  }
}
