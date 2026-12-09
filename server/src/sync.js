import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * End-to-end encrypted sync spaces.
 *
 * The server never sees note contents: clients send opaque encrypted blobs
 * keyed by an id, plus a revision number used for last-writer-wins. Each
 * space is one JSON file named after an id derived from the sync code
 * (which never reaches the server).
 *
 *   item = { key, rev, deleted, blob, seq }
 *   seq  = space-wide change counter; clients pull "everything after seq N".
 */
export const SPACE_RE = /^[a-f0-9]{64}$/;
const KEY_RE = /^[nlm]:[A-Za-z0-9_-]{1,64}$/;

export const LIMITS = {
  maxItemsPerSpace: 20_000,
  maxBlobChars: 400_000,
  maxPushItems: 500,
  pageSize: 400,
};

export class SyncStore {
  constructor(dir) {
    this.dir = join(dir, 'sync');
    /** @type {Map<string, {seq: number, items: Record<string, object>}>} */
    this.cache = new Map();
    this.writes = new Map();
  }

  async space(id) {
    let s = this.cache.get(id);
    if (s) return s;
    await mkdir(this.dir, { recursive: true });
    try {
      s = JSON.parse(await readFile(this.file(id), 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      s = { seq: 0, items: {} };
    }
    this.cache.set(id, s);
    return s;
  }

  file(id) {
    return join(this.dir, `${id}.json`);
  }

  save(id) {
    const prev = this.writes.get(id) ?? Promise.resolve();
    const next = prev.then(async () => {
      const tmp = `${this.file(id)}.tmp`;
      await writeFile(tmp, JSON.stringify(this.cache.get(id)));
      await rename(tmp, this.file(id));
    });
    this.writes.set(
      id,
      next.catch(() => {}),
    );
    return next;
  }

  /** Applies client changes; older revisions lose. Returns the new seq. */
  async push(id, items) {
    if (!Array.isArray(items) || items.length > LIMITS.maxPushItems) throw httpError(400, 'invalid items');
    const s = await this.space(id);
    let changed = false;
    for (const raw of items) {
      const item = sanitize(raw);
      if (!item) throw httpError(400, 'invalid item');
      const cur = s.items[item.key];
      if (cur && cur.rev >= item.rev) continue;
      if (!cur && Object.keys(s.items).length >= LIMITS.maxItemsPerSpace) throw httpError(413, 'space full');
      s.seq += 1;
      s.items[item.key] = { ...item, seq: s.seq };
      changed = true;
    }
    if (changed) await this.save(id);
    return s.seq;
  }

  /** Changes after `since`, oldest first, paginated. */
  async pull(id, since, media = false) {
    const s = await this.space(id);
    const all = Object.entries(s.items)
      .filter(([key, v]) => v.seq > since && (media || !key.startsWith('m:')))
      .sort((a, b) => a[1].seq - b[1].seq);
    const page = [];
    let bytes = 0;
    for (const entry of all) {
      const size = (entry[1].blob?.length ?? 0) + 128;
      if (page.length && (page.length === LIMITS.pageSize || bytes + size > 1_000_000)) break;
      page.push(entry);
      bytes += size;
    }
    const last = page.at(-1)?.[1].seq ?? s.seq;
    return {
      seq: page.length < all.length ? last : s.seq,
      more: page.length < all.length,
      items: page.map(([key, v]) => ({ key, rev: v.rev, deleted: v.deleted, blob: v.blob })),
    };
  }
}

function sanitize(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const { key, rev, deleted, blob } = raw;
  if (typeof key !== 'string' || !KEY_RE.test(key)) return null;
  if (!Number.isSafeInteger(rev) || rev <= 0) return null;
  if (deleted === true) return { key, rev, deleted: true, blob: null };
  if (typeof blob !== 'string' || !blob || blob.length > LIMITS.maxBlobChars || !/^[A-Za-z0-9+/=]+$/.test(blob))
    return null;
  return { key, rev, deleted: false, blob };
}

export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}
