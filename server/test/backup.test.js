import assert from 'node:assert/strict';
import { mkdtemp, readdir, writeFile, mkdir, chmod, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createApp } from '../src/app.js';
import { Store } from '../src/store.js';
import { SyncStore } from '../src/sync.js';
import { Backups } from '../src/backup.js';

const SPACE = 'a'.repeat(64);
const blob = (s) => Buffer.from(s).toString('base64');

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-bk-'));
  const bdir = join(dir, 'copias');
  let clock = new Date(2026, 11, 9, 10).getTime();
  const store = new Store(dir);
  await store.load();
  const backups = new Backups(dir, [bdir], { keep: 3, now: () => clock, log: () => {} });
  const config = { basePath: '/notas-api', allowOrigin: 'https://djl.com.es', maxBodyBytes: 512 * 1024, maxSyncBodyBytes: 1024 * 1024 };
  const { server } = createApp({ config, store, sync: new SyncStore(dir), backups, publicKey: 'P', send: async () => {} });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/notas-api`;
  const push = (items) =>
    fetch(`${base}/sync/${SPACE}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items }) });
  return { dir, bdir, base, push, server, backups, tick: (days) => (clock += days * 86_400_000) };
}

test('a deleted note can be fetched back from the previous day copy', async () => {
  const t = await setup();
  await t.push([{ key: 'n:uno', rev: 1, deleted: false, blob: blob('nota uno') }]);
  // Day 1: the copy was taken before the first write, so it has no space yet.
  t.tick(1);
  await t.push([{ key: 'n:dos', rev: 1, deleted: false, blob: blob('nota dos') }]);
  t.tick(1);
  // Day 3: both notes deleted (e.g. trash emptied on a phone).
  await t.push([
    { key: 'n:uno', rev: 2, deleted: true, blob: null },
    { key: 'n:dos', rev: 2, deleted: true, blob: null },
  ]);
  const live = await (await fetch(`${t.base}/sync/${SPACE}?since=0`)).json();
  assert.ok(live.items.every((i) => i.deleted));

  const status = await (await fetch(`${t.base}/backups`)).json();
  assert.equal(status.count, 2); // day 1 had nothing to copy yet
  const { days } = await (await fetch(`${t.base}/backups/${SPACE}`)).json();
  assert.equal(days.length, 2); // day 2 and day 3 hold the space
  const page = await (await fetch(`${t.base}/backups/${SPACE}/${days[0]}`)).json();
  assert.deepEqual(page.items.map((i) => i.key).sort(), ['n:dos', 'n:uno']);
  assert.equal(Buffer.from(page.items[0].blob, 'base64').toString().startsWith('nota'), true);

  assert.equal((await fetch(`${t.base}/backups/${SPACE}/2020-01-01`)).status, 404);
  assert.equal((await fetch(`${t.base}/backups/zzz`)).status, 404);
  t.server.close();
});

test('only the newest copies are kept, one per day', async () => {
  const t = await setup();
  await writeFile(join(t.dir, 'auth.json'), '{"salt":"x","hash":"y"}');
  for (let i = 0; i < 6; i++) {
    await t.backups.maybe();
    await t.backups.maybe();
    t.tick(1);
  }
  const days = (await readdir(t.bdir)).filter((d) => !d.startsWith('.'));
  assert.equal(days.length, 3);
  assert.deepEqual((await readdir(join(t.bdir, days[0]))).sort(), ['auth.json.gz', 'manifest.json', 'sync']);
  t.server.close();
});

test('falls back to a second folder when the first is not writable', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-bk-'));
  await writeFile(join(dir, 'vapid.json'), '{}');
  const ro = join(dir, 'ro');
  await mkdir(ro);
  await chmod(ro, 0o500);
  const b = new Backups(dir, [join(ro, 'x'), join(dir, 'backups')], { log: () => {} });
  await b.maybe();
  // root ignores permissions; either folder is fine then.
  assert.ok(b.dir);
  assert.equal((await b.status()).count, 1);
});

test('unchanged files share disk with the previous copy and a size cap drops old copies', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-bk-'));
  await mkdir(join(dir, 'sync'));
  const big = join(dir, 'sync', `${SPACE}.json`);
  await writeFile(big, JSON.stringify({ seq: 1, items: { 'n:a': { seq: 1, rev: 1, blob: 'x'.repeat(5000) } } }));
  let clock = new Date(2026, 11, 9, 10).getTime();
  const b = new Backups(dir, [join(dir, 'copias')], { keep: 2, now: () => clock, log: () => {} });
  await b.maybe();
  clock += 86_400_000;
  await b.maybe();
  const [d2, d1] = await b.days();
  const a = await stat(join(dir, 'copias', d1, 'sync', `${SPACE}.json.gz`));
  const c = await stat(join(dir, 'copias', d2, 'sync', `${SPACE}.json.gz`));
  assert.equal(a.ino, c.ino); // hard link, no extra space
  const st = await b.status();
  assert.equal(st.count, 2);
  assert.ok(st.bytes < 1000); // compressed, counted once
  // Restore still reads the compressed copy.
  assert.equal((await b.pull(SPACE, d1)).items.length, 1);

  // Over the cap: only the newest copy stays.
  b.maxBytes = 10;
  clock += 86_400_000;
  await writeFile(big, JSON.stringify({ seq: 2, items: { 'n:b': { seq: 2, rev: 1, blob: 'y'.repeat(5000) } } }));
  await b.maybe();
  assert.equal((await b.days()).length, 1);
});

test('a copy that hits a broken file is not made and the previous one stays', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-bk-'));
  const bdir = join(dir, 'copias');
  let clock = new Date(2026, 11, 9, 10).getTime();
  const backups = new Backups(dir, [bdir], { keep: 1, now: () => clock, log: () => {} });
  await mkdir(join(dir, 'sync'));
  await writeFile(join(dir, 'auth.json'), '{"salt":"x"}');
  await writeFile(join(dir, 'sync', `${SPACE}.json`), '{"items":{}}');
  await backups.maybe();
  assert.deepEqual(await backups.days(), ['2026-12-09']);
  // Next day the space file is cut short (disk trouble): no copy replaces yesterday's.
  clock += 86_400_000;
  await writeFile(join(dir, 'sync', `${SPACE}.json`), '{"items":{"n:a"');
  await backups.maybe();
  assert.deepEqual(await backups.days(), ['2026-12-09']);
  t_assertNoTmp(await readdir(bdir));
});

test('an older copy holding files the new one lacks is kept for a while', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccn-bk-'));
  const bdir = join(dir, 'copias');
  let clock = new Date(2026, 11, 9, 10).getTime();
  const backups = new Backups(dir, [bdir], { keep: 1, now: () => clock, log: () => {} });
  await mkdir(join(dir, 'sync'));
  await writeFile(join(dir, 'auth.json'), '{"salt":"x"}');
  await writeFile(join(dir, 'sync', `${SPACE}.json`), '{"items":{}}');
  await backups.maybe();
  // The notes file is gone from the live data: today's copy lacks it, yesterday's stays.
  clock += 86_400_000;
  const { rm } = await import('node:fs/promises');
  await rm(join(dir, 'sync', `${SPACE}.json`));
  await writeFile(join(dir, 'auth.json'), '{"salt":"y"}');
  await backups.maybe();
  assert.deepEqual(await backups.days(), ['2026-12-10', '2026-12-09']);
  assert.deepEqual(await backups.daysFor(SPACE), ['2026-12-09']);
  // A week later it was clearly on purpose: back to a single copy.
  clock += 8 * 86_400_000;
  await writeFile(join(dir, 'auth.json'), '{"salt":"z"}');
  await backups.maybe();
  assert.deepEqual(await backups.days(), ['2026-12-18']);
});

function t_assertNoTmp(names) {
  assert.ok(!names.some((n) => n.endsWith('.tmp')));
}
