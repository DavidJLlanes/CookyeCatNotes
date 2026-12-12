import { copyFile, mkdir, open, readFile, rename } from 'node:fs/promises';
import { join } from 'node:path';

const SENT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Expired subscriptions are remembered this long so the app learns it must resubscribe. */
const EXPIRED_TTL_MS = 60 * 24 * 60 * 60 * 1000;

/**
 * Tiny JSON-file store: one record per push subscription (device).
 * Writes are atomic (temp file + rename) and serialised.
 */
export class Store {
  constructor(dir) {
    this.file = join(dir, 'devices.json');
    this.dir = dir;
    /**
     * `status` keeps the last delivery outcome for the diagnostics panel;
     * `expiredAt` marks a subscription the push service rejected for good (404/410).
     * @type {Map<string, {subscription: object, reminders: object[], sent: Record<string, number>, updatedAt: number,
     *   status?: {lastOkAt?: number, lastError?: {at: number, status?: number, message: string}}, expiredAt?: number}>}
     */
    this.devices = new Map();
    this.writing = Promise.resolve();
  }

  /** A damaged devices.json falls back to the copy kept by the previous save. */
  async load() {
    await mkdir(this.dir, { recursive: true });
    for (const file of [this.file, `${this.file}.bak`]) {
      try {
        await this.#read(file);
        return;
      } catch (e) {
        if (e.code !== 'ENOENT' && !(e instanceof SyntaxError)) throw e;
      }
    }
  }

  async #read(file) {
    const data = JSON.parse(await readFile(file, 'utf8'));
    for (const [k, v] of Object.entries(data)) {
      // Words saved by versions before 1.21 are wiped on the next save.
      for (const r of v.reminders ?? []) r.title = r.body = '';
      this.devices.set(k, v);
    }
  }

  save() {
    // A failed write (disk full…) must not block every later one.
    this.writing = this.writing.catch(() => {}).then(async () => {
      // Flushed to disk before it replaces the old file, which stays as .bak.
      const tmp = `${this.file}.tmp`;
      const fh = await open(tmp, 'w', 0o600);
      try {
        await fh.writeFile(JSON.stringify(Object.fromEntries(this.devices)));
        await fh.sync();
      } finally {
        await fh.close();
      }
      await copyFile(this.file, `${this.file}.bak`).catch(() => {});
      await rename(tmp, this.file);
    });
    return this.writing;
  }

  /**
   * Replaces a device's pending reminders. The record is kept even with no
   * reminders (so the diagnostics can tell "registered" from "unknown"), and
   * records untouched for 30 days are dropped.
   */
  upsert(subscription, reminders, now = Date.now()) {
    const key = subscription.endpoint;
    const prev = this.devices.get(key);
    const sent = Object.fromEntries(Object.entries(prev?.sent ?? {}).filter(([, t]) => now - t < SENT_TTL_MS));
    this.devices.set(key, { subscription, reminders, sent, updatedAt: now, status: prev?.status ?? {} });
    this.prune(now);
    return this.save();
  }

  /** True when the push service said this subscription no longer exists. */
  isExpired(endpoint) {
    return Boolean(this.devices.get(endpoint)?.expiredAt);
  }

  /** Remembers a dead subscription (no more sends) so the app can be told to make a new one. */
  expire(endpoint, now = Date.now()) {
    const d = this.devices.get(endpoint);
    if (d) {
      d.expiredAt = now;
      d.reminders = [];
    }
  }

  prune(now = Date.now()) {
    for (const [k, d] of this.devices) {
      if (d.expiredAt ? now - d.expiredAt > EXPIRED_TTL_MS : !d.reminders.length && now - d.updatedAt > SENT_TTL_MS)
        this.devices.delete(k);
    }
  }

  remove(endpoint) {
    this.devices.delete(endpoint);
    return this.save();
  }
}
