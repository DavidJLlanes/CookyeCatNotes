/**
 * With an app password, notifications keep the notes out of sight: a lock
 * screen shows "Recordatorio" / "Agenda" and a generic line, never the title
 * or the text. The page knows whether there is a password (lockStore tells it
 * here); the service worker, which shows the pushes that arrive with the app
 * closed, can't read localStorage, so the choice is also kept in Cache Storage
 * under PRIVACY_CACHE / PRIVACY_URL (read in sw.ts).
 */
export const PRIVACY_CACHE = 'ccn-prefs';
export const PRIVACY_URL = 'notification-privacy';

let hidden = false;
let published = false;

/** True when notifications must not show what a note or activity says. */
export function hideNotificationContent(): boolean {
  return hidden;
}

export function setNotificationPrivacy(hide: boolean): void {
  if (hide === hidden && published) return;
  hidden = hide;
  published = true;
  if (typeof caches === 'undefined') return;
  void caches
    .open(PRIVACY_CACHE)
    .then((c) =>
      c.put(PRIVACY_URL, new Response(JSON.stringify({ hide }), { headers: { 'Content-Type': 'application/json' } })),
    )
    .catch(() => {
      /* Storage blocked: pushes keep showing the words, as before. */
    });
}
