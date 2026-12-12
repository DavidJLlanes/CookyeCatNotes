import assert from 'node:assert/strict';
import { mkdtemp, readdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createApp, isPushEndpoint, clientIp, MAX_DEVICES } from '../src/app.js';
import { AuthStore } from '../src/auth.js';
import { Store } from '../src/store.js';
import { LIMITS, SyncStore } from '../src/sync.js';

async function setup(extra = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-sec-'));
  const store = new Store(dir);
  await store.load();
  const sent = [];
  const config = { basePath: '/notas-api', allowOrigin: 'https://djl.com.es', maxBodyBytes: 64 * 1024, maxSyncBodyBytes: 1024 * 1024, ...extra.config };
  const { server, tick } = createApp({
    config,
    store,
    sync: new SyncStore(dir),
    auth: extra.auth,
    publicKey: 'P',
    send: async (s) => sent.push(s.endpoint),
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/notas-api`;
  const call = (method, path, body, headers = {}) =>
    fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { dir, store, server, tick, call, sent };
}

test('push endpoints are limited to real push services (no SSRF)', () => {
  assert.ok(isPushEndpoint('https://fcm.googleapis.com/fcm/send/abc'));
  assert.ok(isPushEndpoint('https://web.push.apple.com/QK'));
  assert.ok(isPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x'));
  assert.ok(isPushEndpoint('https://wns2-par02p.notify.windows.com/w/?token=x'));
  for (const bad of [
    'http://fcm.googleapis.com/x',
    'https://127.0.0.1/x',
    'https://localhost:8787/notas-api/health',
    'https://169.254.169.254/latest/meta-data',
    'https://evilfcm.googleapis.com.attacker.net/x',
    'https://fcm.googleapis.com:8443/x',
    'https://user:pw@fcm.googleapis.com/x',
    'https://push.apple.com.evil.org/x',
    'not a url',
    42,
  ])
    assert.equal(isPushEndpoint(bad), false, String(bad));
});

test('API refuses subscriptions to other hosts and never sends to them', async () => {
  const { server, call, sent, tick } = await setup();
  const evil = { endpoint: 'https://169.254.169.254/latest', keys: { p256dh: 'k', auth: 'a' } };
  assert.equal((await call('PUT', '/reminders', { subscription: evil, reminders: [] })).status, 400);
  assert.equal((await call('POST', '/push/test', { subscription: evil })).status, 400);
  await tick();
  assert.deepEqual(sent, []);
  server.close();
});

test('the number of registered devices is capped', async () => {
  const { server, store, call } = await setup({ config: { pushHosts: ['push.example'] } });
  for (let i = 0; i < MAX_DEVICES; i++)
    store.devices.set(`https://push.example/${i}`, { subscription: {}, reminders: [{ at: 1 }], sent: {}, updatedAt: Date.now() });
  const sub = { endpoint: 'https://push.example/new', keys: { p256dh: 'k', auth: 'a' } };
  assert.equal((await call('PUT', '/reminders', { subscription: sub, reminders: [] })).status, 507);
  // A device already known can still update its reminders.
  const known = { endpoint: 'https://push.example/1', keys: { p256dh: 'k', auth: 'a' } };
  assert.equal((await call('PUT', '/reminders', { subscription: known, reminders: [] })).status, 200);
  server.close();
});

test('errors: bad JSON is 400, internal errors do not leak details, nosniff on every answer', async () => {
  const { server, call } = await setup();
  const res = await fetch(`${server.address && `http://127.0.0.1:${server.address().port}`}/notas-api/reminders`, { method: 'PUT', body: '{nope' });
  assert.equal(res.status, 400);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(await res.json(), { error: 'invalid json' });
  const bad = await call('PUT', '/reminders', { subscription: { endpoint: 'https://push.example/x' }, reminders: 'x' });
  assert.equal(bad.status, 400);
  server.close();
});

test('brute force: misses lock out the attacking IP, not David', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-sec-auth-'));
  let clock = 1_000_000;
  const auth = new AuthStore(dir, () => clock);
  await auth.load();
  const good = 'a'.repeat(64);
  const wrong = 'b'.repeat(64);
  await auth.setup({ salt: 'c2FsdHNhbHQ=', authKey: good, vault: null });
  const { server, call } = await setup({ auth });
  const login = (key, ip) => call('POST', '/auth/login', { authKey: key }, { 'X-Real-IP': ip });

  for (let i = 0; i < 5; i++) assert.equal((await login(wrong, '203.0.113.9')).status, 401);
  assert.equal((await login(good, '203.0.113.9')).status, 429); // the attacker waits…
  assert.equal((await login(good, '198.51.100.7')).status, 200); // …David does not
  clock += 31_000;
  assert.equal((await login(good, '203.0.113.9')).status, 200);
  server.close();
});

test('brute force from many IPs trips a global limit that cannot lock David out', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-sec-auth-'));
  const auth = new AuthStore(dir, () => 5_000_000);
  await auth.load();
  await auth.setup({ salt: 'c2FsdHNhbHQ=', authKey: 'a'.repeat(64), vault: null });
  for (let i = 0; i < 50; i++) await assert.rejects(auth.verify('b'.repeat(64), `10.0.${i >> 8}.${i & 255}`), { status: 401 });
  // Addresses that already missed wait, even with the right key…
  await assert.rejects(auth.verify('a'.repeat(64), '10.0.0.1'), { status: 429 });
  // …a fresh one gets a single try: a miss holds it back as long as the net…
  await assert.rejects(auth.verify('b'.repeat(64), '10.9.9.8'), { status: 401 });
  await assert.rejects(auth.verify('b'.repeat(64), '10.9.9.8'), { status: 429 });
  // …and David's own address still gets in.
  await auth.verify('a'.repeat(64), '10.9.9.9');
});

test('X-Real-IP is only trusted from the local reverse proxy', () => {
  assert.equal(clientIp({ socket: { remoteAddress: '127.0.0.1' }, headers: { 'x-real-ip': '1.2.3.4' } }), '1.2.3.4');
  assert.equal(clientIp({ socket: { remoteAddress: '8.8.8.8' }, headers: { 'x-real-ip': '1.2.3.4' } }), '8.8.8.8');
  assert.equal(clientIp({ socket: { remoteAddress: '::1' }, headers: {} }), '::1');
});

test('sync: strangers cannot create unlimited spaces; reading never creates one', async () => {
  const { dir, server, call } = await setup();
  const item = [{ key: 'n:a', rev: 1, deleted: false, blob: 'QUJD' }];
  for (let i = 0; i < LIMITS.maxSpaces; i++) {
    const id = i.toString(16).padStart(64, '0');
    assert.equal((await call('POST', `/sync/${id}`, { items: item })).status, 200);
  }
  assert.equal((await call('GET', `/sync/${'f'.repeat(64)}?since=0`)).status, 200);
  assert.equal((await call('POST', `/sync/${'e'.repeat(64)}`, { items: item })).status, 507);
  // Existing spaces keep working.
  assert.equal((await call('POST', `/sync/${'0'.repeat(64)}`, { items: [{ ...item[0], rev: 2 }] })).status, 200);
  const files = await readdir(join(dir, 'sync'));
  assert.equal(files.filter((f) => f.endsWith('.json')).length, LIMITS.maxSpaces);
  assert.equal((await stat(join(dir, 'sync', files[0]))).mode & 0o077, 0, 'space files are private');
  server.close();
});

test('sync: a space refuses to grow past what can still be saved', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-sec-sync-'));
  const sync = new SyncStore(dir);
  const saved = { ...LIMITS };
  try {
    LIMITS.maxSpaceChars = 20;
    const id = 'a'.repeat(64);
    await sync.push(id, [{ key: 'm:1', rev: 1, deleted: false, blob: 'A'.repeat(16) }]);
    await assert.rejects(sync.push(id, [{ key: 'm:2', rev: 1, deleted: false, blob: 'B'.repeat(8) }]), { status: 413 });
    // Deleting frees room.
    await sync.push(id, [{ key: 'm:1', rev: 2, deleted: true }]);
    await sync.push(id, [{ key: 'm:2', rev: 1, deleted: false, blob: 'B'.repeat(8) }]);
    const reloaded = new SyncStore(dir);
    assert.equal((await reloaded.pull(id, 0, true)).items.length, 2);
  } finally {
    Object.assign(LIMITS, saved);
  }
});

test('sync: once there is a password, opening a NEW space needs it', async () => {
  const authDir = await mkdtemp(join(tmpdir(), 'ccn-sec-auth-'));
  const auth = new AuthStore(authDir);
  await auth.load();
  const key = 'a'.repeat(64);
  await auth.setup({ salt: 'c2FsdHNhbHQ=', authKey: key, vault: null });
  const { server, call } = await setup({ auth });
  const item = [{ key: 'n:a', rev: 1, deleted: false, blob: 'QUJD' }];
  const mine = '1'.repeat(64);
  assert.equal((await call('POST', `/sync/${mine}`, { items: item })).status, 401);
  assert.equal((await call('POST', `/sync/${mine}`, { items: item, authKey: 'b'.repeat(64) })).status, 401);
  assert.equal((await call('POST', `/sync/${mine}`, { items: item, authKey: key })).status, 200);
  // A space without a write token (opened without one, as before 1.21) needs
  // the password for every write while there is one: its id alone is not enough.
  assert.equal((await call('POST', `/sync/${mine}`, { items: [{ ...item[0], rev: 2 }] })).status, 401);
  assert.equal((await call('POST', `/sync/${mine}`, { items: [{ ...item[0], rev: 2 }], authKey: key })).status, 200);
  // Empty pushes and reads never open a space, so they don't ask for it.
  assert.equal((await call('POST', `/sync/${'2'.repeat(64)}`, { items: [] })).status, 200);
  assert.equal((await call('GET', `/sync/${'2'.repeat(64)}?since=0`)).status, 200);
  server.close();
});

test('push test to an unknown device takes the app password', async () => {
  const authDir = await mkdtemp(join(tmpdir(), 'ccn-sec-auth-'));
  const auth = new AuthStore(authDir);
  await auth.load();
  const key = 'a'.repeat(64);
  await auth.setup({ salt: 'c2FsdHNhbHQ=', authKey: key, vault: null });
  const { server, call, sent } = await setup({ auth });
  const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'k', auth: 'a' } };
  assert.equal((await call('POST', '/push/test', { subscription: sub })).status, 401);
  assert.equal((await call('POST', '/push/test', { subscription: sub, authKey: key })).status, 200);
  assert.deepEqual(sent, [sub.endpoint]);
  server.close();
});

test('after the password is removed, setting a new one takes a sync space write token', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-sec-auth-'));
  const auth = new AuthStore(dir);
  await auth.load();
  const key = 'a'.repeat(64);
  await auth.setup({ salt: 'c2FsdHNhbHQ=', authKey: key, vault: null });
  const sync = new SyncStore(dir);
  const space = 'c'.repeat(64);
  const token = '5'.repeat(64);
  await sync.push(space, [{ key: 'n:a', rev: 1, deleted: false, blob: 'QUJD' }], { claim: token });
  await auth.remove({ authKey: key }, 'x');
  const prove = (s, t) => sync.checkWrite(s, t);
  const fresh = { salt: 'c2FsdHNhbHQ=', authKey: 'b'.repeat(64), vault: null };
  await assert.rejects(auth.setup(fresh, prove), { status: 403 });
  await assert.rejects(auth.setup({ ...fresh, space }, prove), { status: 403 });
  await assert.rejects(auth.setup({ ...fresh, space, token: '6'.repeat(64) }, prove), { status: 403 });
  await auth.setup({ ...fresh, space, token }, prove);
  assert.equal(auth.configured, true);
});
