import Dexie, { type EntityTable } from 'dexie';
import type { Label, Note } from '@/core/note';

/**
 * IndexedDB schema. Bump the version and add an `.upgrade()` step for any
 * future change; never edit an existing version in place.
 */
export class NotesDatabase extends Dexie {
  notes!: EntityTable<Note, 'id'>;
  labels!: EntityTable<Label, 'id'>;

  constructor(name = 'cookyecatnotes') {
    super(name);
    this.version(1).stores({
      notes: 'id, updatedAt, order, trashedAt, archived, pinned, *labels',
      labels: 'id, &name',
    });
  }
}
