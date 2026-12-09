import { liveQuery } from 'dexie';
import type { Label, Note } from '@/core/note';
import { NotesDatabase } from './db';

export interface Snapshot {
  notes: Note[];
  labels: Label[];
}

export interface BackupFile extends Snapshot {
  app: 'cookyecatnotes';
  version: 1;
  exportedAt: number;
}

/**
 * Storage boundary. The UI only talks to this interface, so a remote/sync
 * implementation can be added later without touching features.
 */
export interface NotesRepository {
  subscribe(listener: (snapshot: Snapshot) => void): () => void;
  putNotes(notes: Note[]): Promise<void>;
  deleteNotes(ids: string[]): Promise<void>;
  putLabel(label: Label): Promise<void>;
  deleteLabel(id: string): Promise<void>;
  exportAll(): Promise<BackupFile>;
  importAll(backup: BackupFile): Promise<void>;
}

export class DexieNotesRepository implements NotesRepository {
  constructor(private readonly db: NotesDatabase = new NotesDatabase()) {}

  subscribe(listener: (snapshot: Snapshot) => void): () => void {
    const sub = liveQuery(async () => ({
      notes: await this.db.notes.toArray(),
      labels: await this.db.labels.orderBy('name').toArray(),
    })).subscribe({ next: listener, error: (e) => console.error('[repository]', e) });
    return () => sub.unsubscribe();
  }

  async putNotes(notes: Note[]): Promise<void> {
    await this.db.notes.bulkPut(notes);
  }

  async deleteNotes(ids: string[]): Promise<void> {
    await this.db.notes.bulkDelete(ids);
  }

  async putLabel(label: Label): Promise<void> {
    await this.db.labels.put(label);
  }

  async deleteLabel(id: string): Promise<void> {
    await this.db.transaction('rw', this.db.notes, this.db.labels, async () => {
      await this.db.labels.delete(id);
      await this.db.notes
        .where('labels')
        .equals(id)
        .modify((n) => {
          n.labels = n.labels.filter((l) => l !== id);
        });
    });
  }

  async exportAll(): Promise<BackupFile> {
    const [notes, labels] = await Promise.all([this.db.notes.toArray(), this.db.labels.toArray()]);
    return { app: 'cookyecatnotes', version: 1, exportedAt: Date.now(), notes, labels };
  }

  async importAll(backup: BackupFile): Promise<void> {
    if (backup.app !== 'cookyecatnotes' || backup.version !== 1) throw new Error('invalid-backup');
    await this.db.transaction('rw', this.db.notes, this.db.labels, async () => {
      await this.db.labels.bulkPut(backup.labels);
      await this.db.notes.bulkPut(backup.notes);
    });
  }
}
