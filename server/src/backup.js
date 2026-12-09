import { constants } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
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
 */
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Files at the top of DATA_DIR worth keeping (the rest is transient). */
const KEEP_FILES = /^(auth\.json(\.bak)?|devices\.json|vapid\.json)$/;

export class Backups {
  /**
   * @param {string} dataDir live data
   * @param {string[]} dirs where copies go, first writable one wins
   * @param {{ keep?: number, now?: () => number, log?: (msg: string) => void }} [opts]
   */
  constructor(dataDir, dirs, { keep = 14, now = () => Date.now(), log = console.warn } = {}) {
    this.dataDir = dataDir;
    this.dirs = dirs;
    this.keep = keep;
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
    this.running = this.#snapshot(day)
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

  async #snapshot(day) {
    const root = await this.#target();
    const final = join(root, day);
    if (await exists(final)) return;
    const tmp = join(root, `.${day}.tmp`);
    await rm(tmp, { recursive: true, force: true });
    await mkdir(join(tmp, 'sync'), { recursive: true, mode: 0o700 });
    let files = 0;
    for (const f of await readdir(this.dataDir).catch(() => [])) {
      if (KEEP_FILES.test(f)) (await copyFile(join(this.dataDir, f), join(tmp, f), constants.COPYFILE_FICLONE), files++);
    }
    for (const f of await readdir(join(this.dataDir, 'sync')).catch(() => [])) {
      if (/^[a-f0-9]{64}\.json$/.test(f))
        (await copyFile(join(this.dataDir, 'sync', f), join(tmp, 'sync', f), constants.COPYFILE_FICLONE), files++);
    }
    if (!files) return void (await rm(tmp, { recursive: true, force: true }));
    await rename(tmp, final);
    await this.#prune(root);
  }

  async #prune(root) {
    const days = (await this.days()).slice(this.keep);
    for (const d of days) await rm(join(root, d), { recursive: true, force: true });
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
    return { count: days.length, last: days[0] ?? null, lastAt };
  }

  /** Days whose copy holds this sync space (knowing the space id is the key). */
  async daysFor(space) {
    if (!SPACE_RE.test(space)) return [];
    const out = [];
    for (const d of await this.days()) if (await exists(join(this.dir, d, 'sync', `${space}.json`))) out.push(d);
    return out;
  }

  /** One page of an old copy of a space, in the same shape as a sync pull. */
  async pull(space, day, since = 0) {
    if (!SPACE_RE.test(space) || !DAY_RE.test(day)) return null;
    let s = this.opened?.day === day && this.opened.space === space ? this.opened.data : null;
    if (!s) {
      const root = this.dir ?? (await this.#target().catch(() => null));
      if (!root) return null;
      try {
        s = JSON.parse(await readFile(join(root, day, 'sync', `${space}.json`), 'utf8'));
      } catch {
        return null;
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

async function exists(p) {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}
