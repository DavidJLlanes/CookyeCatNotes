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
    self.registration.showNotification(data.title || 'Recordatorio', {
      body: data.body || (data.test ? 'Notificación de prueba: los avisos llegan bien.' : 'Tienes un recordatorio'),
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
    }),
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
