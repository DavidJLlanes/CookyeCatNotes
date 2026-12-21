import assert from 'node:assert/strict';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createApp } from '../src/app.js';
import { AuthStore } from '../src/auth.js';
import { Store } from '../src/store.js';

test('auth: setup once, login, rate limit, change, persistence', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-auth-'));
  let clock = 1_000_000;
  const auth = new AuthStore(dir, () => clock);
  await auth.load();
  const store = new Store(dir);
  await store.load();
  const config = { basePath: '/notas-api', allowOrigin: 'x', maxBodyBytes: 64 * 1024 };
  const { server } = createApp({ config, store, auth, publicKey: 'P', send: async () => {} });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/notas-api/auth`;
  const post = (a, body) => fetch(`${base}/${a}`, { method: 'POST', body: JSON.stringify(body) });
  const k1 = 'a'.repeat(64);
  const k2 = 'b'.repeat(64);

  assert.deepEqual(await (await fetch(base)).json(), { configured: false });
  assert.equal((await post('setup', { salt: 'c2FsdHNhbHQ=', authKey: k1, vault: 'dmF1bHR2YXVsdA==' })).status, 200);
  assert.equal((await post('setup', { salt: 'c2FsdHNhbHQ=', authKey: k2 })).status, 409);
  assert.deepEqual(await (await fetch(base)).json(), { configured: true, salt: 'c2FsdHNhbHQ=' });

  assert.deepEqual(await (await post('login', { authKey: k1 })).json(), { vault: 'dmF1bHR2YXVsdA==' });
  for (let i = 0; i < 5; i++) assert.equal((await post('login', { authKey: k2 })).status, 401);
  assert.equal((await post('login', { authKey: k1 })).status, 429); // cooling down, even with the right key
  clock += 31_000;
  assert.equal((await post('login', { authKey: k1 })).status, 200);

  assert.equal((await post('change', { authKey: k1, salt: 'bmV3c2FsdA==', newAuthKey: k2, vault: null })).status, 200);
  assert.equal((await post('login', { authKey: k1 })).status, 401);
  server.close();

  const reloaded = new AuthStore(dir);
  await reloaded.load();
  assert.deepEqual(await reloaded.login({ authKey: k2 }), { vault: null });
});

test('auth: a damaged auth.json falls back to the previous copy instead of "no password"', async () => {
  const { writeFile, readFile } = await import('node:fs/promises');
  const dir = await mkdtemp(join(tmpdir(), 'ccn-auth-'));
  const k1 = 'a'.repeat(64);
  const auth = new AuthStore(dir);
  await auth.load();
  await auth.setup({ salt: 'c2FsdHNhbHQ=', authKey: k1, vault: null });
  await auth.setVault({ authKey: k1, vault: 'dmF1bHR2YXVsdA==' }); // second save leaves a .bak

  await writeFile(join(dir, 'auth.json'), ''); // cut off mid-write
  const reloaded = new AuthStore(dir);
  await reloaded.load();
  assert.deepEqual(reloaded.status(), { configured: true, salt: 'c2FsdHNhbHQ=' });
  await reloaded.login({ authKey: k1 });
  assert.ok(JSON.parse(await readFile(join(dir, 'auth.json'), 'utf8')).hash, 'repaired on disk');
});

test('auth: removing the password also drops the backup copy', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-auth-'));
  const k1 = 'a'.repeat(64);
  const auth = new AuthStore(dir);
  await auth.load();
  await auth.setup({ salt: 'c2FsdHNhbHQ=', authKey: k1, vault: null });
  await auth.setVault({ authKey: k1, vault: null });
  await auth.remove({ authKey: k1 });
  const reloaded = new AuthStore(dir);
  await reloaded.load();
  assert.deepEqual(reloaded.status(), { configured: false });
});

test('auth: a server that lost its password says so, so browsers never offer to create a different one', async () => {
  const { mkdir, writeFile, rm } = await import('node:fs/promises');
  const dir = await mkdtemp(join(tmpdir(), 'ccn-auth-'));
  const fresh = new AuthStore(dir);
  await fresh.load();
  assert.deepEqual(fresh.status(), { configured: false }); // brand new: create it

  await mkdir(join(dir, 'sync'), { recursive: true });
  await writeFile(join(dir, 'sync', `${'a'.repeat(64)}.json`), '{}');
  const lost = new AuthStore(dir);
  await lost.load();
  assert.deepEqual(lost.status(), { configured: false, lost: true });

  const k1 = 'a'.repeat(64);
  // A stranger who doesn't know any of the synced spaces can't claim it.
  await assert.rejects(lost.setup({ salt: 'c2FsdHNhbHQ=', authKey: k1, vault: null }), { status: 403 });
  await assert.rejects(lost.setup({ salt: 'c2FsdHNhbHQ=', authKey: k1, vault: null, space: 'b'.repeat(64) }), { status: 403 });
  await lost.setup({ salt: 'c2FsdHNhbHQ=', authKey: k1, vault: null, space: 'a'.repeat(64) });
  assert.equal(lost.status().configured, true);
  await lost.remove({ authKey: k1 }); // removed on purpose
  const after = new AuthStore(dir);
  await after.load();
  assert.deepEqual(after.status(), { configured: false });
  await rm(dir, { recursive: true, force: true });
});

test('a password change the disk refuses leaves the old password working', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-auth-'));
  const auth = new AuthStore(dir);
  await auth.load();
  const [old, next] = ['a'.repeat(64), 'b'.repeat(64)];
  await auth.setup({ salt: 'c2FsdHNhbHQ=', authKey: old, vault: 'QUJDREVGRw==' });
  await mkdir(join(dir, 'auth.json.tmp')); // makes the write fail
  await assert.rejects(auth.change({ authKey: old, salt: 'bmV3c2FsdA==', newAuthKey: next, vault: null }));
  assert.equal((await auth.login({ authKey: old })).vault, 'QUJDREVGRw==');
});

test('two setups at once: only one wins', async () => {
  const auth = new AuthStore(await mkdtemp(join(tmpdir(), 'ccn-auth-')));
  await auth.load();
  const setup = (k) => auth.setup({ salt: 'c2FsdHNhbHQ=', authKey: k.repeat(64), vault: null });
  const done = await Promise.allSettled([setup('a'), setup('b')]);
  assert.deepEqual(done.map((d) => d.status), ['fulfilled', 'rejected']);
});
