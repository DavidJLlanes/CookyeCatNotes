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

/** Highest revision known for a record (written locally or received). */
export interface RevEntry {
  key: SyncKey;
  rev: number;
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
  }
}
