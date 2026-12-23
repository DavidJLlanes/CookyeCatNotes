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

describe('changing or removing the password needs the server', () => {
  it('offline, a change is refused instead of saved only here', async () => {
    await m.flow.create('viejaClave123');
    await m.flow.verifyCurrent('viejaClave123');
    down = true;
    await expect(m.flow.change('nuevaClave456')).rejects.toMatchObject({ reason: 'needs-server' });
    down = false;
    // The old password still works everywhere, and the change can be retried.
    await m.flow.unlock('viejaClave123');
    await m.flow.change('nuevaClave456');
    await m.flow.unlock('nuevaClave456');
    await expect(m.flow.unlock('viejaClave123')).rejects.toMatchObject({ reason: 'wrong' });
  }, 60_000);

  it('offline, checking the current password or removing it is refused too', async () => {
    down = true;
    await expect(m.flow.verifyCurrent('nuevaClave456')).rejects.toMatchObject({ reason: 'needs-server' });
    await expect(m.flow.remove('nuevaClave456')).rejects.toMatchObject({ reason: 'needs-server' });
    expect(m.pw.passwordState()).toBe('on');
    down = false;
  }, 60_000);
});

describe('session kept for a biometric unlock', () => {
  it('a parked session comes back; a plain sign-out leaves nothing to bring back', async () => {
    expect(m.srv.hasSession()).toBe(true);
    m.srv.forgetSession({ park: true });
    expect(m.srv.hasSession()).toBe(false);
    expect(m.srv.resumeSession()).toBe(true);
    expect(m.srv.hasSession()).toBe(true);
    m.srv.forgetSession({ park: true });
    m.srv.forgetSession();
    expect(m.srv.resumeSession()).toBe(false);
    expect(m.srv.hasSession()).toBe(false);
  });
});
