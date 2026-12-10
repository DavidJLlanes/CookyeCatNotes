import type { AssetPart } from '@/core/media';
import type { Label, Note } from '@/core/note';
import type { BackupFile, SyncAdapter, SyncChange } from '@/data';
import type { SyncKey } from '@/data/db';
import { sessionKeys } from '@/features/lock/serverAuth';
import { useUi } from '@/features/shell/uiStore';
import { t } from '@/i18n';
import { deriveSpace, open, seal, type SyncSpace } from './crypto';
import { normalizeSyncCode } from './syncCode';
import { useSync } from './syncStore';

const API = import.meta.env.VITE_PUSH_API as string | undefined;

/** Sync needs the VPS API and WebCrypto (secure context). */
export const syncAvailable = Boolean(API) && typeof crypto !== 'undefined' && Boolean(crypto.subtle);

const PUSH_BATCH = 100;
/** Stay under the reverse proxy's default 1 MB body limit. */
const MAX_BODY_CHARS = 700_000;
const DEBOUNCE_MS = 1200;
const POLL_MS = 30_000;

interface WireItem {
  key: SyncKey;
  rev: number;
  deleted: boolean;
  blob: string | null;
}

/**
 * Keeps this device and the server in step: uploads the outbox, then pulls
 * everything after the last cursor. Runs on local changes (debounced), every
 * 30 s while visible, when the app comes back and when the network returns.
 */
export function startSyncEngine(adapter: SyncAdapter): () => void {
  if (!syncAvailable) return () => {};
  consumeSyncLink();

  let space: SyncSpace | null = null;
  let spaceCode: string | null = null;
  let busy = false;
  let again = false;
  let debounce: ReturnType<typeof setTimeout> | null = null;

  const url = (spaceId: string, q = ''): string => `${API}/sync/${spaceId}${q}`;

  /** Uploads the outbox; returns how many records were sent. */
  async function push(s: SyncSpace): Promise<number> {
    let sent = 0;
    for (;;) {
      const changes = await adapter.pendingChanges(PUSH_BATCH);
      if (!changes.length) return sent;
      sent += changes.length;
      const byKey = new Map(changes.map((c) => [c.key, c]));
      const items: WireItem[] = await Promise.all(
        changes.map(async (c) => ({
          key: c.key,
          rev: c.rev,
          deleted: c.data === null,
          blob: c.data === null ? null : await seal(s.key, c.key, c.data),
        })),
      );
      // Split by size so a few large notes never exceed the proxy limit.
      let chunk: WireItem[] = [];
      let size = 0;
      // The server asks for the app password only to open a NEW space.
      const authKey = (await sessionKeys())?.authKey;
      const send = async (): Promise<void> => {
        if (!chunk.length) return;
        const res = await fetch(url(s.spaceId), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: chunk, authKey }),
        });
        if (!res.ok) throw new Error(`push ${res.status}`);
        await adapter.ackChanges(chunk.map((item) => byKey.get(item.key)!));
        chunk = [];
        size = 0;
      };
      for (const item of items) {
        const len = (item.blob?.length ?? 0) + 120;
        if (size + len > MAX_BODY_CHARS) await send();
        chunk.push(item);
        size += len;
      }
      await send();
      if (changes.length < PUSH_BATCH) return sent;
    }
  }

  async function pull(s: SyncSpace): Promise<void> {
    for (;;) {
      const res = await fetch(url(s.spaceId, `?media=1&since=${useSync.getState().cursor}`), { cache: 'no-store' });
      if (!res.ok) throw new Error(`pull ${res.status}`);
      const page = (await res.json()) as { seq: number; more: boolean; items: WireItem[] };
      const changes: SyncChange[] = [];
      for (const item of page.items) {
        try {
          const data =
            item.deleted || !item.blob ? null : await open<Note | Label | AssetPart>(s.key, item.key, item.blob);
          changes.push({ key: item.key, rev: item.rev, data });
        } catch {
          console.warn('[sync] skipped undecryptable record', item.key);
        }
      }
      await adapter.applyRemote(changes);
      useSync.getState().setCursor(page.seq);
      if (!page.more) return;
    }
  }

  async function run(): Promise<void> {
    const { code } = useSync.getState();
    if (!code) return;
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    useSync.getState().setStatus('syncing');
    try {
      if (!space || spaceCode !== code) {
        space = await deriveSpace(code);
        spaceCode = code;
      }
      // Storage wiped under us (browser cleared site data, Safari evicted
      // IndexedDB) but the cursor survived: start over, or the notes already
      // on the server would never come back to this device.
      if (useSync.getState().cursor > 0 && (await adapter.isEmpty())) useSync.getState().setCursor(0);
      if (useSync.getState().needsFullUpload) {
        // Joining: take what the other devices already have first, then offer
        // ours without making old copies look newer than theirs.
        await pull(space);
        await adapter.markAllChanged();
        useSync.getState().fullUploadDone();
      }
      do {
        again = false;
        // Pull before pushing, so remote edits are merged with local ones
        // instead of being overwritten by them.
        await pull(space);
        if (await push(space)) await pull(space);
      } while (again && useSync.getState().code === code);
      useSync.getState().setStatus('synced');
    } catch (e) {
      console.warn('[sync]', e);
      useSync.getState().setStatus(navigator.onLine ? 'error' : 'offline');
    } finally {
      busy = false;
    }
  }

  const soon = (): void => {
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(() => void run(), DEBOUNCE_MS);
  };
  const onVisible = (): void => {
    if (document.visibilityState === 'visible') void run();
  };

  const offChange = adapter.onLocalChange(soon);
  const offStore = useSync.subscribe((s, prev) => {
    if (s.code !== prev.code) void run();
  });
  const poll = setInterval(() => document.visibilityState === 'visible' && void run(), POLL_MS);
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onVisible);
  if (useSync.getState().code) void run();

  return () => {
    offChange();
    offStore();
    clearInterval(poll);
    if (debounce) clearTimeout(debounce);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('online', onVisible);
  };
}

// --- Daily server copies --------------------------------------------------

export interface BackupStatus {
  count: number;
  last: string | null;
  lastAt: number | null;
}

/** How many daily copies the server keeps and when the last one was taken (null = no answer). */
export async function fetchBackupStatus(): Promise<BackupStatus | null> {
  if (!API) return null;
  try {
    const res = await fetch(`${API}/backups`, { cache: 'no-store' });
    return res.ok ? ((await res.json()) as BackupStatus) : null;
  } catch {
    return null;
  }
}

/** Days (YYYY-MM-DD, newest first) whose server copy holds these notes. */
export async function fetchBackupDays(): Promise<string[]> {
  const { code } = useSync.getState();
  if (!API || !code) return [];
  const s = await deriveSpace(code);
  const res = await fetch(`${API}/backups/${s.spaceId}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`backups ${res.status}`);
  return ((await res.json()) as { days: string[] }).days;
}

/**
 * Reads that day's copy of the notes (decrypted here, as in a normal sync) in
 * the same shape as an exported file, ready for importAll: notes deleted
 * since come back, nothing newer is overwritten.
 */
export async function loadServerBackup(day: string): Promise<BackupFile> {
  const { code } = useSync.getState();
  if (!API || !code) throw new Error('no-sync');
  const s = await deriveSpace(code);
  const out: BackupFile = { app: 'cookyecatnotes', version: 2, exportedAt: Date.now(), notes: [], labels: [], mediaParts: [] };
  let since = 0;
  for (;;) {
    const res = await fetch(`${API}/backups/${s.spaceId}/${day}?since=${since}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`backup ${res.status}`);
    const page = (await res.json()) as { seq: number; more: boolean; items: WireItem[] };
    for (const item of page.items) {
      if (!item.blob) continue;
      try {
        const data = await open<Note & Label & AssetPart>(s.key, item.key, item.blob);
        if (item.key.startsWith('n:')) out.notes.push(data);
        else if (item.key.startsWith('l:')) out.labels.push(data);
        else out.mediaParts!.push(data);
      } catch {
        console.warn('[backup] skipped undecryptable record', item.key);
      }
    }
    if (!page.more || page.seq <= since) return out;
    since = page.seq;
  }
}

/** Link to join from another device. The code travels in the #hash, never to the server. */
export function syncLink(code: string): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}#sync=${code}`;
}

/** Opening a sync link turns sync on with that code. */
function consumeSyncLink(): void {
  const m = /[#&]sync=([A-Za-z0-9-]+)/.exec(window.location.hash);
  if (!m?.[1]) return;
  history.replaceState(null, '', window.location.pathname + window.location.search);
  const code = normalizeSyncCode(m[1]);
  if (code && useSync.getState().code !== code) {
    useSync.getState().enable(code);
    useUi.getState().toast(t.sync.joined);
  }
}
