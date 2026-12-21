import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type SyncStatus = 'off' | 'syncing' | 'synced' | 'offline' | 'error';

interface SyncState {
  /** Secret sync code (normalised), or null when sync is off on this device. */
  code: string | null;
  /** Last server change counter applied locally. */
  cursor: number;
  /** Set when joining a space: every local record must be uploaded once. */
  needsFullUpload: boolean;
  status: SyncStatus;
  lastSyncedAt: number | null;
  /**
   * Records that came down but couldn't be decrypted: the cursor to pull from
   * again so they're retried next cycle (null = nothing left behind).
   */
  retryFrom: number | null;
  /** How many records were left behind in the last pull (shown in Ajustes). */
  unreadable: number;
  /** Records left out of the last sync because the server can't take them (they stay on this device). */
  refused: number;
}

interface SyncActions {
  enable(code: string): void;
  disable(): void;
  setStatus(status: SyncStatus): void;
  /** Each of these is ignored if the sync code changed meanwhile (`forCode`). */
  setCursor(cursor: number, forCode?: string): void;
  fullUploadDone(forCode?: string): void;
  /** Reads the whole space again and offers every local record (the server lost data). */
  restart(forCode: string): void;
  setRefused(refused: number): void;
  setRetry(retryFrom: number | null, unreadable: number, forCode?: string): void;
}

export const useSync = create<SyncState & SyncActions>()(
  persist(
    (set, get) => {
      /** Applies `patch` only while `forCode` is still the active code. */
      const setFor = (forCode: string | undefined, patch: Partial<SyncState>): void => {
        if (forCode === undefined || get().code === forCode) set(patch);
      };
      return {
        code: null,
        cursor: 0,
        needsFullUpload: false,
        status: 'off',
        lastSyncedAt: null,
        retryFrom: null,
        unreadable: 0,
        refused: 0,
        enable: (code) =>
          set({ code, cursor: 0, needsFullUpload: true, status: 'syncing', retryFrom: null, unreadable: 0, refused: 0 }),
        disable: () =>
          set({
            code: null,
            cursor: 0,
            needsFullUpload: false,
            status: 'off',
            lastSyncedAt: null,
            retryFrom: null,
            unreadable: 0,
            refused: 0,
          }),
        setStatus: (status) => set(status === 'synced' ? { status, lastSyncedAt: Date.now() } : { status }),
        setCursor: (cursor, forCode) => setFor(forCode, { cursor }),
        fullUploadDone: (forCode) => setFor(forCode, { needsFullUpload: false }),
        restart: (forCode) => setFor(forCode, { cursor: 0, needsFullUpload: true, retryFrom: null, unreadable: 0 }),
        setRefused: (refused) => set({ refused }),
        setRetry: (retryFrom, unreadable, forCode) => setFor(forCode, { retryFrom, unreadable }),
      };
    },
    {
      name: 'ccn.sync',
      version: 2,
      migrate: (value) => ({ ...(value as Pick<SyncState, 'code' | 'needsFullUpload' | 'lastSyncedAt'>), cursor: 0 }),
      partialize: ({ code, cursor, needsFullUpload, lastSyncedAt, retryFrom, unreadable }) => ({
        code,
        cursor,
        needsFullUpload,
        lastSyncedAt,
        retryFrom,
        unreadable,
      }),
    },
  ),
);
