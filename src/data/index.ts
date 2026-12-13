import { DexieNotesRepository, type NotesRepository, type SyncAdapter } from './repository';

const dexie = new DexieNotesRepository();

/** Single repository instance for the app. Swap here to change storage. */
export const repository: NotesRepository = dexie;
/** Change feed for the sync engine (same storage). */
export const syncAdapter: SyncAdapter = dexie;

export type { NotesRepository, Snapshot, BackupFile, SyncAdapter, SyncChange, NoteVersion } from './repository';
