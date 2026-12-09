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
}

interface SyncActions {
  enable(code: string): void;
  disable(): void;
  setStatus(status: SyncStatus): void;
  setCursor(cursor: number): void;
  fullUploadDone(): void;
}

export const useSync = create<SyncState & SyncActions>()(
  persist(
    (set) => ({
      code: null,
      cursor: 0,
      needsFullUpload: false,
      status: 'off',
      lastSyncedAt: null,
      enable: (code) => set({ code, cursor: 0, needsFullUpload: true, status: 'syncing' }),
      disable: () => set({ code: null, cursor: 0, needsFullUpload: false, status: 'off', lastSyncedAt: null }),
      setStatus: (status) => set(status === 'synced' ? { status, lastSyncedAt: Date.now() } : { status }),
      setCursor: (cursor) => set({ cursor }),
      fullUploadDone: () => set({ needsFullUpload: false }),
    }),
    {
      name: 'ccn.sync',
      version: 2,
      migrate: (value) => ({ ...(value as Pick<SyncState, 'code' | 'needsFullUpload' | 'lastSyncedAt'>), cursor: 0 }),
      partialize: ({ code, cursor, needsFullUpload, lastSyncedAt }) => ({
        code,
        cursor,
        needsFullUpload,
        lastSyncedAt,
      }),
    },
  ),
);
