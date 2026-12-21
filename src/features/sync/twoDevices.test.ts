// @vitest-environment jsdom
import { mkdtemp } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssetPart, Photo } from '@/core/media';
import { createNote, type Note } from '@/core/note';
import { NotesDatabase } from '@/data/db';
import { DexieNotesRepository } from '@/data/repository';

/** Two devices (real engine, real storage) against the real sync server. */
vi.stubEnv('VITE_PUSH_API', '/api');

const CODE = 'c'.repeat(32);
const server = (file: string): Promise<Record<string, any>> => import(/* @vite-ignore */ resolve('server/src', file));
const realFetch = globalThis.fetch;

let base = '';
let http: { close(): void; closeAllConnections(): void } | null = null;
const cleanup: (() => void | Promise<void>)[] = [];

/** Starts a server on an empty folder (a second call is a server that lost everything). */
async function boot(): Promise<{ sync: any }> {
  http?.closeAllConnections();
  http?.close();
  const [{ createApp }, { Store }, { SyncStore }] = await Promise.all([server('app.js'), server('store.js'), server('sync.js')]);
  const dir = await mkdtemp(join(tmpdir(), 'ccn-two-'));
  const store = new Store(dir);
  await store.load();
  const sync = new SyncStore(dir);
  const config = { basePath: '/notas-api', maxBodyBytes: 512 * 1024, maxSyncBodyBytes: 1024 * 1024 };
  const app = createApp({ config, store, sync, publicKey: 'P', send: async () => {} });
  await new Promise<void>((r) => app.server.listen(0, '127.0.0.1', () => r()));
  http = app.server;
  base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}/notas-api`;
  return { sync };
}

/** Loses the server's answer to the next upload that contains `key` (the upload itself arrives). */
let loseAnswerTo: string | null = null;

class Device {
  readonly db = new NotesDatabase('two-' + crypto.randomUUID());
  readonly repo = new DexieNotesRepository(this.db);
  private engine!: typeof import('./syncEngine');
  store!: typeof import('./syncStore');

  static async create(): Promise<Device> {
    const d = new Device();
    vi.resetModules();
    localStorage.clear();
    d.engine = await import('./syncEngine');
    d.store = await import('./syncStore');
    d.store.useSync.setState({ code: CODE, cursor: 0, needsFullUpload: true });
    cleanup.push(() => d.db.delete());
    return d;
  }

  get state() {
    return this.store.useSync.getState();
  }

  /** One sync run from start to end. */
  async sync(): Promise<void> {
    this.state.setStatus('off');
    const stop = this.engine.startSyncEngine(this.repo);
    await vi.waitFor(() => expect(['synced', 'error', 'offline']).toContain(this.state.status), { timeout: 8000, interval: 5 });
    stop();
  }

  note(id: string): Promise<Note | undefined> {
    return this.db.notes.get(id);
  }

  async edit(id: string, change: Partial<Note>): Promise<void> {
    const n = (await this.note(id))!;
    await this.repo.putNotes([{ ...n, ...change, updatedAt: Math.max(Date.now(), n.updatedAt + 1) }]);
  }
}

const photo: Photo = { id: 'pic', mime: 'image/webp', parts: 2, kind: 'photo', width: 8, height: 5, caption: '', strokes: [] };
const parts: AssetPart[] = [
  { id: 'pic_0', assetId: 'pic', index: 0, data: btoa('ABC') },
  { id: 'pic_1', assetId: 'pic', index: 1, data: btoa('DEF') },
];
const words = (text: string): Partial<Note> => ({ text, doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] } });

beforeEach(async () => {
  loseAnswerTo = null;
  vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
    const { signal: _signal, ...rest } = init;
    const res = await realFetch(input.replace('/api', base), rest);
    if (loseAnswerTo && typeof init.body === 'string' && init.body.includes(`"${loseAnswerTo}"`)) {
      loseAnswerTo = null;
      throw new TypeError('network lost');
    }
    return res;
  });
  await boot();
});
afterEach(async () => {
  for (const f of cleanup.splice(0)) await f();
  http?.closeAllConnections();
  http?.close();
  http = null;
});

describe('dos dispositivos con el servidor real', () => {
  it('un dispositivo que se une a un espacio con notas acaba sincronizado y sin nada pendiente', async () => {
    const a = await Device.create();
    await a.repo.putNotes([createNote('n1', 1, { title: 'uno', media: [photo] })], parts);
    await a.repo.putLabel({ id: 'l1', name: 'Casa', createdAt: 1 });
    await a.sync();
    const b = await Device.create();
    await b.sync();
    expect((await b.note('n1'))?.title).toBe('uno');
    expect(await b.repo.pendingCount()).toBe(0);
    expect(b.state.status).toBe('synced');
  });

  it('si se pierde la respuesta de una subida, etiquetas y fotos no se quedan pendientes para siempre', async () => {
    const a = await Device.create();
    await a.sync();
    await a.repo.putNotes([createNote('n1', 1, { media: [photo] })], parts);
    await a.repo.putLabel({ id: 'l1', name: 'Casa', createdAt: 1 });
    loseAnswerTo = 'l:l1';
    await a.sync();
    await a.sync();
    expect(await a.repo.pendingCount()).toBe(0);
    expect(a.state.status).toBe('synced');
  });

  it('si el servidor pierde sus datos, el dispositivo vuelve a subirlo todo', async () => {
    const a = await Device.create();
    await a.repo.putNotes([createNote('n1', 1, { title: 'uno', media: [photo] })], parts);
    await a.sync();
    await boot();
    await a.sync();
    const b = await Device.create();
    await b.sync();
    expect((await b.note('n1'))?.title).toBe('uno');
    expect((await b.repo.readAsset(photo))?.size).toBe(6);
  });

  it('una nota borrada en un dispositivo y editada en otro conserva su foto en todos', async () => {
    const a = await Device.create();
    await a.repo.putNotes([createNote('n1', 1, { media: [photo] })], parts);
    await a.sync();
    const b = await Device.create();
    await b.sync();
    await a.repo.deleteNotes(['n1']);
    await b.edit('n1', words('editada sin conexión'));
    await a.sync();
    await b.sync();
    expect((await b.note('n1'))?.text).toBe('editada sin conexión');
    expect((await b.repo.readAsset(photo))?.size).toBe(6);
    await a.sync();
    expect((await a.repo.readAsset(photo))?.size).toBe(6);
  });

  it('si la papelera caducada de un dispositivo borra una nota ya recuperada en otro, vuelve con su foto', async () => {
    const a = await Device.create();
    await a.repo.putNotes([createNote('n1', 1, { trashedAt: 5, media: [photo] })], parts);
    await a.sync();
    const b = await Device.create();
    await b.sync();
    await a.edit('n1', { trashedAt: null });
    await a.sync();
    await b.repo.deleteNotes(['n1']);
    await b.sync();
    expect((await b.note('n1'))?.trashedAt).toBeNull();
    expect((await b.repo.readAsset(photo))?.size).toBe(6);
    await a.sync();
    expect((await a.repo.readAsset(photo))?.size).toBe(6);
    expect(b.state.status).toBe('synced');
  });

  it('recuperar una nota borrada desde otro dispositivo trae también su foto', async () => {
    const a = await Device.create();
    await a.repo.putNotes([createNote('n1', 1, { media: [photo] })], parts);
    await a.sync();
    const b = await Device.create();
    await b.sync();
    await a.repo.deleteNotes(['n1']);
    await a.sync();
    await b.sync();
    expect(await b.note('n1')).toBeUndefined();
    expect(await b.repo.restoreGraveyard()).toBe(1);
    expect((await b.repo.readAsset(photo))?.size).toBe(6);
    await b.sync();
    await a.sync();
    expect((await a.repo.readAsset(photo))?.size).toBe(6);
  });

  it('borrar una nota con foto no deja restos en el otro dispositivo cuando caduca', async () => {
    const a = await Device.create();
    await a.repo.putNotes([createNote('n1', 1, { media: [photo] }), createNote('n2', 1)], parts);
    await a.sync();
    const b = await Device.create();
    await b.sync();
    await a.repo.deleteNotes(['n1']);
    await a.sync();
    await b.sync();
    await b.db.graveyard.update('n1', { deletedAt: 1 });
    await a.edit('n2', { title: 'x' });
    await a.sync();
    await b.sync();
    expect(await b.db.mediaParts.count()).toBe(0);
    expect(await b.db.graveyard.count()).toBe(0);
  });

  it('una nota demasiado grande no impide que se sincronice lo demás', async () => {
    const a = await Device.create();
    await a.sync();
    await a.repo.putNotes([createNote('a-big', 1, words('x'.repeat(900_000))), createNote('b-small', 1, { title: 'pequeña' })]);
    await a.sync();
    expect(a.state.status).toBe('error');
    const b = await Device.create();
    await b.sync();
    expect((await b.note('b-small'))?.title).toBe('pequeña');
  });

  it('una nota larga (100 000 letras) se sincroniza', async () => {
    const a = await Device.create();
    await a.repo.putNotes([createNote('long', 1, words('palabra '.repeat(19_000)))]);
    await a.sync();
    const b = await Device.create();
    await b.sync();
    expect((await b.note('long'))?.text.length).toBe(152_000);
  });
});
