import Dexie, { type EntityTable } from 'dexie';
import type { AssetPart } from '@/core/media';
import type { Label, Note } from '@/core/note';

/** Sync key: `n:<noteId>` or `l:<labelId>`. */
export type SyncKey = `${'n' | 'l' | 'm'}:${string}`;

/** A local change waiting to be uploaded (latest revision per record). */
export interface OutboxEntry {
  key: SyncKey;
  rev: number;
}

/** Last version of a note agreed with the sync server: the base of three-way merges. */
export interface BaseEntry {
  key: SyncKey;
  rev: number;
  data: Note | null;
}

/** Highest revision known for a record (written locally or received). */
export interface RevEntry {
  key: SyncKey;
  rev: number;
}

/**
 * A note another device deleted, kept here for 30 days so it can be brought
 * back (a mistake, a bug or a device gone wrong must not wipe notes for good).
 */
export interface GraveEntry {
  id: string;
  note: Note;
  deletedAt: number;
}

/**
 * IndexedDB schema. Bump the version and add an `.upgrade()` step for any
 * future change; never edit an existing version in place.
 */
export class NotesDatabase extends Dexie {
  mediaParts!: EntityTable<AssetPart, 'id'>;
  notes!: EntityTable<Note, 'id'>;
  labels!: EntityTable<Label, 'id'>;
  outbox!: EntityTable<OutboxEntry, 'key'>;
  revs!: EntityTable<RevEntry, 'key'>;
  bases!: EntityTable<BaseEntry, 'key'>;
  graveyard!: EntityTable<GraveEntry, 'id'>;

  constructor(name = 'cookyecatnotes') {
    super(name);
    this.version(1).stores({
      notes: 'id, updatedAt, order, trashedAt, archived, pinned, *labels',
      labels: 'id, &name',
    });
    // v2: change tracking for end-to-end encrypted sync.
    this.version(2).stores({
      outbox: 'key',
      revs: 'key',
    });
    this.version(3).stores({ mediaParts: 'id, assetId' });
    // v4: merge bases, so concurrent edits on two devices are merged, not overwritten.
    this.version(4).stores({ bases: 'key' });
    // v5: notes deleted from another device, recoverable for 30 days.
    this.version(5).stores({ graveyard: 'id, deletedAt' });
  }
}
