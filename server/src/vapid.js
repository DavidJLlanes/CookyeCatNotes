import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as webpush from 'web-push';

/** Loads the VAPID key pair from env or data dir, generating it on first run. */
export async function loadVapidKeys(dataDir) {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  }
  const file = join(dataDir, 'vapid.json');
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  const keys = webpush.generateVAPIDKeys();
  await writeFile(file, JSON.stringify(keys), { mode: 0o600 });
  console.log('[push] generated new VAPID keys in', file);
  return keys;
}
