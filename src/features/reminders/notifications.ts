import type { Note } from '@/core/note';
import { t } from '@/i18n';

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

/** Shows a system notification through the service worker (required on Android). */
export async function showReminderNotification(note: Note): Promise<void> {
  if (notificationStatus() !== 'granted') return;
  const title = note.title.trim() || t.reminder.title;
  const body = (note.locked ? t.privacy.locked : note.text.trim().slice(0, 180)) || t.reminder.notificationFallbackBody;
  const options: NotificationOptions & { actions?: { action: string; title: string }[]; vibrate?: number[]; renotify?: boolean } = {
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
  };
  const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
  if (reg) {
    await reg.showNotification(title, options);
    return;
  }
  const n = new Notification(title, options);
  n.onclick = () => {
    window.focus();
    window.location.assign(noteUrl(note.id));
  };
}

/** Shows a notification from this device right now (no server involved). Throws if the system refuses. */
export async function showLocalTestNotification(body: string): Promise<void> {
  if (notificationStatus() !== 'granted') throw new Error('permiso no concedido');
  const options: NotificationOptions = { body, tag: 'local-test', icon: `${base}icons/icon-192.png`, badge: `${base}icons/badge-96.png` };
  const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
  if (reg) await reg.showNotification('CookyeCat Notes', options);
  else new Notification('CookyeCat Notes', options);
}
