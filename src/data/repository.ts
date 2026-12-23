import type { AssetPart, Attachment } from '@/core/media';
import Dexie, { liveQuery } from 'dexie';
import { createNote, type Label, type Note } from '@/core/note';
import { newId } from '@/core/id';
import { deepEqual, mergeNote } from '@/core/noteMerge';
import { normalizeNote } from '@/core/normalize';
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
   * Resolves true when a note came back whose photos were already deleted
   * here: the engine must read the space again from the start to get them.
   */
  applyRemote(changes: SyncChange[]): Promise<boolean>;
  /**
   * Call once everything on the server has been applied: photos whose files
   * another device deleted, but that a note kept here still shows, go up again.
   */
  healMedia(): Promise<void>;
  /**
   * The server holds a deletion this device can't verify (not sealed with the
   * sync code): keep our copy and queue it with a revision that beats it.
   */
  outbid(items: { key: SyncKey; rev: number }[]): Promise<void>;
  /**
   * Queues every existing record, e.g. when a device joins a sync space.
   * `held` = revisions the server is known to have: those are not queued.
   */
  markAllChanged(held?: ReadonlyMap<string, number>): Promise<void>;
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

/** The least a record of a backup file needs to be a note. */
function isNoteLike(n: Partial<Note> | null): boolean {
  return typeof n?.id === 'string' && n.id !== '' && n.doc?.type === 'doc' && typeof n.updatedAt === 'number';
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
  /** Pieces deleted on the server that a note here still shows (see healMedia). */
  private readonly suspects = new Set<SyncKey>();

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
        // Notes stored damaged before this check existed are shown repaired
        // (normalizeNote hands back the same object when nothing is wrong).
        const read = fresh.get(id as string);
        const note = read ? normalizeNote(read) : known.get(id as string);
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
      // Deleted by another device while it was being edited here: it comes back with its photos.
      await this.trackMedia(notes.filter((n, i) => !old[i] && expected?.has(n.id)));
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
        if (stored && stored.updatedAt >= n.updatedAt) {
          // Something newer is stored, but these words may exist nowhere else: keep them in the history.
          await this.keepVersions([{ before: n, after: stored }], true);
          continue;
        }
        const note = await this.withCompleteMedia(n, stored);
        newer.push(note);
        if (stored) await this.keepVersions([{ before: stored, after: note }]);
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
    const orphans = await this.dropUnused(candidates.map((m) => m.id));
    await this.track(orphans.map((id) => `m:${id}` as const));
  }

  /** Assets shown by a note of this device, and those of notes that can still be recovered. */
  private async assetsInUse(): Promise<{ live: Set<string>; graves: Set<string> }> {
    const live = new Set<string>();
    const graves = new Set<string>();
    await this.db.notes.each((n) => n.media?.forEach((m) => live.add(m.id)));
    await this.db.graveyard.each((g) => g.note.media?.forEach((m) => graves.add(m.id)));
    return { live, graves };
  }

  /** Deletes from this device the files of these assets that nothing needs. Returns the ids of the pieces. */
  private async dropUnused(assetIds: string[]): Promise<string[]> {
    if (!assetIds.length) return [];
    const { live, graves } = await this.assetsInUse();
    const unused = [...new Set(assetIds)].filter((id) => !live.has(id) && !graves.has(id));
    const pieces = await this.db.mediaParts.where('assetId').anyOf(unused).primaryKeys();
    await this.db.mediaParts.bulkDelete(pieces);
    return pieces;
  }

  /** Queues the files of these notes that are on this device. */
  private async trackMedia(notes: Note[]): Promise<void> {
    const assets = notes.flatMap((n) => n.media?.map((m) => m.id) ?? []);
    if (!assets.length) return;
    const pieces = await this.db.mediaParts.where('assetId').anyOf(assets).primaryKeys();
    await this.track(pieces.map((id) => `m:${id}` as const));
  }

  /**
   * A note that stays (or came back) after this device deleted its files: the
   * deletions still waiting to go up are called off and the pieces forgotten,
   * so they can be received again. Returns whether there was any.
   */
  private async reclaimMedia(notes: Note[]): Promise<boolean> {
    const keys = notes.flatMap(
      (n) => n.media?.flatMap((m) => Array.from({ length: m.parts }, (_, i) => `m:${m.id}_${i}` as const)) ?? [],
    );
    if (!keys.length) return false;
    const [queued, stored] = await Promise.all([
      this.db.outbox.bulkGet(keys),
      this.db.mediaParts.bulkGet(keys.map((k) => k.slice(2))),
    ]);
    const lost = keys.filter((_, i) => queued[i] && !stored[i]);
    await this.db.outbox.bulkDelete(lost);
    await this.db.revs.bulkDelete(lost);
    return lost.length > 0;
  }

  async healMedia(): Promise<void> {
    if (!this.suspects.size) return;
    const keys = [...this.suspects];
    await this.tx(async () => {
      const { live } = await this.assetsInUse();
      const pieces = await this.db.mediaParts.bulkGet(keys.map((k) => k.slice(2)));
      await this.track(keys.filter((_, i) => pieces[i] && live.has(pieces[i]!.assetId)));
    });
    keys.forEach((k) => this.suspects.delete(k));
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

  async applyRemote(incoming: SyncChange[]): Promise<boolean> {
    // A note from another device (another version, or a damaged backup it
    // imported) is put into shape before it is stored: one bad field would
    // otherwise break the app here too. One that isn't a note at all is left out.
    const changes = incoming.flatMap((c): SyncChange[] => {
      if (!c.key.startsWith('n:') || !c.data) return [c];
      const note = normalizeNote({ ...(c.data as Note), id: c.key.slice(2) });
      return note ? [{ ...c, data: note }] : [];
    });
    if (!changes.length) return false;
    return this.db.transaction('rw', this.tables, async () => {
      const keys = changes.map((c) => c.key);
      const [known, bases, pending] = await Promise.all([
        this.db.revs.bulkGet(keys),
        this.db.bases.bulkGet(keys),
        this.db.outbox.bulkGet(keys),
      ]);
      const conflicts: Note[] = [];
      const relabeled: SyncKey[] = [];
      /** Notes kept or brought back against a deletion: their photos must not go. */
      const kept: Note[] = [];
      /** Files deleted elsewhere, and files of notes that dropped them: looked at once the notes are settled. */
      const goneParts: SyncKey[] = [];
      const dropped: string[] = [];
      for (const [i, c] of changes.entries()) {
        const id = c.key.slice(2);
        const knownRev = known[i]?.rev ?? 0;
        const base = bases[i];
        const isNote = c.key.startsWith('n:');
        const localPending = Boolean(pending[i]);
        // Already seen (our own upload echoed back, or an older server version).
        if (base ? c.rev <= base.rev : c.rev <= knownRev && !(isNote && localPending)) {
          // Our own label or photo echoed back: it did arrive, even if the answer to that upload got lost.
          if (!isNote && pending[i]?.rev === c.rev) await this.db.outbox.delete(c.key);
          continue;
        }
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
            kept.push(merged);
            dropped.push(...(local.media?.map((m) => m.id) ?? []));
          } else if (!local && remote) {
            await this.db.notes.put(remote);
            kept.push(remote);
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
          // Names are unique regardless of case here («Casa» and «casa» are one label).
          const twin = await this.db.labels.where('name').equalsIgnoreCase(label.name).first();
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
            dropped.push(...(local?.media?.map((m) => m.id) ?? []));
          }
          await (table as typeof this.db.notes).put({ ...(c.data as Note), id });
        }
        else if (c.key.startsWith('m:')) goneParts.push(c.key);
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
      const expired = this.db.graveyard.where('deletedAt').below(Date.now() - GRAVEYARD_MS);
      dropped.push(...(await expired.toArray()).flatMap((g) => g.note.media?.map((m) => m.id) ?? []));
      await this.db.graveyard.where('deletedAt').below(Date.now() - GRAVEYARD_MS).delete();
      // Files go only when no note here shows them and none that can still be
      // recovered needs them. The deletion of a file may arrive before the
      // change to its note, or belong to a note that was kept: healMedia decides.
      const pieces = (await this.db.mediaParts.bulkGet(goneParts.map((k) => k.slice(2)))).filter((p) => p !== undefined);
      if (pieces.length) {
        const { live } = await this.assetsInUse();
        pieces.filter((p) => live.has(p.assetId)).forEach((p) => this.suspects.add(`m:${p.id}`));
      }
      await this.dropUnused([...pieces.map((p) => p.assetId), ...dropped]);
      return this.reclaimMedia([...kept, ...conflicts]);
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
    // Their files stayed on this device; everywhere else they were deleted.
    await this.tx(() => this.trackMedia(notes));
    await this.db.graveyard.bulkDelete(graves.map((g) => g.id));
    return n;
  }

  async markAllChanged(held?: ReadonlyMap<string, number>): Promise<void> {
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
      await this.db.outbox.bulkPut(entries.filter((e) => held?.get(e.key) !== e.rev));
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
      const incoming = (Array.isArray(backup.mediaParts) ? backup.mediaParts : []).filter(
        (p) => typeof p?.id === 'string' && typeof p.assetId === 'string' && typeof p.data === 'string' && Number.isInteger(p.index),
      );
      const haveParts = await this.db.mediaParts.bulkGet(incoming.map((p) => p.id));
      const parts = incoming.filter((_, i) => !haveParts[i]);
      if (parts.length) await this.db.mediaParts.bulkPut(parts);
      // Labels: names are unique, so a label recreated since keeps its new id.
      const existing = await this.db.labels.toArray();
      // Matched regardless of case, as when labels are created («Casa» = «casa»).
      const byName = new Map(existing.map((l) => [l.name.toLowerCase(), l.id]));
      const byId = new Set(existing.map((l) => l.id));
      const relabel = new Map<string, string>();
      const labels = (Array.isArray(backup.labels) ? backup.labels : []).filter((l) => {
        if (typeof l?.name !== 'string' || typeof l.id !== 'string' || !l.name.trim()) return false;
        if (byId.has(l.id)) return false;
        const other = byName.get(l.name.toLowerCase());
        if (other) return void relabel.set(l.id, other), false;
        byName.set(l.name.toLowerCase(), l.id);
        return true;
      });
      if (labels.length) await this.db.labels.bulkPut(labels);
      // Restoring an old backup must never roll back notes edited since.
      const current = await this.db.notes.bulkGet(backup.notes.map((n) => (typeof n?.id === 'string' ? n.id : '')));
      const notes = backup.notes
        .filter((n, i) => isNoteLike(n) && (!current[i] || current[i]!.updatedAt < n.updatedAt))
        // Fields an old or hand-edited file lacks get their defaults, and fields of
        // the wrong kind are put back into shape, so no card fails to draw.
        .map((n) => normalizeNote({ ...createNote(n.id, n.createdAt ?? n.updatedAt), ...n }))
        .filter((n): n is Note => n !== null)
        .map((n) => (relabel.size ? { ...n, labels: n.labels.map((id) => relabel.get(id) ?? id) } : n));
      const stored = new Map(current.flatMap((n) => (n ? [[n.id, n] as const] : [])));
      await this.keepVersions(notes.flatMap((n) => (stored.has(n.id) ? [{ before: stored.get(n.id)!, after: n }] : [])));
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
