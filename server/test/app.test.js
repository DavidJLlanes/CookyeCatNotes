import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createApp } from '../src/app.js';
import { Store } from '../src/store.js';
import { AuthStore } from '../src/auth.js';

test('API stores reminders and the loop delivers them', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-'));
  const store = new Store(dir);
  await store.load();
  let clock = 1_000_000;
  const sent = [];
  const config = { basePath: '/notas-api', allowOrigin: 'https://djl.com.es', maxBodyBytes: 512 * 1024 };
  const { server, tick } = createApp({ config, store, publicKey: 'PUB', now: () => clock, send: async (s, p) => sent.push([s.endpoint, JSON.parse(p)]) });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/notas-api`;

  assert.equal(await (await fetch(`${base}/vapid-public-key`)).text(), 'PUB');
  const subscription = { endpoint: 'https://push.example/abc', keys: { p256dh: 'k', auth: 'a' } };
  const res = await fetch(`${base}/reminders`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription, reminders: [{ id: 'n1', at: clock + 5000, repeat: 'none', title: 'Hola', body: 'Mundo' }] }),
  });
  assert.equal(res.status, 200);
  const bad = await fetch(`${base}/reminders`, { method: 'PUT', body: JSON.stringify({ subscription: { endpoint: 'http://x' } }) });
  assert.equal(bad.status, 400);

  await tick();
  assert.equal(sent.length, 0);
  clock += 6000;
  await tick();
  await tick();
  assert.deepEqual(sent, [['https://push.example/abc', { id: 'n1', title: 'Hola', body: 'Mundo' }]]);

  // Persisted across restarts.
  const reloaded = new Store(dir);
  await reloaded.load();
  assert.ok(reloaded.devices.get('https://push.example/abc').sent['n1:1005000']);
  server.close();
});

test('update requests need the app password', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-'));
  const store = new Store(dir);
  await store.load();
  const auth = new AuthStore(dir);
  await auth.load();
  const authKey = 'a'.repeat(64);
  await auth.setup({ salt: 'c2FsdHNhbHQ=', authKey, vault: null });
  let requests = 0;
  const config = { basePath: '/notas-api', allowOrigin: 'https://djl.com.es', maxBodyBytes: 512 * 1024 };
  const { server } = createApp({ config, store, auth, publicKey: 'PUB', send: async () => {}, requestUpdate: async () => void requests++ });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/notas-api`;
  const ask = (body) => fetch(`${base}/update`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  assert.equal((await ask({ authKey: 'b'.repeat(64) })).status, 401);
  assert.equal((await ask({})).status, 401);
  assert.equal(requests, 0);
  assert.equal((await ask({ authKey })).status, 202);
  assert.equal(requests, 1);
  server.close();
});
