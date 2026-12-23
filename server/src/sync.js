import { createHash, timingSafeEqual } from 'node:crypto';
import { mkdir, open, readFile, readdir, rename, stat } from 'node:fs/promises';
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
 *
 * Since 1.21 a deletion can carry a blob too (an encrypted tombstone), so a
 * client can tell a real deletion from one forged by whoever knows the space id.
 * A space may also hold `writeHash` = sha256(write token): the token is derived
 * from the sync code, so once a space has it only David's devices can write.
 */
export const SPACE_RE = /^[a-f0-9]{64}$/;
const KEY_RE = /^[nlm]:[A-Za-z0-9_-]{1,64}$/;

export const LIMITS = {
  /**
   * Sync spaces on this server. Once the app password exists, opening a NEW
   * one needs it (see app.js); this cap is the last line of defence. David needs one; old
   * codes leave a few more behind.
   */
  maxSpaces: 10,
  /**
   * Characters of blobs per space. A space is one JSON file rewritten whole,
   * and V8 can't build a string past ~512 M chars: beyond that every save
   * would fail and sync would stop for good. 300 M chars ≈ 225 MB of photos.
   */
  maxSpaceChars: 300_000_000,
  /** All spaces together (they live in memory once opened). */
  maxTotalChars: 500_000_000,
  maxItemsPerSpace: 20_000,
  /** One record. A long note must fit whole; keep it under config.maxSyncBodyBytes (and MAX_BLOB_CHARS in syncEngine.ts). */
  maxBlobChars: 900_000,
  maxPushItems: 500,
  pageSize: 400,
  /**
   * Revisions are milliseconds (Date.now()). One further ahead than this is a
   * broken clock or a forged value: it is refused, and a stored one this far
   * ahead (written before 1.21) no longer beats an honest revision.
   */
  maxRevAheadMs: 365 * 24 * 60 * 60 * 1000,
};

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const TOKEN_RE = /^[a-f0-9]{64}$/;

export class SyncStore {
  constructor(dir, now = () => Date.now()) {
    this.now = now;
    this.dir = join(dir, 'sync');
    /** @type {Map<string, {seq: number, items: Record<string, object>}>} */
    this.cache = new Map();
    /** Reads in progress, so two requests never load two copies of one space. */
    this.loading = new Map();
    this.writes = new Map();
    /**
     * Spaces whose memory copy is ahead of the disk: changes applied with
     * `gen` > `saved`. A push answers OK only once its space is clean, so a
     * retry after a failed write can't be told "done" while the change still
     * lives only in memory (and would vanish on a restart).
     * @type {Map<string, {gen: number, saved: number}>}
     */
    this.state = new Map();
  }

  /** Loads a space; `create` = false returns an empty view without registering a new one. */
  async space(id, create = true) {
    const found = this.cache.get(id) ?? (await this.#load(id));
    if (found) return found;
    if (!create) return { seq: 0, items: {} };
    const existing = (await readdir(this.dir)).filter((f) => f.endsWith('.json')).length;
    // Another request may have opened it while this one was waiting.
    const opened = this.cache.get(id);
    if (opened) return opened;
    if (existing + this.#unsaved() >= LIMITS.maxSpaces) throw httpError(507, 'too many sync spaces');
    const s = { seq: 0, items: {}, chars: 0 };
    this.cache.set(id, s);
    return s;
  }

  /**
   * Reads a space from disk (null when there is no file). Requests that arrive
   * together share one read: with two copies in memory, the changes applied to
   * one would be overwritten by the next save of the other.
   */
  #load(id) {
    let reading = this.loading.get(id);
    if (!reading) {
      reading = (async () => {
        await mkdir(this.dir, { recursive: true, mode: 0o700 });
        let raw;
        try {
          raw = await readFile(this.file(id), 'utf8');
        } catch (e) {
          if (e.code === 'ENOENT') return null;
          throw e;
        }
        let s;
        try {
          s = JSON.parse(raw);
        } catch {
          // Not the client's fault: it must not look like a bad request.
          throw new Error(`damaged sync space ${id.slice(0, 8)}…`);
        }
        s.chars ??= Object.values(s.items).reduce((n, v) => n + (v.blob?.length ?? 0), 0);
        this.cache.set(id, s);
        return s;
      })().finally(() => this.loading.delete(id));
      this.loading.set(id, reading);
    }
    return reading;
  }

  /** Blob characters stored in every space (open ones counted exactly, the rest by file size). */
  async #totalChars() {
    let n = 0;
    for (const s of this.cache.values()) n += s.chars;
    for (const f of await readdir(this.dir).catch(() => [])) {
      if (f.endsWith('.json') && !this.cache.has(f.slice(0, -5))) n += (await stat(join(this.dir, f))).size;
    }
    return n;
  }

  /** Spaces opened in memory that have no file yet. */
  #unsaved() {
    let n = 0;
    for (const s of this.cache.values()) if (!s.seq) n += 1;
    return n;
  }

  file(id) {
    return join(this.dir, `${id}.json`);
  }

  /**
   * Writes the space to disk (temp file flushed with fsync, then renamed) and
   * resolves only once it is there. Writes are serialised per space; each one
   * stores everything applied in memory up to the moment it runs.
   */
  save(id) {
    const st = this.#state(id);
    const prev = this.writes.get(id) ?? Promise.resolve();
    const next = prev.then(async () => {
      const gen = st.gen;
      const tmp = `${this.file(id)}.tmp`;
      const { chars: _chars, ...data } = this.cache.get(id);
      const fh = await open(tmp, 'w', 0o600);
      try {
        await fh.writeFile(JSON.stringify(data));
        await fh.sync();
      } finally {
        await fh.close();
      }
      await rename(tmp, this.file(id));
      st.saved = Math.max(st.saved, gen);
    });
    this.writes.set(
      id,
      next.catch(() => {}),
    );
    return next;
  }

  #state(id) {
    let st = this.state.get(id);
    if (!st) this.state.set(id, (st = { gen: 0, saved: 0 }));
    return st;
  }

  /** True while some change of this space is still only in memory. */
  dirty(id) {
    const st = this.state.get(id);
    return Boolean(st && st.gen > st.saved);
  }

  /**
   * Applies client changes; older revisions lose. Returns the new seq.
   * `out.rejected` lists the keys this server already holds a newer (or the
   * same) revision of: the client must merge them and send them again instead
   * of counting them as uploaded. `out.held` gives the revision held for each of
   * those: the same one means the record is already here (blobs are sealed with a
   * random IV, so a retry never looks identical). `out.invalid` lists revisions
   * too far ahead.
   */
  async push(id, items, out = {}) {
    if (!Array.isArray(items) || items.length > LIMITS.maxPushItems) throw httpError(400, 'invalid items');
    const clean = items.map(sanitize);
    if (clean.some((i) => !i)) throw httpError(400, 'invalid item');
    out.rejected = [];
    out.held = [];
    out.invalid = [];
    if (!clean.length && !this.cache.has(id)) return (await this.space(id, false)).seq;
    const maxRev = this.now() + LIMITS.maxRevAheadMs;
    // Nothing here can be stored (every revision too far ahead): don't open a
    // new space for it, or empty spaces left in memory would use up
    // LIMITS.maxSpaces until the service restarts.
    if (clean.every((i) => i.rev > maxRev) && !(await this.has(id))) {
      out.invalid = clean.map((i) => i.key);
      return (await this.space(id, false)).seq;
    }
    const s = await this.space(id);
    // Read before the loop: nothing may wait between looking at a record and replacing it.
    let total = await this.#totalChars();
    const st = this.#state(id);
    for (const item of clean) {
      if (item.rev > maxRev) {
        out.invalid.push(item.key);
        continue;
      }
      const cur = s.items[item.key];
      if (cur && cur.rev >= item.rev && cur.rev <= maxRev) {
        // Same revision and same content: a retry of what we already hold.
        if (!(cur.rev === item.rev && cur.blob === item.blob && cur.deleted === item.deleted)) {
          out.rejected.push(item.key);
          if (cur.deleted === item.deleted) out.held.push({ key: item.key, rev: cur.rev });
        }
        continue;
      }
      if (!cur && Object.keys(s.items).length >= LIMITS.maxItemsPerSpace) throw httpError(413, 'space full');
      const grow = (item.blob?.length ?? 0) - (cur?.blob?.length ?? 0);
      if (grow > 0 && s.chars + grow > LIMITS.maxSpaceChars) throw httpError(413, 'space full');
      if (grow > 0 && total + grow > LIMITS.maxTotalChars) throw httpError(507, 'server full');
      total += grow;
      s.chars += grow;
      s.seq += 1;
      s.items[item.key] = { ...item, seq: s.seq };
      // Counted one by one: if a later item is refused (space full), the ones
      // before it are already in memory and must still reach the disk.
      st.gen += 1;
    }
    if (out.claim && TOKEN_RE.test(out.claim) && !s.writeHash) {
      s.writeHash = sha256(out.claim);
      st.gen += 1;
    }
    // Also when nothing changed: a retry of a push whose write failed finds its
    // revisions already in memory, and must not hear "OK" until they're on disk.
    if (this.dirty(id)) await this.save(id);
    return s.seq;
  }

  /**
   * Write check for an existing space: 'ok' (token matches), 'missing' (the
   * space has no token yet: written before 1.21) or 'denied'.
   */
  async checkWrite(id, token) {
    const s = await this.space(id, false);
    if (!s.writeHash) return 'missing';
    if (typeof token !== 'string' || !TOKEN_RE.test(token)) return 'denied';
    const a = Buffer.from(sha256(token), 'hex');
    const b = Buffer.from(s.writeHash, 'hex');
    return a.length === b.length && timingSafeEqual(a, b) ? 'ok' : 'denied';
  }

  /** True if this space already exists (opened with data, or saved on disk). */
  async has(id) {
    if (this.cache.get(id)?.seq) return true;
    return stat(this.file(id)).then(
      () => true,
      () => false,
    );
  }

  /** Changes after `since`, oldest first, paginated. */
  async pull(id, since, media = false) {
    // Reading never creates a space (nor counts against the limit).
    const s = await this.space(id, false);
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
      // seq lets a client retry exactly the record it couldn't read.
      items: page.map(([key, v]) => ({ key, rev: v.rev, deleted: v.deleted, blob: v.blob, seq: v.seq })),
    };
  }
}

function sanitize(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const { key, rev, deleted, blob } = raw;
  if (typeof key !== 'string' || !KEY_RE.test(key)) return null;
  if (!Number.isSafeInteger(rev) || rev <= 0) return null;
  const okBlob = typeof blob === 'string' && blob && blob.length <= LIMITS.maxBlobChars && /^[A-Za-z0-9+/=]+$/.test(blob);
  // A tombstone may carry its encrypted proof (small); older clients send none.
  if (deleted === true) {
    if (blob == null) return { key, rev, deleted: true, blob: null };
    return okBlob && blob.length <= 4096 ? { key, rev, deleted: true, blob } : null;
  }
  if (!okBlob) return null;
  return { key, rev, deleted: false, blob };
}

export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}
