import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const SENT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Tiny JSON-file store: one record per push subscription (device).
 * Writes are atomic (temp file + rename) and serialised.
 */
export class Store {
  constructor(dir) {
    this.file = join(dir, 'devices.json');
    this.dir = dir;
    /** @type {Map<string, {subscription: object, reminders: object[], sent: Record<string, number>, updatedAt: number}>} */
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
      await writeFile(tmp, JSON.stringify(Object.fromEntries(this.devices)));
      await rename(tmp, this.file);
    });
    return this.writing;
  }

  upsert(subscription, reminders, now = Date.now()) {
    const key = subscription.endpoint;
    const prev = this.devices.get(key);
    const sent = Object.fromEntries(Object.entries(prev?.sent ?? {}).filter(([, t]) => now - t < SENT_TTL_MS));
    if (!reminders.length) this.devices.delete(key);
    else this.devices.set(key, { subscription, reminders, sent, updatedAt: now });
    return this.save();
  }

  remove(endpoint) {
    this.devices.delete(endpoint);
    return this.save();
  }
}
