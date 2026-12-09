import { t } from '@/i18n';
import { isReminderPending } from '@/core/reminder';
import { useNotes } from '@/features/notes/notesStore';
import { PERMISSION_GRANTED_EVENT } from './notifications';

/**
 * Optional Web Push bridge so reminders arrive with the app fully closed
 * (required on iPhone). Enabled when VITE_PUSH_API points at the reminders
 * backend, which must expose:
 *   GET  {api}/vapid-public-key        → text/plain public key
 *   PUT  {api}/reminders               → body { subscription, reminders[] }
 * The backend sends a push at each `at`; the service worker shows it.
 */
const API = import.meta.env.VITE_PUSH_API as string | undefined;

export const pushEnabled = Boolean(API);

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function subscription(): Promise<PushSubscription | null> {
  if (!API || !('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  if (Notification.permission !== 'granted') return null;
  const reg = await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  if (existing) return existing;
  const key = await (await fetch(`${API}/vapid-public-key`)).text();
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key.trim()) });
}

async function sync(): Promise<void> {
  const sub = await subscription();
  if (!sub) return;
  const reminders = Object.values(useNotes.getState().notes)
    .filter((n) => n.trashedAt === null && isReminderPending(n.reminder))
    .map((n) => ({
      id: n.id,
      at: n.reminder!.at,
      repeat: n.reminder!.repeat,
      title: n.title,
      body: n.locked ? t.privacy.locked : n.text.slice(0, 180),
    }));
  await fetch(`${API}/reminders`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription: sub.toJSON(), reminders }),
  });
}

export function startPushSync(): () => void {
  if (!API) return () => {};
  let last = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  const unsub = useNotes.subscribe((s) => {
    if (!s.hydrated) return;
    const sig = Object.values(s.notes)
      .filter((n) => n.trashedAt === null && isReminderPending(n.reminder))
      .map((n) => `${n.id}:${n.reminder!.at}:${n.title.length}`)
      .join('|');
    if (sig === last) return;
    last = sig;
    clearTimeout(timer);
    timer = setTimeout(() => void sync().catch((e) => console.warn('[push]', e)), 1500);
  });
  const syncNow = (): void => void sync().catch((e) => console.warn('[push]', e));
  // Subscribe as soon as permission is granted, and refresh on every launch.
  window.addEventListener(PERMISSION_GRANTED_EVENT, syncNow);
  const initial = setTimeout(syncNow, 3000);
  return () => {
    unsub();
    clearTimeout(timer);
    clearTimeout(initial);
    window.removeEventListener(PERMISSION_GRANTED_EVENT, syncNow);
  };
}
