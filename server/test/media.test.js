import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SyncStore } from '../src/sync.js';

test('media is paginated by size and hidden from old clients', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-media-'));
  try {
    const store = new SyncStore(dir),
      space = 'a'.repeat(64);
    const entries = Array.from({ length: 5 }, (_, i) => ({
      key: 'm:asset_' + i,
      rev: 1,
      deleted: false,
      blob: 'Q'.repeat(300000),
    }));
    await store.push(space, [...entries, { key: 'n:note', rev: 1, deleted: false, blob: 'QQ==' }]);
    const old = await store.pull(space, 0);
    assert.deepEqual(
      old.items.map((i) => i.key),
      ['n:note'],
    );
    assert.equal(old.seq, 6);
    const first = await store.pull(space, 0, true);
    assert.equal(first.more, true);
    assert.equal(first.items.length, 3);
    assert.ok(JSON.stringify(first).length < 1_000_000);
    const second = await store.pull(space, first.seq, true);
    assert.equal(second.more, false);
    assert.equal(second.seq, 6);
    assert.equal(second.items.length, 3);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
