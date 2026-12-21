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
  const config = { basePath: '/notas-api', allowOrigin: 'https://djl.com.es', maxBodyBytes: 512 * 1024, pushHosts: ['push.example'] };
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
  // The words never stay on the server: the device fills them in.
  assert.deepEqual(sent, [['https://push.example/abc', { id: 'n1', title: '', body: '' }]]);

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
  const config = { basePath: '/notas-api', allowOrigin: 'https://djl.com.es', maxBodyBytes: 512 * 1024, pushHosts: ['push.example'] };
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

async function setup(send) {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-'));
  const store = new Store(dir);
  await store.load();
  const clock = { t: 2_000_000 };
  const config = { basePath: '/notas-api', allowOrigin: 'https://djl.com.es', maxBodyBytes: 512 * 1024, pushHosts: ['push.example'] };
  const { server, tick } = createApp({ config, store, publicKey: 'PUB', now: () => clock.t, send });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/notas-api`;
  const call = (method, path, body) =>
    fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { dir, store, clock, server, tick, call };
}
const subscription = { endpoint: 'https://push.example/dev', keys: { p256dh: 'k', auth: 'a' } };

test('temporary push failures are retried and reported, without rolling repeats twice', async () => {
  let fail = 2;
  const sent = [];
  const { store, clock, server, tick, call } = await setup(async (s, p) => {
    if (fail-- > 0) throw Object.assign(new Error('boom'), { statusCode: 503, body: 'busy' });
    sent.push(JSON.parse(p).id);
  });
  await call('PUT', '/reminders', { subscription, reminders: [{ id: 'd', at: clock.t + 1000, repeat: 'daily', title: 'x', body: '' }] });
  clock.t += 2000;
  await tick();
  assert.deepEqual(sent, []);
  let status = await (await call('POST', '/push/status', { endpoint: subscription.endpoint })).json();
  assert.equal(status.known, true);
  assert.equal(status.lastError.status, 503);
  assert.equal(status.lastError.message, 'busy');
  await tick();
  await tick();
  assert.deepEqual(sent, ['d']);
  await tick();
  assert.deepEqual(sent, ['d']);
  // Only the next daily occurrence is left.
  const left = store.devices.get(subscription.endpoint).reminders;
  assert.equal(left.length, 1);
  assert.equal(left[0].repeat, 'daily');
  status = await (await call('POST', '/push/status', { endpoint: subscription.endpoint })).json();
  assert.equal(status.lastOkAt, clock.t);
  assert.equal(typeof status.timeZone, 'string');
  server.close();
});

test('a subscription the push service dropped is reported as expired so the app resubscribes', async () => {
  const { clock, server, tick, call } = await setup(async () => {
    throw Object.assign(new Error('gone'), { statusCode: 410 });
  });
  await call('PUT', '/reminders', { subscription, reminders: [{ id: 'n', at: clock.t + 10, repeat: 'none' }] });
  clock.t += 100;
  await tick();
  const again = await call('PUT', '/reminders', { subscription, reminders: [] });
  assert.equal(again.status, 410);
  const fresh = { ...subscription, endpoint: 'https://push.example/new' };
  assert.equal((await call('PUT', '/reminders', { subscription: fresh, reminders: [] })).status, 200);
  server.close();
});

test('test push is sent at once and surfaces push service errors', async () => {
  const sent = [];
  const { server, call } = await setup(async (s, p) => {
    sent.push(JSON.parse(p));
  });
  const ok = await call('POST', '/push/test', { subscription, body: 'hola' });
  assert.equal(ok.status, 200);
  assert.equal(sent[0].test, true);
  assert.equal((await call('POST', '/push/test', { subscription })).status, 429);
  const later = await call('POST', '/push/test', { subscription: { ...subscription, endpoint: 'https://push.example/l' }, delayMs: 60_000 });
  assert.equal(later.status, 202);
  server.close();

  const s2 = await setup(async () => {
    throw Object.assign(new Error('x'), { statusCode: 403, body: '{"reason":"BadJwtToken"}' });
  });
  const bad = await s2.call('POST', '/push/test', { subscription });
  assert.equal(bad.status, 502);
  assert.deepEqual(await bad.json(), { error: '{"reason":"BadJwtToken"}', status: 403 });
  s2.server.close();
});

test('devices without reminders stay registered for the diagnostics', async () => {
  const { server, call } = await setup(async () => {});
  await call('PUT', '/reminders', { subscription, reminders: [] });
  const st = await (await call('POST', '/push/status', { endpoint: subscription.endpoint })).json();
  assert.equal(st.known, true);
  assert.equal(st.count, 0);
  const unknown = await (await call('POST', '/push/status', { endpoint: 'https://push.example/zzz' })).json();
  assert.equal(unknown.known, false);
  server.close();
});

test('the server computes repeats in Madrid time by default', async () => {
  const saved = process.env.TZ;
  delete process.env.TZ;
  await import('../src/config.js?tz');
  assert.equal(process.env.TZ, 'Europe/Madrid');
  // 9:00 the day before the October DST change → 9:00 local the next day (25 h later).
  const { nextOccurrence } = await import('../src/schedule.js');
  const at = new Date('2026-10-24T07:00:00Z').getTime();
  assert.equal(nextOccurrence(at, 'daily') - at, 25 * 3600_000);
  process.env.TZ = saved ?? 'Europe/Madrid';
});

test('a reminder list uploaded while its push is on the way does not send it twice', async () => {
  const store = new Store(await mkdtemp(join(tmpdir(), 'ccn-')));
  await store.load();
  const clock = 1_000_000;
  const config = { basePath: '/notas-api', allowOrigin: 'https://djl.com.es', maxBodyBytes: 512 * 1024, pushHosts: ['push.example'] };
  const subscription = { endpoint: 'https://push.example/abc', keys: { p256dh: 'k', auth: 'a' } };
  const list = () => [{ id: 'n1', at: clock - 10, repeat: 'none', title: '', body: '' }];
  let sent = 0;
  const send = async () => {
    sent += 1;
    await store.upsert(subscription, list(), clock); // the app uploads the same list meanwhile
  };
  const { tick } = createApp({ config, store, publicKey: 'PUB', now: () => clock, send });
  await store.upsert(subscription, list(), clock);
  await tick();
  await tick();
  assert.equal(sent, 1);
});
