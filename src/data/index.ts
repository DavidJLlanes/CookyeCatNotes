import { DexieNotesRepository, type NotesRepository } from './repository';

/** Single repository instance for the app. Swap here to change storage. */
export const repository: NotesRepository = new DexieNotesRepository();

export type { NotesRepository, Snapshot, BackupFile } from './repository';
