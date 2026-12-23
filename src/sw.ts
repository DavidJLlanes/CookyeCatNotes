/// <reference lib="webworker" />
import { CacheFirst } from 'workbox-strategies';
import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (string | { url: string; revision: string | null })[] };

// --- Offline: precache the app shell and serve it for every navigation ----
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(
  ({ url }) => url.origin === self.location.origin && url.pathname.endsWith('.wasm'),
  new CacheFirst({ cacheName: 'ccn-transcription-runtime' }),
);
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));

self.addEventListener('message', (event) => {
  if ((event.data as { type?: string } | null)?.type === 'SKIP_WAITING') void self.skipWaiting();
});
clientsClaim();

const scope = self.registration.scope;

// --- Web Push (reminders delivered by the backend while the app is closed) ---
interface PushPayload {
  id?: string;
  title?: string;
  body?: string;
  test?: boolean;
}

interface StoredNote {
  title?: string;
  text?: string;
  locked?: boolean;
  agenda?: {
    activities?: { id: string; text: string; time?: string; alert?: number; state?: string }[];
    routine?: { text: string; time?: string; alert?: number };
  };
}

/**
 * An agenda alert (`ag:<day>:<activity id>`): the activity's words come from
 * the day's page, or from its routine when it was never touched on that day.
 */
async function readAgendaAlert(id: string): Promise<{ title: string; body: string; url: string } | null> {
  const m = /^ag:(\d{4}-\d{2}-\d{2}):(.+)$/.exec(id);
  if (!m) return null;
  const [, day, activityId] = m as unknown as [string, string, string];
  const url = `${scope}?section=agenda&day=${day}&activity=${encodeURIComponent(activityId)}`;
  const page = await readNote(`agenda-${day}`).catch(() => null);
  let item: { text: string; time?: string; alert?: number } | undefined = page?.agenda?.activities?.find(
    (a) => a.id === activityId,
  );
  if (!item && activityId.startsWith('routine:')) {
    item = (await readNote(activityId.slice('routine:'.length)).catch(() => null))?.agenda?.routine;
  }
  if (!item) return { title: 'Agenda', body: 'Tienes una actividad', url };
  const time = item.time ?? '';
  const alert = item.alert ?? 0;
  const lead = alert >= 60 ? `${alert / 60} h` : `${alert} min`;
  const body = !time
    ? 'Tienes una actividad'
    : alert === 0
      ? `Ahora · ${time}`
      : alert >= 1440
        ? `Mañana a las ${time}`
        : `A las ${time} (en ${lead})`;
  return { title: item.text || 'Agenda', body, url };
}

/**
 * Since 1.21 the push server only knows which note is due, not its words:
 * title and text are read here, from this device's own copy of the notes.
 */
function readNote(id: string): Promise<StoredNote | null> {
  return new Promise((resolve) => {
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open('cookyecatnotes');
    } catch {
      return resolve(null);
    }
    // No notes database on this device: don't create one.
    req.onupgradeneeded = () => {
      req.transaction?.abort();
      resolve(null);
    };
    req.onerror = () => resolve(null);
    req.onsuccess = () => {
      const db = req.result;
      try {
        const get = db.transaction('notes', 'readonly').objectStore('notes').get(id);
        get.onsuccess = () => (resolve((get.result as StoredNote | undefined) ?? null), db.close());
        get.onerror = () => (resolve(null), db.close());
      } catch {
        resolve(null);
        db.close();
      }
    };
  });
}

/**
 * With an app password the page asks (notificationPrivacy.ts, through Cache
 * Storage) that notifications never show what a note or activity says.
 */
async function hideContent(): Promise<boolean> {
  try {
    const res = await (await caches.open('ccn-prefs')).match('notification-privacy');
    return Boolean(res && ((await res.json()) as { hide?: unknown }).hide === true);
  } catch {
    return false;
  }
}

self.addEventListener('push', (event) => {
  let data: PushPayload = {};
  try {
    data = (event.data?.json() as PushPayload | null) ?? {};
  } catch {
    data = { body: event.data?.text() };
  }
  // Always show something: Safari revokes the push subscription of a site
  // whose push events don't display a notification.
  const id = typeof data.id === 'string' && data.id ? data.id : 'reminder';
  const url = data.test || id === 'reminder' ? scope : `${scope}?note=${encodeURIComponent(id)}`;
  event.waitUntil(
    (async () => {
      const hide = await hideContent();
      if (id.startsWith('ag:')) {
        const a = await readAgendaAlert(id).catch(() => null);
        await self.registration.showNotification((hide ? null : a?.title) ?? 'Agenda', {
          body: a?.body ?? 'Tienes una actividad',
          tag: `reminder-${id}`,
          icon: `${scope}icons/icon-192.png`,
          badge: `${scope}icons/badge-96.png`,
          requireInteraction: true,
          data: { url: a?.url ?? scope },
          ...({ actions: [{ action: 'done', title: 'Hecho' }] } as object),
        });
        return;
      }
      const note =
        !data.test && id !== 'reminder' && !(data.title && data.body) ? await readNote(id).catch(() => null) : null;
      // A private note never shows its title or text (lock screen), nor does
      // any note while the app has a password.
      // What IndexedDB holds is read as is here: a damaged note must not stop the notification.
      const noteTitle = typeof note?.title === 'string' ? note.title : '';
      const noteText = typeof note?.text === 'string' ? note.text : '';
      const title = data.title || (note?.locked || hide ? '' : noteTitle) || 'Recordatorio';
      const body =
        data.body ||
        (note ? (note.locked ? 'Nota privada' : hide ? '' : noteText.slice(0, 180)) : '') ||
        (data.test ? 'Notificación de prueba: los avisos llegan bien.' : 'Tienes un recordatorio');
      await self.registration.showNotification(title, {
        body,
        tag: data.test ? 'push-test' : `reminder-${id}`,
        icon: `${scope}icons/icon-192.png`,
        badge: `${scope}icons/badge-96.png`,
        requireInteraction: !data.test,
        data: { noteId: id, url },
        // `actions` is not in every lib.dom version yet.
        ...(data.test
          ? {}
          : ({
              actions: [
                { action: 'snooze', title: 'Posponer 10 min' },
                { action: 'done', title: 'Hecho' },
              ],
            } as object)),
      });
    })(),
  );
});

// --- Notification clicks: focus the app (or open it) on the right note ------
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data as { url?: string } | undefined;
  // Only ever open pages of this app, and add the action as a real query
  // parameter (the base may have no "?" yet).
  const target = new URL(data?.url ?? scope, scope);
  if (!target.href.startsWith(scope)) target.href = scope;
  if (event.action) target.searchParams.set('action', event.action);
  const url = target.href;

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const client = windows.find((c) => c.url.startsWith(scope));
      if (client) {
        client.postMessage({ type: 'open-url', url });
        if (event.action !== 'snooze' && event.action !== 'done') await client.focus();
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
