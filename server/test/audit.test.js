import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { clientIp } from '../src/app.js';
import { AuthStore } from '../src/auth.js';
import { SyncStore } from '../src/sync.js';

const tmp = (p) => mkdtemp(join(tmpdir(), p));
const KEY = 'a'.repeat(64);

async function configured() {
  const auth = new AuthStore(await tmp('ccn-audit-'));
  await auth.load();
  await auth.setup({ salt: 'c2FsdHNhbHQ=', authKey: KEY });
  return auth;
}

test('guesses sent all at once from one IP still stop after the free tries', async () => {
  const auth = await configured();
  const guesses = Array.from({ length: 200 }, (_, i) => i.toString(16).padStart(64, 'b'));
  const results = await Promise.allSettled(guesses.map((g) => auth.verify(g, '9.9.9.9')));
  const checked = results.filter((r) => r.reason?.status === 401).length;
  const held = results.filter((r) => r.reason?.status === 429).length;
  assert.equal(checked, 5);
  assert.equal(held, 195);
  // Another address is not affected, and the right password still works there.
  await auth.verify(KEY, '8.8.8.8');
});

test('the right password among the free tries clears the misses of that address', async () => {
  const auth = await configured();
  for (let i = 0; i < 4; i++) await assert.rejects(auth.verify('c'.repeat(64), '7.7.7.7'), { status: 401 });
  await auth.verify(KEY, '7.7.7.7');
  // Back to five free tries.
  for (let i = 0; i < 5; i++) await assert.rejects(auth.verify('c'.repeat(64), '7.7.7.7'), { status: 401 });
  await assert.rejects(auth.verify('c'.repeat(64), '7.7.7.7'), { status: 429 });
});

test('a login that finishes after the password was removed is refused, not a 500', async () => {
  const auth = await configured();
  // The password goes away right after the login's own check passed.
  const verify = auth.verify.bind(auth);
  auth.verify = async (key, ip) => {
    await verify(key, ip);
    auth.verify = verify;
    await auth.remove({ authKey: KEY }, '1.2.3.5');
  };
  await assert.rejects(auth.login({ authKey: KEY }, '1.2.3.4'), { status: 401 });
});

test('restoring auth.json from its copy keeps the good copy', async () => {
  const dir = await tmp('ccn-audit-bak-');
  const first = new AuthStore(dir);
  await first.load();
  await first.setup({ salt: 'c2FsdHNhbHQ=', authKey: KEY });
  await first.save(); // auth.json.bak now holds the good data too
  const good = await readFile(join(dir, 'auth.json.bak'), 'utf8');
  await writeFile(join(dir, 'auth.json'), '{"broken"');
  const second = new AuthStore(dir);
  await second.load();
  assert.equal(second.configured, true);
  assert.equal(await readFile(join(dir, 'auth.json.bak'), 'utf8'), good);
  assert.deepEqual(JSON.parse(await readFile(join(dir, 'auth.json'), 'utf8')), JSON.parse(good));
});

test('behind a proxy without X-Real-IP, the address nginx appended to X-Forwarded-For is used', () => {
  const local = { remoteAddress: '127.0.0.1' };
  assert.equal(clientIp({ socket: local, headers: { 'x-forwarded-for': '6.6.6.6, 1.2.3.4' } }), '1.2.3.4');
  assert.equal(clientIp({ socket: local, headers: { 'x-real-ip': '5.5.5.5', 'x-forwarded-for': '1.2.3.4' } }), '5.5.5.5');
  assert.equal(clientIp({ socket: local, headers: {} }), '127.0.0.1');
  // From anywhere but the local proxy, neither header is believed.
  assert.equal(clientIp({ socket: { remoteAddress: '8.8.8.8' }, headers: { 'x-forwarded-for': '1.2.3.4' } }), '8.8.8.8');
});

test('pushes that store nothing do not use up the sync spaces', async () => {
  const dir = await tmp('ccn-audit-sync-');
  const sync = new SyncStore(dir);
  const far = Date.now() + 2 * 365 * 24 * 3600e3;
  for (let i = 0; i < 20; i++) {
    const out = {};
    await sync.push(i.toString(16).padStart(64, 'c'), [{ key: 'n:x', rev: far, deleted: false, blob: 'QUJD' }], out);
    assert.deepEqual(out.invalid, ['n:x']);
  }
  assert.equal(sync.cache.size, 0);
  assert.equal(await sync.push('d'.repeat(64), [{ key: 'n:x', rev: Date.now(), deleted: false, blob: 'QUJD' }]), 1);
  assert.equal((await readdir(join(dir, 'sync'))).filter((f) => f.endsWith('.json')).length, 1);
});
