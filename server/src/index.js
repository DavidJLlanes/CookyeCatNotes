import * as webpush from 'web-push';
import { createApp } from './app.js';
import { config } from './config.js';
import { Store } from './store.js';
import { SyncStore } from './sync.js';
import { AuthStore } from './auth.js';
import { loadVapidKeys } from './vapid.js';

const store = new Store(config.dataDir);
await store.load();
const auth = new AuthStore(config.dataDir);
await auth.load();
const keys = await loadVapidKeys(config.dataDir);
webpush.setVapidDetails(config.subject, keys.publicKey, keys.privateKey);

const { server, tick } = createApp({
  config,
  store,
  sync: new SyncStore(config.dataDir),
  auth,
  publicKey: keys.publicKey,
  send: (subscription, payload) => webpush.sendNotification(subscription, payload, { TTL: 6 * 60 * 60, urgency: 'high' }),
});

server.listen(config.port, config.host, () => {
  console.log(`[push] listening on http://${config.host}:${config.port}${config.basePath}`);
});
const timer = setInterval(() => void tick(), config.tickMs);
void tick();

const shutdown = () => {
  clearInterval(timer);
  server.close(() => store.save().then(() => process.exit(0)));
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
