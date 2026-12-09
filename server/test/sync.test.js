import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createApp } from '../src/app.js';
import { Store } from '../src/store.js';
import { SyncStore } from '../src/sync.js';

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
    { key: 'n:one', rev: 10, deleted: false, blob: 'QUJD' },
    { key: 'l:lab', rev: 3, deleted: true, blob: null },
  ]);
  const after = await (await fetch(`${url}?since=1`)).json();
  assert.deepEqual(after.items.map((i) => i.key), ['l:lab']);
  server.close();

  const again = await new SyncStore(dir).pull(space, 0);
  assert.equal(again.items.length, 2);
});
