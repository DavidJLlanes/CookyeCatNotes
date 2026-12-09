import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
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

  async load() {
    await mkdir(this.dir, { recursive: true });
    try {
      const data = JSON.parse(await readFile(this.file, 'utf8'));
      for (const [k, v] of Object.entries(data)) this.devices.set(k, v);
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
  }

  save() {
    this.writing = this.writing.then(async () => {
      const tmp = `${this.file}.tmp`;
      await writeFile(tmp, JSON.stringify(Object.fromEntries(this.devices)), { mode: 0o600 });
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
