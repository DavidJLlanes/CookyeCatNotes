import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as webpush from 'web-push';
import { createApp } from './app.js';
import { config } from './config.js';
import { Store } from './store.js';
import { SyncStore } from './sync.js';
import { AuthStore } from './auth.js';
import { loadVapidKeys } from './vapid.js';
import { Backups } from './backup.js';

const store = new Store(config.dataDir);
await store.load();
const auth = new AuthStore(config.dataDir);
await auth.load();
const keys = await loadVapidKeys(config.dataDir);
webpush.setVapidDetails(config.subject, keys.publicKey, keys.privateKey);

/**
 * Auto-update without polling: this service runs unprivileged, so it only
 * touches DATA_DIR/update-request. A systemd path unit (installed by
 * scripts/vps/install-autoupdate.sh, idle until the file changes) then runs
 * /usr/local/sbin/cookyecat-update as root, which installs the latest GitHub
 * release if it is newer. The request carries no data: the worst a caller can
 * do is make the VPS install the official latest version. At most every 10 min.
 */
let lastUpdateRequest = 0;
const requestUpdate = async () => {
  if (Date.now() - lastUpdateRequest < 10 * 60_000) return;
  lastUpdateRequest = Date.now();
  await writeFile(join(config.dataDir, 'update-request'), `${new Date().toISOString()}\n`);
};

const backups = new Backups(config.dataDir, config.backupDirs, { keep: config.backupKeep, maxBytes: config.backupMaxBytes });
// Today's copy as soon as the service starts (later ones after the first write of each day).
await backups.maybe();
if (backups.dir) console.log(`[backup] copia diaria en ${backups.dir}`);

const { server, tick } = createApp({
  config,
  store,
  sync: new SyncStore(config.dataDir),
  auth,
  backups,
  publicKey: keys.publicKey,
  requestUpdate,
  send: (subscription, payload) => webpush.sendNotification(subscription, payload, { TTL: 6 * 60 * 60, urgency: 'high' }),
});

server.listen(config.port, config.host, () => {
  console.log(`[push] listening on http://${config.host}:${config.port}${config.basePath}`);
});
// A failed save (disk full…) must not take the whole service down with it.
const deliver = () => void tick().catch((e) => console.error('[push] tick', e));
const timer = setInterval(deliver, config.tickMs);
deliver();

const shutdown = () => {
  clearInterval(timer);
  server.close(() => store.save().catch((e) => console.error('[push] save', e)).then(() => process.exit(0)));
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
