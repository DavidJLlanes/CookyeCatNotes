// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncAdapter, SyncChange } from '@/data';
import { deriveSpace, openRecord, seal, sealRecord } from './crypto';

vi.stubEnv('VITE_PUSH_API', '/api');

type Item = { key: string; rev: number; deleted: boolean; blob: string | null; seq: number };
type Mods = { engine: typeof import('./syncEngine'); store: typeof import('./syncStore') };

const flush = async (ms = 50): Promise<void> => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, ms / 10));
};

function fakeAdapter() {
  const applied: SyncChange[][] = [];
  const adapter: SyncAdapter & { applied: SyncChange[][]; marked: number; outbox: SyncChange[] } = {
    applied,
    marked: 0,
    outbox: [],
    pendingChanges: async () => adapter.outbox.slice(),
    ackChanges: async (c) => {
      adapter.outbox = adapter.outbox.filter((o) => !c.some((x) => x.key === o.key));
    },
    applyRemote: async (c) => (applied.push(c), false),
    healMedia: async () => {},
    markAllChanged: async () => void (adapter.marked += 1),
    outbid: async () => {},
    pendingCount: async () => adapter.outbox.length,
    isEmpty: async () => false,
    onLocalChange: () => () => {},
  };
  return adapter;
}

/** In-memory server: spaces by id; `hold` makes a space's GETs wait until released. */
function fakeServer() {
  const spaces = new Map<string, Item[]>();
  const holds = new Map<string, Promise<void>>();
  const pushed: { space: string; keys: string[] }[] = [];
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    const m = /\/sync\/([a-f0-9]+)(?:\?.*since=(\d+))?/.exec(input)!;
    const space = m[1]!;
    if (init?.method === 'POST') {
      pushed.push({ space, keys: (JSON.parse(init.body as string) as { items: Item[] }).items.map((i) => i.key) });
      return new Response(JSON.stringify({ seq: 1 }));
    }
    const hold = holds.get(space);
    if (hold) {
      await Promise.race([
        hold,
        new Promise((_, rej) => init?.signal?.addEventListener('abort', () => rej(new DOMException('', 'AbortError')))),
      ]);
    }
    const since = Number(m[2] ?? 0);
    const items = (spaces.get(space) ?? []).filter((i) => i.seq > since);
    const seq = Math.max(0, ...(spaces.get(space) ?? []).map((i) => i.seq));
    return new Response(JSON.stringify({ seq, more: false, items }));
  });
  return { spaces, holds, pushed };
}

let m: Mods;
let stop: (() => void) | undefined;
beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  m = { engine: await import('./syncEngine'), store: await import('./syncStore') };
});
afterEach(() => {
  stop?.();
  stop = undefined;
});

const CODE_A = 'a'.repeat(32);
const CODE_B = 'b'.repeat(32);

describe('sync engine', () => {
  it('does not skip a record it cannot decrypt: reports it and retries it next run', async () => {
    const srv = fakeServer();
    const s = await deriveSpace(CODE_A);
    const good = async (key: string, seq: number): Promise<Item> => ({
      key,
      rev: 1,
      deleted: false,
      blob: await seal(s.key, key, { id: key.slice(2) }),
      seq,
    });
    srv.spaces.set(s.spaceId, [
      await good('n:a', 1),
      { key: 'n:b', rev: 1, deleted: false, blob: 'QUJDREVG', seq: 2 },
      await good('n:c', 3),
    ]);
    m.store.useSync.setState({ code: CODE_A, cursor: 0, needsFullUpload: false });
    const adapter = fakeAdapter();
    stop = m.engine.startSyncEngine(adapter);
    await flush();
    const st = m.store.useSync.getState();
    expect(st.status).toBe('error'); // never "Sincronizado" with a record left behind
    expect(st.retryFrom).toBe(1);
    expect(st.unreadable).toBe(1);
    expect(adapter.applied.flat().map((c) => c.key)).toEqual(['n:a', 'n:c']);

    // The record becomes readable (e.g. re-uploaded): the next run fetches it again.
    srv.spaces.get(s.spaceId)![1] = await good('n:b', 2);
    window.dispatchEvent(new Event('online'));
    await flush();
    expect(adapter.applied.flat().map((c) => c.key)).toContain('n:b');
    expect(m.store.useSync.getState()).toMatchObject({ status: 'synced', retryFrom: null, unreadable: 0 });
  });

  it('switching the sync code mid-request never lets the old space leak into the new one', async () => {
    const srv = fakeServer();
    const a = await deriveSpace(CODE_A);
    const b = await deriveSpace(CODE_B);
    srv.spaces.set(a.spaceId, [
      { key: 'n:old', rev: 1, deleted: false, blob: await seal(a.key, 'n:old', {}), seq: 50 },
    ]);
    srv.spaces.set(b.spaceId, [{ key: 'n:new', rev: 1, deleted: false, blob: await seal(b.key, 'n:new', {}), seq: 3 }]);
    let release!: () => void;
    srv.holds.set(a.spaceId, new Promise<void>((r) => (release = r)));

    m.store.useSync.setState({ code: CODE_A, cursor: 0, needsFullUpload: false });
    const adapter = fakeAdapter();
    adapter.outbox = [{ key: 'n:mine', rev: 7, data: { id: 'mine' } as never }];
    stop = m.engine.startSyncEngine(adapter);
    await flush();
    // Old space's pull is in flight; the code changes now.
    m.store.useSync.getState().enable(CODE_B);
    release();
    await flush(100);

    const st = m.store.useSync.getState();
    expect(adapter.applied.flat().map((c) => c.key)).toEqual(['n:new']); // nothing from the old space
    expect(st.cursor).toBe(3); // the new space's cursor, not the old one's 50
    expect(st.needsFullUpload).toBe(false);
    expect(adapter.marked).toBe(1); // the join upload happened for the new space
    expect(srv.pushed.map((p) => p.space)).toEqual([b.spaceId]); // pending change went to the NEW space
    expect(st.status).toBe('synced');
  });

  it('applies only deletions sealed with the sync code; a forged one is outbid, never applied', async () => {
    const srv = fakeServer();
    const s = await deriveSpace(CODE_A);
    srv.spaces.set(s.spaceId, [
      // Someone who only knows the space id: no tombstone, absurd revision.
      { key: 'n:victim', rev: Number.MAX_SAFE_INTEGER, deleted: true, blob: null, seq: 1 },
      // A tombstone sealed for another revision is forged too.
      { key: 'n:moved', rev: 9, deleted: true, blob: await sealRecord(s.key, 'n:moved', 8, null), seq: 2 },
      // A real deletion from one of David's devices.
      { key: 'n:gone', rev: 5, deleted: true, blob: await sealRecord(s.key, 'n:gone', 5, null), seq: 3 },
    ]);
    m.store.useSync.setState({ code: CODE_A, cursor: 0, needsFullUpload: false });
    const adapter = fakeAdapter();
    const outbid: string[] = [];
    adapter.outbid = async (items) => void outbid.push(...items.map((i) => i.key));
    stop = m.engine.startSyncEngine(adapter);
    await flush();
    expect(adapter.applied.flat()).toEqual([{ key: 'n:gone', rev: 5, data: null }]);
    expect(outbid).toEqual(['n:victim', 'n:moved']);
  });

  it('seals revisions: an old blob replayed under a newer revision does not open', async () => {
    const s = await deriveSpace(CODE_A);
    const blob = await sealRecord(s.key, 'n:x', 3, { id: 'x', title: 'old' });
    expect(await openRecord(s.key, { key: 'n:x', rev: 3, deleted: false, blob })).toEqual({ ok: true, data: { id: 'x', title: 'old' } });
    expect(await openRecord(s.key, { key: 'n:x', rev: 99, deleted: false, blob })).toEqual({ ok: false, forged: false });
    expect(await openRecord(s.key, { key: 'n:x', rev: 3, deleted: true, blob })).toEqual({ ok: false, forged: true });
  });

  it('keeps a change the server refused (it holds a newer one) and sends it again after pulling', async () => {
    const s = await deriveSpace(CODE_A);
    const bodies: { items: { key: string; rev: number }[]; token?: string }[] = [];
    let gets = 0;
    vi.stubGlobal('fetch', async (_input: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const body = JSON.parse(init.body as string) as (typeof bodies)[number];
        bodies.push(body);
        return new Response(JSON.stringify({ seq: 1, rejected: bodies.length === 1 ? ['n:list'] : [] }));
      }
      gets += 1;
      return new Response(JSON.stringify({ seq: 0, more: false, items: [] }));
    });
    m.store.useSync.setState({ code: CODE_A, cursor: 0, needsFullUpload: false });
    const adapter = fakeAdapter();
    adapter.outbox = [{ key: 'n:list', rev: 7, data: { id: 'list' } as never }];
    stop = m.engine.startSyncEngine(adapter);
    await flush(100);
    expect(bodies.map((b) => b.items.map((i) => i.key))).toEqual([['n:list'], ['n:list']]);
    expect(bodies[0]!.token).toBe(s.writeToken);
    expect(gets).toBeGreaterThanOrEqual(3); // pulled again before resending
    expect(adapter.outbox).toEqual([]);
    expect(m.store.useSync.getState().status).toBe('synced');
  });

  it('a #sync= link never switches spaces or uploads by itself: it only offers to join', async () => {
    const srv = fakeServer();
    m.store.useSync.getState().enable(CODE_A);
    m.store.useSync.getState().fullUploadDone(CODE_A);
    window.location.hash = `#sync=${CODE_B}`;
    const adapter = fakeAdapter();
    stop = m.engine.startSyncEngine(adapter);
    await flush(200);
    const other = (await deriveSpace(CODE_B)).spaceId;
    expect(m.store.useSync.getState().code).toBe(CODE_A);
    expect(srv.pushed.some((p) => p.space === other)).toBe(false);
    expect(adapter.marked).toBe(0);
    expect(window.location.hash).toBe('');
    const { useUi } = await import('@/features/shell/uiStore');
    expect(useUi.getState().toasts.at(-1)?.action).toBeTruthy();
  });
});

