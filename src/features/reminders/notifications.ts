import type { Note } from '@/core/note';
import { t } from '@/i18n';
import { hideNotificationContent } from './notificationPrivacy';

/** True when a push backend is configured: it owns system notifications, so local ones replace silently. */
const pushConfigured = Boolean(import.meta.env.VITE_PUSH_API);

/** Fired on window when the user grants notification permission. */
export const PERMISSION_GRANTED_EVENT = 'ccn:notifications-granted';

export type NotificationStatus = 'granted' | 'denied' | 'default' | 'unsupported' | 'ios-needs-install';

export function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function notificationStatus(): NotificationStatus {
  if (!('Notification' in window)) return isIos() && !isStandalone() ? 'ios-needs-install' : 'unsupported';
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationStatus> {
  if (!('Notification' in window)) return notificationStatus();
  try {
    await Notification.requestPermission();
  } catch {
    /* Older Safari: callback form only. */
  }
  const status = notificationStatus();
  if (status === 'granted') window.dispatchEvent(new Event(PERMISSION_GRANTED_EVENT));
  return status;
}

const base = import.meta.env.BASE_URL;

export function noteUrl(noteId: string): string {
  return `${base}?note=${encodeURIComponent(noteId)}`;
}

type RichOptions = NotificationOptions & {
  actions?: { action: string; title: string }[];
  vibrate?: number[];
  renotify?: boolean;
};

/**
 * Shows a system notification: through the service worker when there is one
 * (required on Android; the only way to have buttons), otherwise with the
 * page's Notification constructor, which throws a TypeError when given
 * `actions`, so they are left out there. Resolves once it is on screen and
 * rejects if the system refuses it.
 */
export async function showSystemNotification(title: string, options: RichOptions, url: string): Promise<void> {
  const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
  if (reg) return reg.showNotification(title, options);
  const { actions: _buttons, ...plain } = options;
  const n = new Notification(title, plain);
  n.onclick = () => {
    window.focus();
    window.location.assign(url);
  };
}

/** What a notification about this note may show: a private note shows neither its title nor its text. */
export function reminderWords(note: Pick<Note, 'title' | 'text' | 'locked'>): { title: string; body: string } {
  if (note.locked) return { title: t.reminder.title, body: t.privacy.locked };
  // App password on: nothing of the note on the lock screen.
  if (hideNotificationContent()) return { title: t.reminder.title, body: t.reminder.notificationFallbackBody };
  return {
    title: note.title.trim() || t.reminder.title,
    body: note.text.trim().slice(0, 180) || t.reminder.notificationFallbackBody,
  };
}

/**
 * Shows a note's reminder as a system notification. Resolves true once it is
 * shown, false when notifications aren't allowed here; rejects if it failed.
 */
export async function showReminderNotification(note: Note): Promise<boolean> {
  if (notificationStatus() !== 'granted') return false;
  const { title, body } = reminderWords(note);
  await showSystemNotification(
    title,
    {
      body,
      tag: `reminder-${note.id}`,
      renotify: !pushConfigured,
      requireInteraction: true,
      icon: `${base}icons/icon-192.png`,
      badge: `${base}icons/badge-96.png`,
      vibrate: [30, 60, 30],
      data: { noteId: note.id, url: noteUrl(note.id) },
      actions: [
        { action: 'snooze', title: t.reminder.snooze },
        { action: 'done', title: t.reminder.done },
      ],
    },
    noteUrl(note.id),
  );
  return true;
}

/** Shows a notification from this device right now (no server involved). Throws if the system refuses. */
export async function showLocalTestNotification(body: string): Promise<void> {
  if (notificationStatus() !== 'granted') throw new Error('permiso no concedido');
  const options: NotificationOptions = { body, tag: 'local-test', icon: `${base}icons/icon-192.png`, badge: `${base}icons/badge-96.png` };
  const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
  if (reg) await reg.showNotification('CookyeCat Notes', options);
  else new Notification('CookyeCat Notes', options);
}
