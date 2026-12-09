// @vitest-environment jsdom
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
// The real sync/auth server, so the client is tested against what runs on the VPS.
// @ts-expect-error plain JS module
import { createApp } from '../../../server/src/app.js';
// @ts-expect-error plain JS module
import { AuthStore } from '../../../server/src/auth.js';
// @ts-expect-error plain JS module
import { Store } from '../../../server/src/store.js';

let server: Server;
let dir: string;
let auth: { data: unknown; load(): Promise<void> };
let port = 0;
let down = false;
let htmlInstead = false;

async function startServer(): Promise<void> {
  auth = new AuthStore(dir);
  await auth.load();
  const store = new Store(dir);
  await store.load();
  const config = { basePath: '/notas-api', allowOrigin: 'x', maxBodyBytes: 64 * 1024 };
  ({ server } = createApp({ config, store, auth, publicKey: 'P', send: async () => {} }));
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', () => r()));
  port = (server.address() as { port: number }).port;
}

const realFetch = globalThis.fetch;
type Mods = {
  flow: typeof import('./authFlow');
  srv: typeof import('./serverAuth');
  sync: typeof import('@/features/sync/syncStore');
  pw: typeof import('./password');
};
let m: Mods;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ccn-flow-'));
  await startServer();
  vi.stubEnv('VITE_PUSH_API', `http://127.0.0.1:${port}/notas-api`);
  // A server that is down, restarting, or a proxy answering with an HTML page.
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (down) throw new TypeError('Failed to fetch');
    if (htmlInstead) return new Response('<h1>502</h1>', { status: 200, headers: { 'Content-Type': 'text/html' } });
    return realFetch(input, init);
  }) as typeof fetch;
  m = {
    flow: await import('./authFlow'),
    srv: await import('./serverAuth'),
    sync: await import('@/features/sync/syncStore'),
    pw: await import('./password'),
  };
}, 30_000);

afterAll(async () => {
  globalThis.fetch = realFetch;
  server.close();
  await rm(dir, { recursive: true, force: true });
});

beforeEach(() => {
  down = false;
  htmlInstead = false;
});

describe('server password, signed-in browser', () => {
  it('first browser creates the password and stays signed in with the salt', async () => {
    await m.flow.create('gato1234');
    expect(m.srv.hasSession()).toBe(true);
    expect(m.srv.sessionSalt()).toBeTruthy();
    expect(m.sync.useSync.getState().code).toBeTruthy();
  }, 30_000);

  it('never signs out when the server is down, restarting or behind an error page', async () => {
    down = true;
    expect(await m.flow.reconcile()).toBe('ok');
    down = false;
    htmlInstead = true;
    expect(await m.srv.probe()).toBeNull();
    expect(await m.flow.reconcile()).toBe('ok');
    expect(m.srv.hasSession()).toBe(true);
  });

  it('puts the same password back when the server lost auth.json', async () => {
    const salt = m.srv.sessionSalt();
    const code = m.sync.useSync.getState().code;
    server.close();
    await rm(join(dir, 'auth.json'), { force: true });
    await rm(join(dir, 'auth.json.bak'), { force: true });
    await startServer();
    expect((await m.srv.probe())?.configured).toBe(false);

    expect(await m.flow.reconcile()).toBe('ok');
    expect(await m.srv.probe()).toEqual({ configured: true, salt });
    const keys = await m.srv.sessionKeys();
    const { vault } = await m.srv.api.login(keys!);
    expect((await m.srv.openVault(keys!, vault!)).syncCode).toBe(code);
  }, 30_000);

  it('joins the shared sync space kept in the vault (two browsers end up with the same notes)', async () => {
    const shared = m.sync.useSync.getState().code;
    // This browser drifted into its own space (old versions could do that).
    m.sync.useSync.getState().enable('f'.repeat(64));
    expect(await m.flow.reconcile()).toBe('ok');
    expect(m.sync.useSync.getState().code).toBe(shared);
    expect(m.sync.useSync.getState().needsFullUpload).toBe(true); // its notes go up to the shared space
  });

  it('a second browser that types the password gets the same sync code', async () => {
    const shared = m.sync.useSync.getState().code;
    const session = localStorage.getItem('ccn.auth');
    localStorage.clear();
    m.sync.useSync.getState().disable();
    await m.flow.unlock('gato1234');
    expect(m.sync.useSync.getState().code).toBe(shared);
    expect(localStorage.getItem('ccn.auth')).toBe(session);
  }, 30_000);

  it('unlocking while the server is down still signs the browser in', async () => {
    localStorage.removeItem('ccn.auth');
    down = true;
    await m.flow.unlock('gato1234');
    down = false;
    expect(m.srv.hasSession()).toBe(true);
    expect(await m.flow.reconcile()).toBe('ok');
  }, 30_000);

  it('asks again only when the password really changed on another device', async () => {
    const keys = await m.srv.sessionKeys();
    const salt = m.srv.newSalt();
    const next = await m.srv.deriveKeys('otra-clave', salt);
    await m.srv.api.change(keys!, salt, next, null);
    expect(await m.flow.reconcile()).toBe('changed');
  }, 30_000);
});
