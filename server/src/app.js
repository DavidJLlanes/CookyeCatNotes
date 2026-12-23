import { createServer } from 'node:http';
import { sanitizeReminders, collectDue } from './schedule.js';
import { SPACE_RE } from './sync.js';

/**
 * HTTP API + delivery loop.
 *   GET  {base}/vapid-public-key → text/plain
 *   PUT  {base}/reminders        → { subscription, reminders[] } → { ok, count, next }
 *        410 when the push service has dropped that subscription: the app
 *        must unsubscribe, subscribe again and retry.
 *   POST {base}/push/status { endpoint }     → what the server knows about this device
 *   POST {base}/push/test   { subscription } → sends a test notification right now
 *   GET  {base}/health           → ok
 *   GET  {base}/sync/:space?since=N → { seq, more, items[] }   (encrypted blobs)
 *   POST {base}/sync/:space         → { items[], authKey? } → { seq }   (authKey needed to open a new space)
 *   GET  {base}/auth                → { configured, salt? }
 *   POST {base}/auth/{setup|login|change|vault|remove}  (see auth.js)
 *   GET  {base}/backups                       → { count, last, lastAt }  (daily copies)
 *   GET  {base}/backups/:space                → { days[] }  copies holding that space
 *   GET  {base}/backups/:space/:day?since=N   → { seq, more, items[] }  (old copy, encrypted)
 *   POST {base}/update { authKey } → 202   (asks the VPS to install the latest
 *        release; needs the app password, see requestUpdate in index.js)
 * `send(subscription, payload)` is injected so tests don't hit push services.
 */
/** How many times a failed delivery is retried (one per tick) before giving up. */
export const MAX_TRIES = 5;

const pushError = (e, at) => ({
  at,
  status: e.statusCode,
  message: String(e.body || e.message || e).trim().slice(0, 200),
});
const isGone = (e) => e.statusCode === 404 || e.statusCode === 410;

/**
 * Push services of the browsers David uses (Chrome/Edge/Brave/Samsung → FCM or
 * WNS, Firefox → Mozilla, Safari → Apple). The server POSTs to whatever URL a
 * subscription names, so without this list anyone could make the VPS send
 * requests to arbitrary hosts, including its own private network (SSRF).
 */
export const DEFAULT_PUSH_HOSTS = ['fcm.googleapis.com', 'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com'];

/** True if `endpoint` is https on one of `hosts` (or a subdomain), default port, no credentials. */
export function isPushEndpoint(endpoint, hosts = DEFAULT_PUSH_HOSTS) {
  if (typeof endpoint !== 'string' || endpoint.length > 2048) return false;
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return hosts.some((h) => host === h || host.endsWith(`.${h}`));
}

const KEY_PART = /^[A-Za-z0-9_=-]{1,256}$/;
function parseSubscription(sub, hosts) {
  if (!isPushEndpoint(sub?.endpoint, hosts) || !KEY_PART.test(sub.keys?.p256dh ?? '') || !KEY_PART.test(sub.keys?.auth ?? ''))
    return null;
  return { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } };
}

/**
 * The service only listens on 127.0.0.1 behind nginx, which sets X-Real-IP.
 * The headers are trusted only from a loopback peer, so nobody can fake them.
 * A proxy set up by hand may send only X-Forwarded-For: its LAST address is
 * the one nginx added ($proxy_add_x_forwarded_for), the earlier ones come from
 * the client and can be forged. Without either, every visitor would look like
 * 127.0.0.1 and five wrong passwords from anyone would lock everyone out.
 */
export function clientIp(req) {
  const peer = req.socket?.remoteAddress ?? '';
  const loopback = peer === '127.0.0.1' || peer === '::1' || peer === '::ffff:127.0.0.1';
  if (loopback) {
    const real = req.headers['x-real-ip'];
    if (typeof real === 'string' && real && real.length <= 64) return real.trim();
    const fwd = req.headers['x-forwarded-for'];
    const last = typeof fwd === 'string' ? fwd.split(',').at(-1)?.trim() : undefined;
    if (last && last.length <= 64) return last;
  }
  return peer || 'local';
}

/** Most devices (push subscriptions) kept, so an anonymous caller can't fill the disk. */
export const MAX_DEVICES = 200;
/** Delayed test notifications waiting at once. */
const MAX_PENDING_TESTS = 20;

export function createApp({ config, store, sync, auth, backups, publicKey, send, requestUpdate, now = () => Date.now() }) {
  const lastTest = new Map();
  let pendingTests = 0;
  const pushHosts = config.pushHosts ?? DEFAULT_PUSH_HOSTS;

  /** Sends a test push and records the outcome on the device, if registered. */
  async function testPush(sub, payload) {
    const device = store.devices.get(sub.endpoint);
    try {
      await send(sub, payload);
      if (device) ((device.status ??= {}).lastOkAt = now()), await store.save();
    } catch (e) {
      e.push = pushError(e, now());
      if (device) {
        (device.status ??= {}).lastError = e.push;
        if (isGone(e)) store.expire(sub.endpoint, now());
        await store.save();
      }
      throw e;
    }
  }
  const json = (res, status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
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
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const ip = clientIp(req);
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
        const sub = parseSubscription(body?.subscription, pushHosts);
        if (!sub) return json(res, 400, { error: 'invalid subscription' });
        if (store.isExpired(sub.endpoint)) return json(res, 410, { error: 'subscription expired' });
        if (!store.devices.has(sub.endpoint)) {
          // A new device takes the app password (when there is one), so a
          // stranger can't fill the device list and keep David's phones out.
          if (auth?.configured) {
            if (typeof body.authKey !== 'string') return json(res, 401, { error: 'password required' });
            await auth.verify(body.authKey, ip);
          }
          store.prune(now());
          if (store.devices.size >= MAX_DEVICES) return json(res, 507, { error: 'too many devices' });
        }
        const cut = {};
        const reminders = sanitizeReminders(body.reminders, now(), cut);
        await store.upsert(sub, reminders, now());
        const next = reminders.reduce((m, r) => (r.at > now() && (m === null || r.at < m) ? r.at : m), null);
        return json(res, 200, { ok: true, count: reminders.length, next, dropped: cut.dropped ?? 0 });
      }
      if (req.method === 'POST' && path === '/push/status') {
        const body = JSON.parse(await readBody(req)) ?? {};
        const device = typeof body.endpoint === 'string' ? store.devices.get(body.endpoint) : undefined;
        res.setHeader('Cache-Control', 'no-store');
        return json(res, 200, {
          known: Boolean(device),
          expired: Boolean(device?.expiredAt),
          count: device?.reminders.length ?? 0,
          next: device?.reminders.reduce((m, r) => (m === null || r.at < m ? r.at : m), null) ?? null,
          updatedAt: device?.updatedAt ?? null,
          lastOkAt: device?.status?.lastOkAt ?? null,
          lastError: device?.status?.lastError ?? null,
          serverTime: now(),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          publicKey,
        });
      }
      if (req.method === 'POST' && path === '/push/test') {
        const body = JSON.parse(await readBody(req)) ?? {};
        const sub = parseSubscription(body.subscription, pushHosts);
        if (!sub) return json(res, 400, { error: 'invalid subscription' });
        // A device the server doesn't know takes the app password, so strangers
        // can't use this server (and its push identity) to send notifications.
        if (auth?.configured && !store.devices.has(sub.endpoint)) {
          if (typeof body.authKey !== 'string') return json(res, 401, { error: 'password required' });
          await auth.verify(body.authKey, ip);
        }
        if (now() - (lastTest.get(sub.endpoint) ?? 0) < 3000) return json(res, 429, { error: 'too many tests' });
        for (const [k, t] of lastTest) if (now() - t >= 3000) lastTest.delete(k);
        lastTest.set(sub.endpoint, now());
        const payload = JSON.stringify({ id: 'test', test: true, title: 'CookyeCat Notes', body: String(body.body ?? '').slice(0, 120) });
        const delay = Math.min(Math.max(Number(body.delayMs) || 0, 0), 5 * 60_000);
        if (delay > 0) {
          if (pendingTests >= MAX_PENDING_TESTS) return json(res, 429, { error: 'too many tests' });
          pendingTests += 1;
          // "Close the app and wait": proves delivery with the app not running.
          setTimeout(() => {
            pendingTests -= 1;
            void testPush(sub, payload).catch(() => {});
          }, delay).unref?.();
          return json(res, 202, { ok: true, delayMs: delay });
        }
        try {
          await testPush(sub, payload);
          return json(res, 200, { ok: true });
        } catch (e) {
          return json(res, isGone(e) ? 410 : 502, { error: e.push.message, status: e.push.status ?? null });
        }
      }
      if (auth && path === '/auth' && req.method === 'GET') {
        res.setHeader('Cache-Control', 'no-store');
        return json(res, 200, auth.status());
      }
      const authMatch = /^\/auth\/(setup|login|change|vault|remove)$/.exec(path);
      if (auth && authMatch && req.method === 'POST') {
        const body = JSON.parse(await readBody(req)) ?? {};
        const action = authMatch[1];
        if (action !== 'login') await backups?.maybe();
        if (action === 'setup') await auth.setup(body, sync ? (space, token) => sync.checkWrite(space, token) : undefined);
        else if (action === 'login') return json(res, 200, await auth.login(body, ip));
        else if (action === 'change') await auth.change(body, ip);
        else if (action === 'vault') await auth.setVault(body, ip);
        else await auth.remove(body, ip);
        return json(res, 200, { ok: true });
      }
      if (auth && requestUpdate && path === '/update' && req.method === 'POST') {
        const body = JSON.parse(await readBody(req)) ?? {};
        await auth.verify(body.authKey, ip);
        await requestUpdate();
        return json(res, 202, { ok: true });
      }
      const backupMatch = /^\/backups(?:\/([a-f0-9]{64})(?:\/(\d{4}-\d{2}-\d{2}))?)?$/.exec(path);
      if (backups && backupMatch && req.method === 'GET') {
        res.setHeader('Cache-Control', 'no-store');
        const [, space, day] = backupMatch;
        if (!space) return json(res, 200, await backups.status());
        if (!day) return json(res, 200, { days: await backups.daysFor(space) });
        const since = Number(new URL(req.url ?? '/', 'http://x').searchParams.get('since') ?? 0);
        const page = await backups.pull(space, day, Number.isFinite(since) ? since : 0);
        return page ? json(res, 200, page) : json(res, 404, { error: 'no such backup' });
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
          // Opening a new space takes the app password (when there is one), so
          // strangers can't fill the disk or use up the spaces. Existing
          // spaces only need their id, which only David's browsers know.
          const out = {};
          if (await sync.has(space)) {
            // Writing to an existing space takes its write token (derived from
            // the sync code) once the space has one: knowing the id, which
            // shows up in URLs and logs, is not enough to change or delete
            // notes. A space from before 1.21 has no token yet: while the app
            // password exists, only a write that brings it may touch the space
            // (and that write gives the space its token); without a password
            // the first token to arrive is kept (the app sends it at start).
            const check = await sync.checkWrite(space, body?.token);
            if (check === 'denied') return json(res, 403, { error: 'write token required' });
            if (check === 'missing') {
              if (auth?.configured) {
                if (typeof body?.authKey !== 'string') return json(res, 401, { error: 'password required' });
                await auth.verify(body.authKey, ip);
              }
              if (typeof body?.token === 'string') out.claim = body.token;
            }
          } else if (body?.items?.length) {
            if (auth?.configured) {
              // No key at all isn't a guess: don't count it against the caller's IP.
              if (typeof body.authKey !== 'string') return json(res, 401, { error: 'password required' });
              await auth.verify(body.authKey, ip);
            }
            if (typeof body.token === 'string') out.claim = body.token;
          }
          // The day's copy is taken BEFORE its first change lands.
          await backups?.maybe();
          const seq = await sync.push(space, body?.items, out);
          return json(res, 200, { seq, rejected: out.rejected ?? [], held: out.held ?? [], invalid: out.invalid ?? [] });
        }
      }
      json(res, 404, { error: 'not found' });
    } catch (e) {
      if (res.headersSent) return void res.end();
      if (e.status) return json(res, e.status, { error: e.message });
      if (e instanceof SyntaxError) return json(res, 400, { error: 'invalid json' });
      // Unexpected (disk, permissions…): log it, but don't hand file paths to strangers.
      console.error('[api]', req.method, path, e);
      json(res, 500, { error: 'internal error' });
    }
  });

  /**
   * The device's record right now: the app may have uploaded a new list while
   * a push was on its way, which replaces the record. Writing "sent" on the old
   * one would send the same reminder again.
   */
  const current = (endpoint, device) => store.devices.get(endpoint) ?? device;

  let running = false;
  async function tick() {
    if (running) return;
    running = true;
    try {
      const t = now();
      let dirty = false;
      for (const [endpoint, device] of store.devices) {
        if (device.expiredAt || !device.reminders.length) continue;
        if (!isPushEndpoint(endpoint, pushHosts)) continue;
        const sent = new Set(Object.keys(device.sent));
        const { toSend, next } = collectDue(device.reminders, sent, t);
        if (next.length !== device.reminders.length || next.some((r, i) => r.at !== device.reminders[i]?.at))
          dirty = true;
        device.reminders = next;
        for (const k of sent) if (!(k in device.sent)) ((device.sent[k] = t), (dirty = true));
        for (const r of toSend) {
          dirty = true;
          try {
            await send(device.subscription, JSON.stringify({ id: r.id, title: r.title, body: r.body }));
            const live = current(endpoint, device);
            live.sent[r.key] = t;
            (live.status ??= {}).lastOkAt = t;
          } catch (e) {
            const live = current(endpoint, device);
            (live.status ??= {}).lastError = pushError(e, t);
            console.warn('[push] send failed', e.statusCode ?? '', String(e.body || e.message || e).slice(0, 200));
            if (isGone(e)) {
              store.expire(endpoint, t);
              break;
            }
            // Temporary failure (network, 5xx, 429…): try again on the next
            // ticks. The retry is a one-shot copy so a repeating reminder
            // does not roll forward twice.
            const tries = (r.tries ?? 0) + 1;
            if (tries < MAX_TRIES) live.reminders.push({ id: r.id, at: r.at, repeat: 'none', title: r.title, body: r.body, tries });
            else live.sent[r.key] = t;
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
