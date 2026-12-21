import type { AssetPart, Attachment } from '@/core/media';
import Dexie, { liveQuery } from 'dexie';
import type { Label, Note } from '@/core/note';
import { newId } from '@/core/id';
import { deepEqual, mergeNote } from '@/core/noteMerge';
import { NotesDatabase, type NoteVersion, type SyncKey } from './db';

export type { NoteVersion } from './db';

export interface Snapshot {
  notes: Note[];
  labels: Label[];
}

export interface BackupFile extends Snapshot {
  app: 'cookyecatnotes';
  version: 1 | 2;
  mediaParts?: AssetPart[];
  exportedAt: number;
}

/**
 * Storage boundary. The UI only talks to this interface, so a remote/sync
 * implementation can be added later without touching features.
 */
export interface NotesRepository {
  subscribe(listener: (snapshot: Snapshot) => void): () => void;
  /**
   * Saves notes. `expected` is what the caller believed was stored for each
   * note; if storage changed meanwhile (a sync landed), the two versions are
   * merged instead of overwritten.
   */
  putNotes(notes: Note[], parts?: AssetPart[], expected?: ReadonlyMap<string, Note>): Promise<void>;
  watchAsset(media: Attachment, listener: (blob: Blob | null) => void): () => void;
  readAsset(media: Attachment): Promise<Blob | null>;
  deleteNotes(ids: string[]): Promise<void>;
  /** Re-saves notes from the crash journal unless storage already has a newer version. */
  recover(notes: Note[]): Promise<void>;
  putLabel(label: Label): Promise<void>;
  deleteLabel(id: string): Promise<void>;
  exportAll(): Promise<BackupFile>;
  /** Adds what the backup has and this device lacks (or has older). Returns how many notes were written. */
  importAll(backup: BackupFile): Promise<number>;
  /** How many notes are stored on this device. */
  countNotes(): Promise<number>;
  /** Notes other devices deleted in the last 30 days (still recoverable here). */
  countGraveyard(): Promise<number>;
  /** Brings those notes back (to the trash if they were there). Returns how many. */
  restoreGraveyard(): Promise<number>;
  /** Earlier versions of a note kept on this device, newest first. */
  listVersions(noteId: string): Promise<NoteVersion[]>;
  /** Keeps the note's current words as a version right now (before a restore, so it can be undone). */
  saveVersion(note: Note): Promise<void>;
}

/** One record as exchanged with the sync server (before encryption). */
export interface SyncChange {
  key: SyncKey;
  rev: number;
  /** Current record, or null when deleted. */
  data: Note | Label | AssetPart | null;
}

/**
 * Change feed used by the sync engine. Local writes are recorded in an
 * outbox in the same transaction, so nothing is lost if the app closes.
 */
export interface SyncAdapter {
  pendingChanges(limit: number): Promise<SyncChange[]>;
  /** Removes outbox entries that were uploaded (unless rewritten meanwhile). */
  ackChanges(changes: SyncChange[]): Promise<void>;
  /**
   * Applies server changes; stale ones are skipped. A note with local changes
   * not uploaded yet is merged with the remote version, never overwritten.
   */
  applyRemote(changes: SyncChange[]): Promise<void>;
  /**
   * The server holds a deletion this device can't verify (not sealed with the
   * sync code): keep our copy and queue it with a revision that beats it.
   */
  outbid(items: { key: SyncKey; rev: number }[]): Promise<void>;
  /** Queues every existing record, e.g. when a device joins a sync space. */
  markAllChanged(): Promise<void>;
  /** Local changes not uploaded yet. */
  pendingCount(): Promise<number>;
  /** True when this device holds nothing at all (fresh or wiped storage). */
  isEmpty(): Promise<boolean>;
  onLocalChange(listener: () => void): () => void;
}

/** Above this many changed notes, reading the whole table in one go is faster than fetching them one by one. */
const BULK_READ_FROM = 200;
/** A revision further ahead than this is a broken clock or forged (same limit as the server). */
const MAX_REV_AHEAD_MS = 365 * 24 * 60 * 60 * 1000;
/** Notes deleted from another device stay recoverable this long. */
const GRAVEYARD_MS = 30 * 24 * 60 * 60 * 1000;

/** A new version is kept only when the note was last copied longer ago than this (one per editing session). */
export const VERSION_EVERY_MS = 10 * 60 * 1000;
/** Versions kept per note, and for how long. */
export const VERSIONS_PER_NOTE = 50;
const VERSIONS_MS = 90 * 24 * 60 * 60 * 1000;

function sameWords(a: Note, b: Note): boolean {
  return a.title === b.title && a.text === b.text && deepEqual(a.doc, b.doc);
}

function worthKeeping(note: Note): boolean {
  return !note.shop && (note.title.trim() !== '' || note.text.trim() !== '');
}

/** Next revision for a record: after the last known one, unless that one is absurdly far ahead. */
function nextRev(known: number, now: number): number {
  return known > now + MAX_REV_AHEAD_MS ? now : Math.max(now, known + 1);
}

export class DexieNotesRepository implements NotesRepository, SyncAdapter {
  private readonly listeners = new Set<() => void>();

  constructor(private readonly db: NotesDatabase = new NotesDatabase()) {}

  /** Records local changes; must run inside a transaction that includes outbox + revs. */
  private async track(keys: SyncKey[]): Promise<void> {
    if (!keys.length) return;
    const known = await this.db.revs.bulkGet(keys);
    const now = Date.now();
    const entries = keys.map((key, i) => ({ key, rev: nextRev(known[i]?.rev ?? 0, now) }));
    await this.db.revs.bulkPut(entries);
    await this.db.outbox.bulkPut(entries);
  }

  private changed(): void {
    queueMicrotask(() => this.listeners.forEach((l) => l()));
  }

  private get tables() {
    return [
      this.db.notes,
      this.db.labels,
      this.db.mediaParts,
      this.db.outbox,
      this.db.revs,
      this.db.bases,
      this.db.graveyard,
      this.db.versions,
    ];
  }

  private tx<T>(fn: () => Promise<T>): Promise<T> {
    return this.db.transaction('rw', this.tables, fn).then((r) => {
      this.changed();
      return r;
    });
  }

  /**
   * Keeps what each note said before it is overwritten, at most once per
   * editing session (see VERSION_EVERY_MS). Must run inside a transaction
   * that includes `versions`.
   */
  private async keepVersions(changes: { before: Note; after: Note | null }[], force = false): Promise<void> {
    const now = Date.now();
    const kept = new Set<string>();
    for (const { before, after } of changes) {
      if (!worthKeeping(before) || (after && sameWords(before, after)) || kept.has(before.id)) continue;
      // A fresh collection each time: Dexie collections are changed in place by last().
      const range = () => this.versionsOf(before.id);
      const last = await range().last();
      if (last && sameWords(before, last as unknown as Note)) continue;
      if (!force && last && now - last.at < VERSION_EVERY_MS) continue;
      kept.add(before.id);
      await this.db.versions.add({
        noteId: before.id,
        at: Math.max(now, (last?.at ?? 0) + 1),
        editedAt: before.editedAt ?? before.updatedAt,
        title: before.title,
        doc: before.doc,
        text: before.text,
      });
      const ids = await range().primaryKeys();
      if (ids.length > VERSIONS_PER_NOTE) await this.db.versions.bulkDelete(ids.slice(0, ids.length - VERSIONS_PER_NOTE));
    }
    if (kept.size) await this.db.versions.where('at').below(now - VERSIONS_MS).delete();
  }

  private versionsOf(noteId: string) {
    return this.db.versions.where('[noteId+at]').between([noteId, Dexie.minKey], [noteId, Dexie.maxKey]);
  }

  async listVersions(noteId: string): Promise<NoteVersion[]> {
    const list = await this.versionsOf(noteId).toArray();
    return list.reverse();
  }

  saveVersion(note: Note): Promise<void> {
    return this.db.transaction('rw', this.db.versions, () => this.keepVersions([{ before: note, after: null }], true));
  }

  /**
   * Live view of the stores. Only the notes whose `updatedAt` changed are read
   * from IndexedDB; every other note keeps the very same object it had in the
   * previous snapshot. That keeps each save O(changes) instead of O(notes),
   * and lets the UI skip every card that did not change by reference.
   */
  subscribe(listener: (snapshot: Snapshot) => void): () => void {
    const known = new Map<string, Note>();
    const sub = liveQuery(async () => {
      const [ids, stamps, total, labels] = await Promise.all([
        this.db.notes.orderBy('updatedAt').primaryKeys(),
        this.db.notes.orderBy('updatedAt').keys(),
        this.db.notes.count(),
        this.db.labels.orderBy('name').toArray(),
      ]);
      // A note without an `updatedAt` is not in that index: read everything this once.
      const complete = ids.length === total;
      const fresh = new Map<string, Note>();
      if (complete) {
        const changed = ids.filter((id, i) => known.get(id as string)?.updatedAt !== stamps[i]);
        if (changed.length > BULK_READ_FROM) {
          // First load, a big sync or a restore: one cursor sweep beats thousands of single reads.
          const wanted = new Set<string>(changed as string[]);
          (await this.db.notes.toArray()).forEach((n) => wanted.has(n.id) && fresh.set(n.id, n));
        } else {
          const read = await this.db.notes.bulkGet(changed);
          read.forEach((n, i) => n && fresh.set(changed[i] as string, n));
        }
      } else {
        (await this.db.notes.toArray()).forEach((n) => fresh.set(n.id, n));
      }
      const notes: Note[] = [];
      const next = new Map<string, Note>();
      const source = complete ? ids : [...fresh.keys()];
      for (const id of source) {
        const note = fresh.get(id as string) ?? known.get(id as string);
        if (!note) continue;
        notes.push(note);
        next.set(note.id, note);
      }
      known.clear();
      next.forEach((n, id) => known.set(id, n));
      return { notes, labels };
    }).subscribe({ next: listener, error: (e) => console.error('[repository]', e) });
    return () => sub.unsubscribe();
  }

  putNotes(notes: Note[], parts: AssetPart[] = [], expected?: ReadonlyMap<string, Note>): Promise<void> {
    return this.tx(async () => {
      const old = await this.db.notes.bulkGet(notes.map((n) => n.id));
      const extra: Note[] = [];
      const now = Date.now();
      const toWrite = notes.map((note, i) => {
        const current = old[i];
        const believed = expected?.get(note.id);
        if (!current || !believed || deepEqual(current, believed)) return note;
        // Storage moved on underneath us (sync): merge, don't overwrite.
        const { merged, conflict } = mergeNote(believed, note, current, { conflictId: newId(), now });
        if (conflict) extra.push(conflict);
        return merged;
      });
      const written = [...toWrite, ...extra];
      await this.keepVersions(toWrite.flatMap((after, i) => (old[i] ? [{ before: old[i]!, after }] : [])));
      await this.db.notes.bulkPut(written);
      if (parts.length) await this.db.mediaParts.bulkPut(parts);
      await this.track([...written.map((n) => `n:${n.id}` as const), ...parts.map((p) => `m:${p.id}` as const)]);
      const attached = new Set(written.flatMap((n) => n.media?.map((m) => m.id) ?? []));
      await this.cleanAssets(old.flatMap((n) => n?.media?.filter((m) => !attached.has(m.id)) ?? []));
    });
  }

  deleteNotes(ids: string[]): Promise<void> {
    return this.tx(async () => {
      const removed = await this.db.notes.bulkGet(ids);
      await this.db.notes.bulkDelete(ids);
      // Deleted for good means its old versions go too.
      for (const id of ids) await this.versionsOf(id).delete();
      await this.cleanAssets(removed.flatMap((n) => n?.media ?? []));
      await this.track(ids.map((id) => `n:${id}` as const));
    });
  }

  recover(notes: Note[]): Promise<void> {
    return this.tx(async () => {
      const current = await this.db.notes.bulkGet(notes.map((n) => n.id));
      const newer: Note[] = [];
      for (const [i, n] of notes.entries()) {
        const stored = current[i];
        if (stored && stored.updatedAt >= n.updatedAt) continue;
        newer.push(await this.withCompleteMedia(n, stored));
      }
      if (!newer.length) return;
      await this.db.notes.bulkPut(newer);
      await this.track(newer.map((n) => `n:${n.id}` as const));
    });
  }

  /**
   * A journaled note may point at a photo or recording whose pieces never
   * reached IndexedDB (the app was killed while attaching it). That one is
   * left out, and whatever the stored note had in its place is kept, so the
   * note never ends up with a broken attachment or loses the previous one.
   */
  private async withCompleteMedia(note: Note, stored: Note | undefined): Promise<Note> {
    if (!note.media?.length) return note;
    const complete: Attachment[] = [];
    let dropped = false;
    for (const m of note.media) {
      const count = await this.db.mediaParts.where('assetId').equals(m.id).count();
      if (count >= m.parts) complete.push(m);
      else dropped = true;
    }
    if (!dropped) return note;
    const kept = new Set(complete.map((m) => m.id));
    const back = (stored?.media ?? []).filter((m) => !kept.has(m.id));
    return { ...note, media: [...complete, ...back] };
  }

  private async cleanAssets(candidates: Attachment[]): Promise<void> {
    if (!candidates.length) return;
    const ids = new Set(candidates.map((m) => m.id));
    await this.db.notes.each((n) => {
      n.media?.forEach((m) => ids.delete(m.id));
    });
    const orphans = await this.db.mediaParts
      .where('assetId')
      .anyOf([...ids])
      .primaryKeys();
    if (!orphans.length) return;
    await this.db.mediaParts.bulkDelete(orphans);
    await this.track(orphans.map((id) => `m:${id}` as const));
  }

  async readAsset(media: Attachment): Promise<Blob | null> {
    const parts = await this.db.mediaParts.where('assetId').equals(media.id).sortBy('index');
    if (!parts.length || parts.length !== media.parts) return null;
    return new Blob(
      parts.map((p) => Uint8Array.from(atob(p.data), (c) => c.charCodeAt(0))),
      { type: media.mime },
    );
  }

  watchAsset(media: Attachment, listener: (blob: Blob | null) => void): () => void {
    const sub = liveQuery(() => this.readAsset(media)).subscribe({ next: listener, error: () => listener(null) });
    return () => sub.unsubscribe();
  }

  putLabel(label: Label): Promise<void> {
    return this.tx(async () => {
      await this.db.labels.put(label);
      await this.track([`l:${label.id}`]);
    });
  }

  deleteLabel(id: string): Promise<void> {
    return this.tx(async () => {
      await this.db.labels.delete(id);
      const touched: SyncKey[] = [];
      await this.db.notes
        .where('labels')
        .equals(id)
        .modify((n) => {
          n.labels = n.labels.filter((l) => l !== id);
          n.updatedAt = Math.max(Date.now(), n.updatedAt + 1);
          touched.push(`n:${n.id}`);
        });
      await this.track([`l:${id}`, ...touched]);
    });
  }

  // --- SyncAdapter -------------------------------------------------------

  onLocalChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async pendingChanges(limit: number): Promise<SyncChange[]> {
    const entries = await this.db.outbox.limit(limit).toArray();
    return Promise.all(
      entries.map(async ({ key, rev }) => {
        const id = key.slice(2);
        const data = await this.table(key).get(id);
        return { key, rev, data: data ?? null };
      }),
    );
  }

  async ackChanges(changes: SyncChange[]): Promise<void> {
    await this.db.transaction('rw', [this.db.outbox, this.db.bases], async () => {
      const current = await this.db.outbox.bulkGet(changes.map((c) => c.key));
      const done = changes.filter((c, i) => current[i]?.rev === c.rev).map((c) => c.key);
      await this.db.outbox.bulkDelete(done);
      // What the server now holds is the base for future merges.
      const notes = changes.filter((c) => c.key.startsWith('n:'));
      const known = await this.db.bases.bulkGet(notes.map((c) => c.key));
      await this.db.bases.bulkPut(
        notes
          .filter((c, i) => c.rev > (known[i]?.rev ?? 0))
          .map((c) => ({ key: c.key, rev: c.rev, data: (c.data as Note | null) ?? null })),
      );
    });
  }

  private table(key: SyncKey) {
    if (key.startsWith('m:')) return this.db.mediaParts;
    return key.startsWith('n:') ? this.db.notes : this.db.labels;
  }

  async applyRemote(changes: SyncChange[]): Promise<void> {
    if (!changes.length) return;
    await this.db.transaction('rw', this.tables, async () => {
      const keys = changes.map((c) => c.key);
      const [known, bases, pending] = await Promise.all([
        this.db.revs.bulkGet(keys),
        this.db.bases.bulkGet(keys),
        this.db.outbox.bulkGet(keys),
      ]);
      const conflicts: Note[] = [];
      const relabeled: SyncKey[] = [];
      for (const [i, c] of changes.entries()) {
        const id = c.key.slice(2);
        const knownRev = known[i]?.rev ?? 0;
        const base = bases[i];
        const isNote = c.key.startsWith('n:');
        const localPending = Boolean(pending[i]);
        // Already seen (our own upload echoed back, or an older server version).
        if (base ? c.rev <= base.rev : c.rev <= knownRev && !(isNote && localPending)) continue;
        if (isNote) await this.db.bases.put({ key: c.key, rev: c.rev, data: (c.data as Note | null) ?? null });

        if (isNote && localPending) {
          const local = await this.db.notes.get(id);
          const remote = c.data as Note | null;
          // Edited here, deleted there (or the other way round): keep the note.
          if (local && remote) {
            if (deepEqual(local, remote)) {
              await this.db.outbox.delete(c.key);
              await this.db.revs.put({ key: c.key, rev: Math.max(c.rev, knownRev) });
              continue;
            }
            const { merged, conflict } = mergeNote(base?.data ?? null, local, remote, {
              conflictId: newId(),
              now: Date.now(),
            });
            await this.keepVersions([{ before: local, after: merged }]);
            await this.db.notes.put(merged);
            if (conflict) conflicts.push(conflict);
          } else if (!local && remote) {
            await this.db.notes.put(remote);
            await this.db.outbox.delete(c.key);
            await this.db.revs.put({ key: c.key, rev: Math.max(c.rev, knownRev) });
            continue;
          } else if (!local) {
            await this.db.outbox.delete(c.key);
            continue;
          }
          // Our merged/kept version must beat the remote one on the server.
          const rev = nextRev(Math.max(c.rev, knownRev), Date.now());
          await this.db.revs.put({ key: c.key, rev });
          await this.db.outbox.put({ key: c.key, rev });
          continue;
        }

        const table = this.table(c.key);
        if (c.data && c.key.startsWith('l:')) {
          // Label names are unique here: two devices that created the same
          // label offline must not jam sync for good (a ConstraintError would
          // abort every pull). The remote id wins; local notes follow it.
          const label = { ...(c.data as Label), id };
          const twin = await this.db.labels.where('name').equals(label.name).first();
          if (twin && twin.id !== id) {
            const touched: SyncKey[] = [];
            await this.db.notes
              .where('labels')
              .equals(twin.id)
              .modify((n) => {
                n.labels = [...new Set(n.labels.map((l) => (l === twin.id ? id : l)))];
                n.updatedAt = Math.max(Date.now(), n.updatedAt + 1);
                touched.push(`n:${n.id}`);
              });
            await this.db.labels.delete(twin.id);
            relabeled.push(`l:${twin.id}`, ...touched);
          }
          await this.db.labels.put(label);
        } else if (c.data) {
          if (isNote) {
            const local = await this.db.notes.get(id);
            if (local) await this.keepVersions([{ before: local, after: c.data as Note }]);
          }
          await (table as typeof this.db.notes).put({ ...(c.data as Note), id });
        }
        else {
          if (isNote) {
            const local = await this.db.notes.get(id);
            if (local) await this.db.graveyard.put({ id, note: local, deletedAt: Date.now() });
          }
          await table.delete(id);
        }
        await this.db.revs.put({ key: c.key, rev: Math.max(c.rev, knownRev) });
        // A remote revision newer than our pending one wins: drop the stale upload.
        await this.db.outbox.delete(c.key);
      }
      if (conflicts.length) {
        await this.db.notes.bulkPut(conflicts);
        await this.track(conflicts.map((n) => `n:${n.id}` as const));
      }
      await this.track(relabeled);
      await this.db.graveyard.where('deletedAt').below(Date.now() - GRAVEYARD_MS).delete();
    });
  }

  async outbid(items: { key: SyncKey; rev: number }[]): Promise<void> {
    if (!items.length) return;
    await this.tx(async () => {
      const now = Date.now();
      for (const { key, rev } of items) {
        if (!(await this.table(key).get(key.slice(2)))) continue;
        const known = (await this.db.revs.get(key))?.rev ?? 0;
        const next = nextRev(Math.max(rev, known), now);
        await this.db.revs.put({ key, rev: next });
        await this.db.outbox.put({ key, rev: next });
      }
    });
  }

  countGraveyard(): Promise<number> {
    return this.db.graveyard.where('deletedAt').aboveOrEqual(Date.now() - GRAVEYARD_MS).count();
  }

  async restoreGraveyard(): Promise<number> {
    const graves = await this.db.graveyard.where('deletedAt').aboveOrEqual(Date.now() - GRAVEYARD_MS).toArray();
    if (!graves.length) return 0;
    const now = Date.now();
    // A note that was in the trash goes back to the trash, with a fresh 30 days.
    const notes = graves.map(({ note }) => ({
      ...note,
      trashedAt: note.trashedAt === null ? null : now,
      updatedAt: Math.max(now, note.updatedAt + 1),
    }));
    const n = await this.importAll({ app: 'cookyecatnotes', version: 2, exportedAt: now, notes, labels: [] });
    await this.db.graveyard.bulkDelete(graves.map((g) => g.id));
    return n;
  }

  async markAllChanged(): Promise<void> {
    await this.tx(async () => {
      const [notes, labels, parts] = await Promise.all([
        this.db.notes.toCollection().primaryKeys(),
        this.db.labels.toCollection().primaryKeys(),
        this.db.mediaParts.toCollection().primaryKeys(),
      ]);
      const keys: SyncKey[] = [
        ...notes.map((id) => `n:${id}` as const),
        ...labels.map((id) => `l:${id}` as const),
        ...parts.map((id) => `m:${id}` as const),
      ];
      // Keep each record's revision: joining must never make old copies look newer
      // than what other devices already uploaded.
      const known = await this.db.revs.bulkGet(keys);
      const now = Date.now();
      const entries = keys.map((key, i) => ({ key, rev: known[i]?.rev ?? now }));
      await this.db.revs.bulkPut(entries);
      await this.db.outbox.bulkPut(entries);
    });
  }

  pendingCount(): Promise<number> {
    return this.db.outbox.count();
  }

  async isEmpty(): Promise<boolean> {
    return (await this.db.revs.count()) === 0 && (await this.db.notes.count()) === 0;
  }

  countNotes(): Promise<number> {
    return this.db.notes.count();
  }

  async exportAll(): Promise<BackupFile> {
    return this.db.transaction('r', [this.db.notes, this.db.labels, this.db.mediaParts], async () => ({
      app: 'cookyecatnotes' as const,
      version: 2 as const,
      exportedAt: Date.now(),
      notes: await this.db.notes.toArray(),
      labels: await this.db.labels.toArray(),
      mediaParts: await this.db.mediaParts.toArray(),
    }));
  }

  async importAll(backup: BackupFile): Promise<number> {
    if (backup.app !== 'cookyecatnotes' || ![1, 2].includes(backup.version) || !Array.isArray(backup.notes))
      throw new Error('invalid-backup');
    return this.tx(async () => {
      // Photos and voice: only the pieces this device lacks (no re-upload of the rest).
      const incoming = backup.mediaParts ?? [];
      const haveParts = await this.db.mediaParts.bulkGet(incoming.map((p) => p.id));
      const parts = incoming.filter((_, i) => !haveParts[i]);
      if (parts.length) await this.db.mediaParts.bulkPut(parts);
      // Labels: names are unique, so a label recreated since keeps its new id.
      const existing = await this.db.labels.toArray();
      const byName = new Map(existing.map((l) => [l.name, l.id]));
      const byId = new Set(existing.map((l) => l.id));
      const relabel = new Map<string, string>();
      const labels = (backup.labels ?? []).filter((l) => {
        if (byId.has(l.id)) return false;
        const other = byName.get(l.name);
        if (other) return void relabel.set(l.id, other), false;
        byName.set(l.name, l.id);
        return true;
      });
      if (labels.length) await this.db.labels.bulkPut(labels);
      // Restoring an old backup must never roll back notes edited since.
      const current = await this.db.notes.bulkGet(backup.notes.map((n) => n.id));
      const notes = backup.notes
        .filter((n, i) => !current[i] || current[i]!.updatedAt < n.updatedAt)
        .map((n) => (relabel.size ? { ...n, labels: n.labels.map((id) => relabel.get(id) ?? id) } : n));
      await this.db.notes.bulkPut(notes);
      await this.track([
        ...notes.map((n) => `n:${n.id}` as const),
        ...labels.map((l) => `l:${l.id}` as const),
        ...parts.map((p) => `m:${p.id}` as const),
      ]);
      return notes.length;
    });
  }

}
