import type { AssetPart } from '@/core/media';
import type { Label, Note } from '@/core/note';
import type { BackupFile, SyncAdapter, SyncChange } from '@/data';
import type { SyncKey } from '@/data/db';
import { isServerConfigured } from '@/features/lock/authFlow';
import { sessionKeys } from '@/features/lock/serverAuth';
import { useUi } from '@/features/shell/uiStore';
import { t } from '@/i18n';
import { deriveSpace, openRecord, sealRecord, type SyncSpace } from './crypto';
import { normalizeSyncCode } from './syncCode';
import { useSync } from './syncStore';

const API = import.meta.env.VITE_PUSH_API as string | undefined;

/** Sync needs the VPS API and WebCrypto (secure context). */
export const syncAvailable = Boolean(API) && typeof crypto !== 'undefined' && Boolean(crypto.subtle);

const PUSH_BATCH = 100;
/** Stay under the reverse proxy's default 1 MB body limit. */
const MAX_BODY_CHARS = 700_000;
/**
 * Largest record the server takes (LIMITS.maxBlobChars in server/src/sync.js).
 * A bigger one is left out, so one huge note can't stop all the others.
 */
const MAX_BLOB_CHARS = 900_000;
/** Records refused one by one with "too large / full" before giving up on this run. */
const MAX_FULL_ANSWERS = 5;
const DEBOUNCE_MS = 1200;
const POLL_MS = 30_000;
/** Pull → push rounds in one run when the server keeps answering "I have newer". */
const MAX_ROUNDS = 5;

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
  /** Cancels the requests of the run in flight when the sync code changes. */
  let inflight: AbortController | null = null;
  /** Records the server refused as too far in the future during this run. */
  let invalid = 0;
  /** Records that can't go up during this run (too large, or refused by the server). */
  let refused = 0;
  /** Spaces this engine already offered its write token to. */
  const claimed = new Set<string>();

  const url = (spaceId: string, q = ''): string => `${API}/sync/${spaceId}${q}`;

  /**
   * One run talks to one space. If the code changes mid-run, nothing it
   * receives afterwards may touch this device (notes, outbox or cursor): it
   * belongs to the old space.
   */
  class SpaceChanged extends Error {}
  /** The server has fewer changes than this device already read from it. */
  class ServerLostData extends Error {}
  const guard = (code: string): void => {
    if (useSync.getState().code !== code) throw new SpaceChanged();
  };

  /**
   * Uploads the outbox; returns how many records were sent. Records the
   * server refused because it holds a newer revision stay in the outbox and
   * set `again`: the next pull merges them and they go up once more.
   */
  async function push(s: SyncSpace, code: string, signal: AbortSignal): Promise<number> {
    let sent = 0;
    /** Keys left in the outbox on purpose this run: never fetched twice. */
    const held = new Set<string>();
    for (;;) {
      guard(code);
      const changes = (await adapter.pendingChanges(PUSH_BATCH + held.size)).filter((c) => !held.has(c.key));
      if (!changes.length) return sent;
      sent += changes.length;
      const byKey = new Map(changes.map((c) => [c.key, c]));
      const items: WireItem[] = await Promise.all(
        changes.map(async (c) => ({
          key: c.key,
          rev: c.rev,
          deleted: c.data === null,
          blob: await sealRecord(s.key, c.key, c.rev, c.data),
        })),
      );
      // Split by size so a few large notes never exceed the proxy limit.
      let chunk: WireItem[] = [];
      let size = 0;
      // The server asks for the app password only to open a NEW space (or to
      // give a space from before 1.21 its write token).
      const authKey = (await sessionKeys())?.authKey;
      const send = async (batch: WireItem[]): Promise<void> => {
        if (!batch.length) return;
        guard(code);
        const res = await fetch(url(s.spaceId), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: batch, authKey, token: s.writeToken }),
          signal,
        });
        // The server takes a batch whole or not at all: find the record it
        // can't take and leave only that one behind.
        if (res.status === 400 || res.status === 413) {
          if (batch.length > 1) {
            const half = Math.ceil(batch.length / 2);
            await send(batch.slice(0, half));
            await send(batch.slice(half));
            return;
          }
          console.warn('[sync] the server refused a record', res.status, batch[0]!.key);
          refused += 1;
          held.add(batch[0]!.key);
          if (res.status === 413 && refused >= MAX_FULL_ANSWERS) throw new Error(`push ${res.status}`);
          return;
        }
        if (!res.ok) throw new Error(`push ${res.status}`);
        const answer = (await res.json().catch(() => ({}))) as {
          rejected?: string[];
          held?: { key: string; rev: number }[];
          invalid?: string[];
        };
        // "Rejected" with our very revision: the server already has this record
        // (joining a space, or an upload whose answer got lost). It is done.
        const same = new Set(answer.held?.filter((h) => batch.some((b) => b.key === h.key && b.rev === h.rev)).map((h) => h.key));
        const newer = (answer.rejected ?? []).filter((k) => !same.has(k));
        const keep = new Set([...newer, ...(answer.invalid ?? [])]);
        if (newer.length) again = true;
        if (answer.invalid?.length) {
          invalid += answer.invalid.length;
          console.warn('[sync] revisions refused (is this device clock right?)', answer.invalid);
        }
        keep.forEach((k) => held.add(k));
        // Uploaded to the OLD space: these changes are still pending for the new one.
        guard(code);
        await adapter.ackChanges(batch.filter((item) => !keep.has(item.key)).map((item) => byKey.get(item.key)!));
      };
      const sendChunk = async (): Promise<void> => {
        const batch = chunk;
        chunk = [];
        size = 0;
        await send(batch);
      };
      for (const item of items) {
        const len = (item.blob?.length ?? 0) + 120;
        if (len > MAX_BLOB_CHARS) {
          console.warn('[sync] record too large to sync', item.key);
          refused += 1;
          held.add(item.key);
          continue;
        }
        if (size + len > MAX_BODY_CHARS) await sendChunk();
        chunk.push(item);
        size += len;
      }
      await sendChunk();
      if (changes.length < PUSH_BATCH) return sent;
    }
  }

  /**
   * Pulls everything after the cursor. A record that can't be decrypted is
   * not skipped for good: the cursor still moves on (so the rest arrives), but
   * `retryFrom` remembers where to read it again next run, and the run ends
   * in "error" instead of "synced". A deletion without a valid encrypted
   * tombstone is never applied: whoever wrote it did not know the sync code.
   * This device's copy is queued again so it wins back the server.
   * `seen` collects the revision of every record read.
   */
  async function pull(s: SyncSpace, code: string, signal: AbortSignal, seen?: Map<string, number>): Promise<void> {
    for (;;) {
      const from = useSync.getState().cursor;
      const res = await fetch(url(s.spaceId, `?media=1&since=${from}`), { cache: 'no-store', signal });
      if (!res.ok) throw new Error(`pull ${res.status}`);
      const page = (await res.json()) as { seq: number; more: boolean; items: (WireItem & { seq?: number })[] };
      // The change counter never goes back: this server lost data (reinstalled,
      // restored from a copy). Start over, and give it back what it lacks.
      if (page.seq < from) {
        guard(code);
        useSync.getState().restart(code);
        throw new ServerLostData();
      }
      const changes: SyncChange[] = [];
      const forged: { key: SyncKey; rev: number }[] = [];
      let failedFrom: number | null = null;
      let failed = 0;
      for (const item of page.items) {
        const opened = await openRecord<Note | Label | AssetPart>(s.key, item);
        if (opened.ok) {
          changes.push({ key: item.key, rev: item.rev, data: opened.data });
          seen?.set(item.key, item.rev);
        } else if (opened.forged) {
          console.warn('[sync] ignored a deletion that is not sealed with the sync code', item.key);
          forged.push({ key: item.key, rev: item.rev });
        } else {
          console.warn('[sync] could not decrypt record, will retry', item.key);
          failed += 1;
          // Older servers don't send seq: retry the whole page then.
          const at = typeof item.seq === 'number' ? item.seq - 1 : from;
          failedFrom = Math.min(failedFrom ?? at, at);
        }
      }
      guard(code);
      const refetch = await adapter.applyRemote(changes);
      if (forged.length) await adapter.outbid(forged);
      guard(code);
      if (failed) {
        const st = useSync.getState();
        st.setRetry(Math.min(st.retryFrom ?? failedFrom!, failedFrom!), st.unreadable + failed, code);
      }
      // Files this device had deleted are needed again: read from the start.
      useSync.getState().setCursor(refetch ? 0 : page.seq, code);
      if (page.more || refetch) continue;
      await adapter.healMedia();
      return;
    }
  }

  /**
   * A space from before 1.21 gets its write token from the first push that
   * brings one. Offer it right away, even with nothing to upload, so a
   * stranger who learnt the space id can't be first. With an app password the
   * server only takes it together with the password.
   */
  async function claim(s: SyncSpace, signal: AbortSignal): Promise<void> {
    if (claimed.has(s.spaceId)) return;
    const authKey = (await sessionKeys())?.authKey;
    if (!authKey && isServerConfigured() !== false) return;
    const res = await fetch(url(s.spaceId), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: [], authKey, token: s.writeToken }),
      signal,
    }).catch(() => null);
    if (res?.ok) claimed.add(s.spaceId);
  }

  async function run(): Promise<void> {
    const { code } = useSync.getState();
    if (!code) return;
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    const ctrl = new AbortController();
    inflight = ctrl;
    useSync.getState().setStatus('syncing');
    let switched = false;
    let restart = false;
    invalid = 0;
    refused = 0;
    try {
      if (!space || spaceCode !== code) {
        space = await deriveSpace(code);
        spaceCode = code;
      }
      const s = space;
      guard(code);
      await claim(s, ctrl.signal);
      guard(code);
      // Storage wiped under us (browser cleared site data, Safari evicted
      // IndexedDB) but the cursor survived: start over, or the notes already
      // on the server would never come back to this device.
      if (useSync.getState().cursor > 0 && (await adapter.isEmpty())) useSync.getState().setCursor(0, code);
      // Records the last run couldn't read: go back and read them again.
      const { retryFrom, cursor } = useSync.getState();
      if (retryFrom !== null) {
        useSync.getState().setCursor(Math.min(cursor, retryFrom), code);
        useSync.getState().setRetry(null, 0, code);
      }
      if (useSync.getState().needsFullUpload) {
        // Joining: take what the other devices already have first, then offer
        // ours without making old copies look newer than theirs.
        const seen = new Map<string, number>();
        await pull(s, code, ctrl.signal, seen);
        guard(code);
        await adapter.markAllChanged(seen);
        useSync.getState().fullUploadDone(code);
      }
      let rounds = 0;
      do {
        again = false;
        refused = 0;
        rounds += 1;
        // Pull before pushing, so remote edits are merged with local ones
        // instead of being overwritten by them.
        await pull(s, code, ctrl.signal);
        if (await push(s, code, ctrl.signal)) await pull(s, code, ctrl.signal);
      } while (again && rounds < MAX_ROUNDS && useSync.getState().code === code);
      guard(code);
      const clean = useSync.getState().retryFrom === null && !invalid && !refused && !again;
      useSync.getState().setRefused(refused);
      useSync.getState().setStatus(clean ? 'synced' : 'error');
    } catch (e) {
      if (e instanceof SpaceChanged || useSync.getState().code !== code) {
        switched = true;
      } else if (e instanceof ServerLostData) {
        console.warn('[sync] the server lost data: uploading everything again');
        restart = true;
      } else {
        console.warn('[sync]', e);
        useSync.getState().setStatus(navigator.onLine ? 'error' : 'offline');
      }
    } finally {
      busy = false;
      if (inflight === ctrl) inflight = null;
    }
    // The code changed while this run worked on the old space: start over
    // with the new one (the run it asked for was folded into this one).
    if (switched || restart || useSync.getState().code !== code) void run();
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
    if (s.code === prev.code) return;
    inflight?.abort();
    void run();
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
    inflight?.abort();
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
  const out: BackupFile = {
    app: 'cookyecatnotes',
    version: 2,
    exportedAt: Date.now(),
    notes: [],
    labels: [],
    mediaParts: [],
  };
  let since = 0;
  for (;;) {
    const res = await fetch(`${API}/backups/${s.spaceId}/${day}?since=${since}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`backup ${res.status}`);
    const page = (await res.json()) as { seq: number; more: boolean; items: WireItem[] };
    for (const item of page.items) {
      if (!item.blob) continue;
      const opened = await openRecord<Note & Label & AssetPart>(s.key, { ...item, deleted: false });
      if (!opened.ok || !opened.data) {
        console.warn('[backup] skipped undecryptable record', item.key);
        continue;
      }
      const data = opened.data;
      if (item.key.startsWith('n:')) out.notes.push(data);
      else if (item.key.startsWith('l:')) out.labels.push(data);
      else out.mediaParts!.push(data);
    }
    if (!page.more || page.seq <= since) return out;
    since = page.seq;
  }
}

/** Link to join from another device. The code travels in the #hash, never to the server. */
export function syncLink(code: string): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}#sync=${code}`;
}

/**
 * Opening a sync link never switches spaces by itself: whoever sent the link
 * would get every note this device uploads. It only offers to join, and the
 * join happens once the app is unlocked and the person accepts. With a server
 * password the sync code comes from the vault, so a link is not used at all.
 */
function consumeSyncLink(): void {
  const m = /[#&]sync=([A-Za-z0-9-]+)/.exec(window.location.hash);
  if (!m?.[1]) return;
  history.replaceState(null, '', window.location.pathname + window.location.search);
  const code = normalizeSyncCode(m[1]);
  if (!code || useSync.getState().code === code) return;
  const ui = useUi.getState();
  ui.toast(
    t.sync.linkAsk,
    {
      label: t.sync.linkJoin,
      run: () => void joinFromLink(code),
    },
    20_000,
  );
}

async function joinFromLink(code: string): Promise<void> {
  const ui = useUi.getState();
  const [{ useLock }, { isServerConfigured }] = await Promise.all([
    import('@/features/lock/lockStore'),
    import('@/features/lock/authFlow'),
  ]);
  if (useLock.getState().mode !== 'open') return ui.toast(t.sync.linkLocked);
  if (isServerConfigured() !== false) return ui.toast(t.sync.linkRefused);
  if (useSync.getState().code !== code) useSync.getState().enable(code);
  ui.toast(t.sync.joined);
}
