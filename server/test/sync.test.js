import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createApp } from '../src/app.js';
import { Store } from '../src/store.js';
import { LIMITS, SyncStore } from '../src/sync.js';

test('sync API: push, last-writer-wins, paginated pull, persistence', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-sync-'));
  const store = new Store(dir);
  await store.load();
  const config = { basePath: '/notas-api', allowOrigin: 'https://djl.com.es', maxBodyBytes: 1024, maxSyncBodyBytes: 1024 * 1024 };
  const { server } = createApp({ config, store, sync: new SyncStore(dir), publicKey: 'P', send: async () => {} });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const space = 'a'.repeat(64);
  const url = `http://127.0.0.1:${server.address().port}/notas-api/sync/${space}`;
  const push = (items) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items }) });

  assert.equal((await push([{ key: 'n:one', rev: 10, deleted: false, blob: 'QUJD' }])).status, 200);
  assert.equal((await push([{ key: 'n:one', rev: 5, deleted: false, blob: 'T0xE' }])).status, 200); // older: ignored
  assert.equal((await push([{ key: 'l:lab', rev: 3, deleted: true }])).status, 200);
  assert.equal((await push([{ key: 'bad key', rev: 1, blob: 'QQ==' }])).status, 400);
  assert.equal((await fetch(url.replace(space, 'nope'))).status, 400);

  const all = await (await fetch(`${url}?since=0`)).json();
  assert.equal(all.seq, 2);
  assert.deepEqual(all.items, [
    { key: 'n:one', rev: 10, deleted: false, blob: 'QUJD', seq: 1 },
    { key: 'l:lab', rev: 3, deleted: true, blob: null, seq: 2 },
  ]);
  const after = await (await fetch(`${url}?since=1`)).json();
  assert.deepEqual(after.items.map((i) => i.key), ['l:lab']);
  server.close();

  const again = await new SyncStore(dir).pull(space, 0);
  assert.equal(again.items.length, 2);
});

test('a push whose write failed is not acknowledged by its retry until it reaches the disk', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-sync-'));
  const sync = new SyncStore(dir);
  const space = 'b'.repeat(64);
  const item = { key: 'n:one', rev: 10, deleted: false, blob: 'QUJD' };
  await sync.space(space); // creates the folder
  // A directory where the temp file should go makes the write fail.
  await mkdir(`${sync.file(space)}.tmp`);
  await assert.rejects(sync.push(space, [item]));
  assert.equal(sync.dirty(space), true);
  // Still failing: the retry must fail too, not answer OK from memory.
  await assert.rejects(sync.push(space, [item]));
  await rm(`${sync.file(space)}.tmp`, { recursive: true });
  await sync.push(space, [item]);
  assert.equal(sync.dirty(space), false);
  // A restart (fresh store) finds it on disk.
  const fresh = await new SyncStore(dir).pull(space, 0);
  assert.deepEqual(fresh.items.map((i) => i.key), ['n:one']);
});

test('sync answers which pushes it refused, refuses absurd revisions and lets honest ones beat old poisoned ones', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-sync-'));
  const sync = new SyncStore(dir);
  const space = 'c'.repeat(64);
  const now = Date.now();
  let out = {};
  await sync.push(space, [{ key: 'n:list', rev: now + 10, deleted: false, blob: 'QQ==' }], out);
  assert.deepEqual(out.rejected, []);
  await sync.push(space, [{ key: 'n:list', rev: now + 5, deleted: false, blob: 'Qg==' }], (out = {}));
  assert.deepEqual(out.rejected, ['n:list']); // a lost update is no longer silent
  await sync.push(space, [{ key: 'n:list', rev: now + 10, deleted: false, blob: 'QQ==' }], (out = {}));
  assert.deepEqual(out.rejected, []); // a plain retry of what is stored is fine
  await sync.push(space, [{ key: 'n:x', rev: Number.MAX_SAFE_INTEGER, deleted: true }], (out = {}));
  assert.deepEqual(out.invalid, ['n:x']);
  // A revision written before 1.21 far in the future no longer blocks the note.
  sync.cache.get(space).items['n:old'] = { key: 'n:old', rev: Number.MAX_SAFE_INTEGER, deleted: true, blob: null, seq: 99 };
  await sync.push(space, [{ key: 'n:old', rev: now, deleted: false, blob: 'QQ==' }], (out = {}));
  assert.deepEqual(out.rejected, []);
  assert.equal((await sync.pull(space, 0)).items.find((i) => i.key === 'n:old').deleted, false);
  // Encrypted tombstones are kept (small ones only).
  await sync.push(space, [{ key: 'n:list', rev: now + 20, deleted: true, blob: 'VE9NQg==' }], (out = {}));
  assert.equal((await sync.pull(space, 0)).items.find((i) => i.key === 'n:list').blob, 'VE9NQg==');
  await assert.rejects(sync.push(space, [{ key: 'n:list', rev: now + 30, deleted: true, blob: 'A'.repeat(5000) }]), { status: 400 });
});

test('once a space has a write token, knowing its id is not enough to write', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-sync-'));
  const store = new Store(dir);
  await store.load();
  const config = { basePath: '/notas-api', allowOrigin: 'https://djl.com.es', maxBodyBytes: 1024, maxSyncBodyBytes: 1024 * 1024 };
  const sync = new SyncStore(dir);
  const { server } = createApp({ config, store, sync, publicKey: 'P', send: async () => {} });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const space = 'd'.repeat(64);
  const url = `http://127.0.0.1:${server.address().port}/notas-api/sync/${space}`;
  const push = (body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const token = '1'.repeat(64);
  const item = (rev, extra = {}) => ({ key: 'n:one', rev, deleted: false, blob: 'QUJD', ...extra });
  // A space from before 1.21: no token yet, writes still work…
  assert.equal((await push({ items: [item(1)] })).status, 200);
  // …and the first push that brings one gives it its token.
  assert.equal((await push({ items: [item(2)], token })).status, 200);
  assert.equal((await push({ items: [{ key: 'n:one', rev: 3, deleted: true }] })).status, 403);
  assert.equal((await push({ items: [{ key: 'n:one', rev: 3, deleted: true }], token: '2'.repeat(64) })).status, 403);
  const ok = await push({ items: [item(3)], token });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { seq: 3, rejected: [], held: [], invalid: [] });
  // The token never leaves the server's disk in a pull.
  assert.equal(JSON.stringify(await (await fetch(url)).json()).includes('writeHash'), false);
  server.close();
});

test('with an app password, giving an old space its write token takes the password', async () => {
  const { AuthStore } = await import('../src/auth.js');
  const dir = await mkdtemp(join(tmpdir(), 'ccn-sync-'));
  const store = new Store(dir);
  await store.load();
  const auth = new AuthStore(dir);
  await auth.load();
  const key = 'a'.repeat(64);
  await auth.setup({ salt: 'c2FsdHNhbHQ=', authKey: key, vault: null });
  const sync = new SyncStore(dir);
  const space = 'e'.repeat(64);
  await sync.push(space, [{ key: 'n:one', rev: 1, deleted: false, blob: 'QUJD' }]); // a space from before 1.21
  const config = { basePath: '/notas-api', allowOrigin: 'https://djl.com.es', maxBodyBytes: 1024, maxSyncBodyBytes: 1024 * 1024 };
  const { server } = createApp({ config, store, sync, auth, publicKey: 'P', send: async () => {} });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/notas-api/sync/${space}`;
  const push = (body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const token = '3'.repeat(64);
  // Without the password a stranger can neither write to the old space…
  const forged = { key: 'n:one', rev: 2, deleted: false, blob: 'WFla' };
  assert.equal((await push({ items: [forged] })).status, 401);
  assert.equal((await push({ items: [forged], token })).status, 401);
  assert.equal((await sync.pull(space, 0)).items[0].blob, 'QUJD');
  // …nor give it a token.
  assert.equal(await sync.checkWrite(space, token), 'missing');
  assert.equal((await push({ items: [], token, authKey: 'b'.repeat(64) })).status, 401);
  assert.equal(await sync.checkWrite(space, token), 'missing');
  // …David's is.
  assert.equal((await push({ items: [], token, authKey: key })).status, 200);
  assert.equal(await sync.checkWrite(space, token), 'ok');
  server.close();
});

test('two devices writing at once right after a restart both reach the disk', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-sync-'));
  const space = 'f'.repeat(64);
  const item = (key) => ({ key, rev: 5, deleted: false, blob: 'QUJD' });
  await new SyncStore(dir).push(space, [item('n:zero')]);
  for (let round = 0; round < 20; round++) {
    const sync = new SyncStore(dir); // nothing in memory yet
    const keys = [0, 1, 2].map((i) => `n:r${round}-${i}`);
    await Promise.all([sync.pull(space, 0), ...keys.map((k) => sync.push(space, [item(k)]))]);
    const saved = (await new SyncStore(dir).pull(space, 0)).items.map((i) => i.key);
    for (const k of keys) assert.ok(saved.includes(k), `${k} was answered OK and lost`);
  }
});

test('a push cut short by "space full" does not acknowledge records that never reached the disk', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-sync-'));
  const sync = new SyncStore(dir);
  const space = '9'.repeat(64);
  const item = (key) => ({ key, rev: 5, deleted: false, blob: 'QUJD' });
  const max = LIMITS.maxItemsPerSpace;
  LIMITS.maxItemsPerSpace = 1;
  try {
    await assert.rejects(sync.push(space, [item('n:one'), item('n:two')]), { status: 413 });
    await sync.push(space, [item('n:one')]); // the retry is told "OK"
  } finally {
    LIMITS.maxItemsPerSpace = max;
  }
  assert.equal((await new SyncStore(dir).pull(space, 0)).items.length, 1);
});

test('a refused push says which revision the server holds', async () => {
  const sync = new SyncStore(await mkdtemp(join(tmpdir(), 'ccn-sync-')));
  const space = '8'.repeat(64);
  await sync.push(space, [{ key: 'm:pic_0', rev: 7, deleted: false, blob: 'QUJD' }]);
  const out = {};
  await sync.push(space, [{ key: 'm:pic_0', rev: 7, deleted: false, blob: 'WFla' }], out);
  assert.deepEqual([out.rejected, out.held], [['m:pic_0'], [{ key: 'm:pic_0', rev: 7 }]]);
});

test('a damaged space file is a server error, not a bad request', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-sync-'));
  const space = '7'.repeat(64);
  await mkdir(join(dir, 'sync'));
  await writeFile(join(dir, 'sync', `${space}.json`), '{"seq":3,"ite');
  await assert.rejects(new SyncStore(dir).push(space, [{ key: 'n:a', rev: 1, deleted: false, blob: 'QUJD' }]), /damaged/);
});
