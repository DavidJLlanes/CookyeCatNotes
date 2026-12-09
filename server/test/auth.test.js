import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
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
