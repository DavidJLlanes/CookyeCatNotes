import { api, serverAuthAvailable, sessionKeys } from '@/features/lock/serverAuth';

/**
 * Keeps the VPS up to date with no scheduled tasks on it: when the app is
 * opened (at most every 6 h per device) it asks the server, with the app
 * password, to install the latest release. The VPS does nothing unless asked
 * and only installs when there really is a newer version; the service worker
 * then brings the new web to this device on its next update check.
 */
const KEY = 'ccn.updateAskedAt';
const EVERY_MS = 6 * 60 * 60 * 1000;

async function ask(): Promise<void> {
  try {
    if (!serverAuthAvailable || !navigator.onLine) return;
    if (Date.now() - Number(localStorage.getItem(KEY) ?? 0) < EVERY_MS) return;
    const keys = await sessionKeys();
    if (!keys) return;
    localStorage.setItem(KEY, String(Date.now()));
    await api.requestUpdate(keys);
  } catch {
    /* best effort: an older server or no connection just means "not now" */
  }
}

export function askServerUpdate(): void {
  if (import.meta.env.DEV) return;
  // Let the app settle first; nothing here is urgent.
  window.setTimeout(() => void ask(), 4000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void ask();
  });
}
