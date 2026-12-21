import { link, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { gunzipSync, gzip } from 'node:zlib';

const gzipAsync = promisify(gzip);
import { SPACE_RE, LIMITS } from './sync.js';

/**
 * Daily copies of everything the server keeps (password vault, encrypted
 * notes, devices, push keys), made by this service itself: no cron, no timer.
 * A copy is taken when the service starts and after the first write of each
 * day, into BACKUP_DIR/YYYY-MM-DD/ (outside DATA_DIR on the VPS, so deleting
 * the data folder by mistake does not take the copies with it).
 *
 * The copies are as unreadable as the live data (notes stay end-to-end
 * encrypted), so the app can list them and pull an old copy of its own space
 * to bring back notes that were deleted everywhere.
 *
 * Disk use is kept small on purpose (David's VPS is tight on space):
 * - ONE copy only (David's decision): each day's copy replaces the previous one;
 * - every file is gzip-compressed;
 * - a file that hasn't changed since the previous copy is a hard link to it
 *   (no extra space), so an idle day costs nothing;
 * - if the copies together pass maxBytes, older ones go (the newest stays).
 */
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Files at the top of DATA_DIR worth keeping (the rest is transient). */
const KEEP_FILES = /^(auth\.json(\.bak)?|devices\.json|vapid\.json)$/;

export class Backups {
  /**
   * @param {string} dataDir live data
   * @param {string[]} dirs where copies go, first writable one wins
   * @param {{ keep?: number, maxBytes?: number, now?: () => number, log?: (msg: string) => void }} [opts]
   */
  constructor(dataDir, dirs, { keep = 1, maxBytes = 300 * 1024 * 1024, now = () => Date.now(), log = console.warn } = {}) {
    this.dataDir = dataDir;
    this.dirs = dirs;
    this.keep = Math.max(1, keep);
    this.maxBytes = maxBytes;
    this.now = now;
    this.log = log;
    /** @type {string | null} folder in use, once one worked */
    this.dir = null;
    this.lastDay = null;
    this.running = null;
    /** @type {{ day: string, space: string, data: object, at: number } | null} last copy opened for a restore */
    this.opened = null;
  }

  today() {
    // Local calendar day (TZ is Europe/Madrid on the VPS).
    const d = new Date(this.now());
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /** Takes today's copy if there isn't one yet. Never throws: a failed copy must not break saving. */
  maybe() {
    const day = this.today();
    if (this.lastDay === day) return this.running ?? Promise.resolve();
    if (this.running) return this.running;
    this.running = this.#snapshotOrClean(day)
      .then(() => {
        this.lastDay = day;
      })
      .catch((e) => this.log(`[backup] no se pudo hacer la copia: ${e.message}`))
      .finally(() => {
        this.running = null;
      });
    return this.running;
  }

  async #target() {
    if (this.dir) return this.dir;
    for (const dir of this.dirs) {
      try {
        await mkdir(dir, { recursive: true, mode: 0o700 });
        // Writable? (systemd may show the folder read-only.)
        const probe = join(dir, '.probe');
        await mkdir(probe, { recursive: true });
        await rm(probe, { recursive: true, force: true });
        this.dir = dir;
        return dir;
      } catch {
        /* next */
      }
    }
    throw new Error('ninguna carpeta de copias es escribible');
  }

  /** A copy that fails half-way leaves nothing behind (the previous copy stays as it was). */
  async #snapshotOrClean(day) {
    try {
      await this.#snapshot(day);
    } catch (e) {
      if (this.dir) await rm(join(this.dir, `.${day}.tmp`), { recursive: true, force: true }).catch(() => {});
      throw e;
    }
  }

  async #snapshot(day) {
    const root = await this.#target();
    const final = join(root, day);
    if (await exists(final)) return void (await this.#prune(root));
    const tmp = join(root, `.${day}.tmp`);
    await rm(tmp, { recursive: true, force: true });
    await mkdir(join(tmp, 'sync'), { recursive: true, mode: 0o700 });
    const prev = (await this.days())[0];
    const prevManifest = prev ? await readManifest(join(root, prev)) : {};
    const manifest = {};
    const sources = [];
    // A folder that can't be read (other than "doesn't exist yet") aborts the
    // copy: a copy missing files must never replace the last complete one.
    for (const f of await readdirStrict(this.dataDir)) if (KEEP_FILES.test(f)) sources.push(f);
    for (const f of await readdirStrict(join(this.dataDir, 'sync')))
      if (/^[a-f0-9]{64}\.json$/.test(f)) sources.push(`sync/${f}`);
    for (const rel of sources) {
      const src = join(this.dataDir, rel);
      let st;
      try {
        st = await stat(src);
      } catch (e) {
        // Removed between listing and copying (a space deleted on purpose): fine.
        if (e?.code === 'ENOENT') continue;
        throw e;
      }
      if (!st.isFile()) continue;
      const sig = `${st.size}:${Math.floor(st.mtimeMs)}`;
      const out = `${rel}.gz`;
      manifest[rel] = sig;
      // Unchanged since the previous copy: share its file (hard link, no extra space).
      if (prev && prevManifest[rel] === sig) {
        try {
          await link(join(root, prev, out), join(tmp, out));
          continue;
        } catch {
          /* copy it instead */
        }
      }
      // Read once, checked, then compressed: a file cut short (a write caught
      // halfway, a disk error) aborts the copy instead of becoming the only one.
      const raw = await readFile(src);
      if (raw.length !== st.size && (await stat(src)).mtimeMs === st.mtimeMs) throw new Error(`lectura incompleta de ${rel}`);
      if (rel.endsWith('.json') && !looksWholeJson(raw)) throw new Error(`${rel} no está completo`);
      await writeFile(join(tmp, out), await gzipAsync(raw, { level: 6 }), { mode: 0o600 });
    }
    if (!sources.length) return void (await rm(tmp, { recursive: true, force: true }));
    await writeFile(join(tmp, 'manifest.json'), JSON.stringify(manifest), { mode: 0o600 });
    await rename(tmp, final);
    await this.#prune(root);
  }

  async #prune(root) {
    const days = await this.days();
    // An older copy is only dropped once a newer one holds every file it had
    // (a space or the password missing from today's copy keeps yesterday's).
    const newest = days[0] ? await readManifest(join(root, days[0])) : {};
    const covered = async (d) => Object.keys(await readManifest(join(root, d))).every((rel) => rel in newest);
    for (const d of days.slice(this.keep)) {
      // …for a week at most: after that the missing file was removed on purpose.
      if (!(await covered(d)) && this.now() - Date.parse(`${d}T00:00:00Z`) < 7 * 24 * 3600_000) {
        this.log(`[backup] se conserva la copia ${d}: la nueva no tiene todos sus archivos`);
        continue;
      }
      await rm(join(root, d), { recursive: true, force: true });
    }
    // Size cap: drop the oldest until under it (the newest is always kept).
    let kept = days.slice(0, this.keep);
    while (kept.length > 1 && (await diskUse(root, kept)) > this.maxBytes) {
      await rm(join(root, kept.at(-1)), { recursive: true, force: true });
      kept = kept.slice(0, -1);
    }
    // Leftovers of an interrupted copy.
    for (const f of await readdir(root).catch(() => [])) if (/^\..*\.tmp$/.test(f)) await rm(join(root, f), { recursive: true, force: true });
  }

  /** Copy folders, newest first. */
  async days() {
    const root = this.dir ?? (await this.#target().catch(() => null));
    if (!root) return [];
    return (await readdir(root).catch(() => [])).filter((d) => DAY_RE.test(d)).sort().reverse();
  }

  /** What Ajustes shows: when the last copy was taken and how many there are. */
  async status() {
    const days = await this.days();
    let lastAt = null;
    if (days[0]) lastAt = (await stat(join(this.dir, days[0])).catch(() => null))?.mtimeMs ?? null;
    const bytes = days.length ? await diskUse(this.dir, days) : 0;
    return { count: days.length, keep: this.keep, bytes, last: days[0] ?? null, lastAt };
  }

  /** Days whose copy holds this sync space (knowing the space id is the key). */
  async daysFor(space) {
    if (!SPACE_RE.test(space)) return [];
    const out = [];
    for (const d of await this.days()) {
      const base = join(this.dir, d, 'sync', `${space}.json`);
      if ((await exists(`${base}.gz`)) || (await exists(base))) out.push(d);
    }
    return out;
  }

  /** One page of an old copy of a space, in the same shape as a sync pull. */
  async pull(space, day, since = 0) {
    if (!SPACE_RE.test(space) || !DAY_RE.test(day)) return null;
    let s = this.opened?.day === day && this.opened.space === space ? this.opened.data : null;
    if (!s) {
      const root = this.dir ?? (await this.#target().catch(() => null));
      if (!root) return null;
      const base = join(root, day, 'sync', `${space}.json`);
      try {
        s = JSON.parse(gunzipSync(await readFile(`${base}.gz`)).toString('utf8'));
      } catch {
        try {
          // Copies made before 1.9.1 weren't compressed.
          s = JSON.parse(await readFile(base, 'utf8'));
        } catch {
          return null;
        }
      }
    }
    // Keep only the last one opened, for a few minutes (a restore pages through it).
    this.opened = { day, space, data: s, at: this.now() };
    clearTimeout(this.forget);
    this.forget = setTimeout(() => (this.opened = null), 5 * 60_000);
    this.forget.unref?.();
    const all = Object.entries(s.items ?? {})
      .filter(([, v]) => v.seq > since && !v.deleted && v.blob)
      .sort((a, b) => a[1].seq - b[1].seq);
    const page = [];
    let bytes = 0;
    for (const entry of all) {
      const size = (entry[1].blob?.length ?? 0) + 128;
      if (page.length && (page.length === LIMITS.pageSize || bytes + size > 1_000_000)) break;
      page.push(entry);
      bytes += size;
    }
    return {
      seq: page.at(-1)?.[1].seq ?? since,
      more: page.length < all.length,
      items: page.map(([key, v]) => ({ key, rev: v.rev, deleted: false, blob: v.blob })),
    };
  }
}

/** Lists a folder; a missing folder is empty, any other error is thrown. */
async function readdirStrict(dir) {
  try {
    return await readdir(dir);
  } catch (e) {
    if (e?.code === 'ENOENT') return [];
    throw e;
  }
}

/** Cheap check that a JSON object file is whole: starts with { and ends with }. */
function looksWholeJson(buf) {
  let a = 0;
  let b = buf.length - 1;
  while (a <= b && buf[a] <= 32) a++;
  while (b >= a && buf[b] <= 32) b--;
  return b > a && buf[a] === 0x7b && buf[b] === 0x7d;
}

async function readManifest(dir) {
  try {
    return JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
  } catch {
    return {};
  }
}

/** Bytes on disk of these copy folders, counting each hard-linked file once. */
async function diskUse(root, days) {
  const seen = new Set();
  let n = 0;
  const walk = async (dir) => {
    for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const p = join(dir, e.name);
      if (e.isDirectory()) await walk(p);
      else {
        const st = await stat(p).catch(() => null);
        if (!st || seen.has(st.ino)) continue;
        seen.add(st.ino);
        n += st.size;
      }
    }
  };
  for (const d of days) await walk(join(root, d));
  return n;
}

async function exists(p) {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}
