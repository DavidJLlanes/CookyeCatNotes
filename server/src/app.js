import { createServer } from 'node:http';
import { sanitizeReminders, collectDue } from './schedule.js';
import { SPACE_RE } from './sync.js';

/**
 * HTTP API + delivery loop.
 *   GET  {base}/vapid-public-key → text/plain
 *   PUT  {base}/reminders        → { subscription, reminders[] }
 *   GET  {base}/health           → ok
 *   GET  {base}/sync/:space?since=N → { seq, more, items[] }   (encrypted blobs)
 *   POST {base}/sync/:space         → { items[] } → { seq }
 *   GET  {base}/auth                → { configured, salt? }
 *   POST {base}/auth/{setup|login|change|vault|remove}  (see auth.js)
 *   POST {base}/update { authKey } → 202   (asks the VPS to install the latest
 *        release; needs the app password, see requestUpdate in index.js)
 * `send(subscription, payload)` is injected so tests don't hit push services.
 */
export function createApp({ config, store, sync, auth, publicKey, send, requestUpdate, now = () => Date.now() }) {
  const json = (res, status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };

  const readBody = (req, limit = config.maxBodyBytes) =>
    new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (c) => {
        size += c.length;
        if (size > limit) {
          reject(Object.assign(new Error('too large'), { status: 413 }));
          req.destroy();
        } else chunks.push(c);
      });
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      req.on('error', reject);
    });

  const server = createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (origin && origin === config.allowOrigin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Vary', 'Origin');
    }
    const path = (req.url ?? '/').split('?')[0].replace(config.basePath, '') || '/';
    try {
      if (req.method === 'OPTIONS') return void res.writeHead(204).end();
      if (req.method === 'GET' && path === '/health') return void res.writeHead(200).end('ok');
      if (req.method === 'GET' && path === '/vapid-public-key') {
        res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'public, max-age=3600' });
        return void res.end(publicKey);
      }
      if (req.method === 'PUT' && path === '/reminders') {
        const body = JSON.parse(await readBody(req));
        const sub = body?.subscription;
        if (
          typeof sub?.endpoint !== 'string' ||
          !/^https:\/\//.test(sub.endpoint) ||
          !sub.keys?.p256dh ||
          !sub.keys?.auth
        ) {
          return json(res, 400, { error: 'invalid subscription' });
        }
        const reminders = sanitizeReminders(body.reminders);
        await store.upsert(
          { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } },
          reminders,
          now(),
        );
        return json(res, 200, { ok: true, count: reminders.length });
      }
      if (auth && path === '/auth' && req.method === 'GET') {
        res.setHeader('Cache-Control', 'no-store');
        return json(res, 200, auth.status());
      }
      const authMatch = /^\/auth\/(setup|login|change|vault|remove)$/.exec(path);
      if (auth && authMatch && req.method === 'POST') {
        const body = JSON.parse(await readBody(req)) ?? {};
        const action = authMatch[1];
        if (action === 'setup') await auth.setup(body);
        else if (action === 'login') return json(res, 200, await auth.login(body));
        else if (action === 'change') await auth.change(body);
        else if (action === 'vault') await auth.setVault(body);
        else await auth.remove(body);
        return json(res, 200, { ok: true });
      }
      if (auth && requestUpdate && path === '/update' && req.method === 'POST') {
        const body = JSON.parse(await readBody(req)) ?? {};
        await auth.verify(body.authKey);
        await requestUpdate();
        return json(res, 202, { ok: true });
      }
      const syncMatch = /^\/sync\/([^/]+)$/.exec(path);
      if (syncMatch && sync) {
        const space = syncMatch[1];
        if (!SPACE_RE.test(space)) return json(res, 400, { error: 'invalid space' });
        if (req.method === 'GET') {
          const params = new URL(req.url ?? '/', 'http://x').searchParams;
          const since = Number(params.get('since') ?? 0);
          res.setHeader('Cache-Control', 'no-store');
          return json(
            res,
            200,
            await sync.pull(space, Number.isFinite(since) ? since : 0, params.get('media') === '1'),
          );
        }
        if (req.method === 'POST') {
          const body = JSON.parse(await readBody(req, config.maxSyncBodyBytes));
          return json(res, 200, { seq: await sync.push(space, body?.items) });
        }
      }
      json(res, 404, { error: 'not found' });
    } catch (e) {
      json(res, e.status ?? 400, { error: e.message });
    }
  });

  let running = false;
  async function tick() {
    if (running) return;
    running = true;
    try {
      const t = now();
      let dirty = false;
      for (const [endpoint, device] of store.devices) {
        const sent = new Set(Object.keys(device.sent));
        const { toSend, next } = collectDue(device.reminders, sent, t);
        if (next.length !== device.reminders.length || next.some((r, i) => r.at !== device.reminders[i]?.at))
          dirty = true;
        device.reminders = next;
        for (const k of sent) if (!(k in device.sent)) ((device.sent[k] = t), (dirty = true));
        for (const r of toSend) {
          device.sent[r.key] = t;
          dirty = true;
          try {
            await send(device.subscription, JSON.stringify({ id: r.id, title: r.title, body: r.body }));
          } catch (e) {
            if (e.statusCode === 404 || e.statusCode === 410) {
              store.devices.delete(endpoint);
              break;
            }
            console.warn('[push] send failed', e.statusCode ?? e.message);
          }
        }
      }
      if (dirty) await store.save();
    } finally {
      running = false;
    }
  }

  return { server, tick };
}
