import { create } from 'zustand';
import { anchorDay, anchorMinute, isReminderPending, normalizeEvery, seriesNext } from '@/core/reminder';
import { useNotes } from '@/features/notes/notesStore';
import { reminderRelevantChange } from '@/features/notes/reminderDiff';
import { sessionKeys } from '@/features/lock/serverAuth';
import { upcomingAlerts } from './agendaAlerts';
import { PERMISSION_GRANTED_EVENT } from './notifications';

/**
 * Web Push bridge so reminders arrive with the app fully closed (required on
 * iPhone). Enabled when VITE_PUSH_API points at the reminders backend
 * (server/), which exposes:
 *   GET  {api}/vapid-public-key        → text/plain public key
 *   PUT  {api}/reminders               → { subscription, reminders[] }  (410 = subscription dead)
 *   POST {api}/push/status             → what the server knows about this device
 *   POST {api}/push/test               → sends a test push right now
 * The backend sends a push at each `at`; the service worker shows it.
 */
const API = import.meta.env.VITE_PUSH_API as string | undefined;

export const pushEnabled = Boolean(API);

/** Outcome of the last upload of this device's reminders, shown in Ajustes. */
export interface PushSyncState {
  lastSyncAt: number | null;
  lastError: string | null;
  count: number | null;
}

const DIAG_KEY = 'ccn.push';

function loadState(): PushSyncState {
  try {
    return { lastSyncAt: null, lastError: null, count: null, ...JSON.parse(localStorage.getItem(DIAG_KEY) ?? '{}') };
  } catch {
    return { lastSyncAt: null, lastError: null, count: null };
  }
}

export const usePushSync = create<PushSyncState>(() => loadState());

function record(patch: Partial<PushSyncState>): void {
  usePushSync.setState(patch);
  try {
    localStorage.setItem(DIAG_KEY, JSON.stringify(usePushSync.getState()));
  } catch {
    /* Private mode: diagnostics only live in memory. */
  }
}

export function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** True when a subscription was made with a different server key (it can never receive our pushes). */
export function keyMismatch(current: ArrayBuffer | null | undefined, serverKey: Uint8Array): boolean {
  if (!current) return false;
  const a = new Uint8Array(current);
  if (a.length !== serverKey.length) return true;
  return a.some((b, i) => b !== serverKey[i]);
}

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = setTimeout(() => reject(new Error(`${what}: sin respuesta tras ${ms / 1000} s`)), ms);
    p.then(
      (v) => (clearTimeout(id), resolve(v)),
      (e: unknown) => (clearTimeout(id), reject(e instanceof Error ? e : new Error(String(e)))),
    );
  });
}

export function pushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

let serverKey: Promise<Uint8Array> | null = null;
function vapidKey(): Promise<Uint8Array> {
  serverKey ??= fetch(`${API}/vapid-public-key`, { cache: 'no-store' })
    .then((r) => {
      if (!r.ok) throw new Error(`clave del servidor: HTTP ${r.status}`);
      return r.text();
    })
    .then((k) => urlBase64ToUint8Array(k.trim()))
    .catch((e: unknown) => {
      serverKey = null;
      throw e;
    });
  return serverKey;
}

/** The current subscription (made if needed), or null when push can't be used here. */
export async function ensureSubscription(fresh = false): Promise<PushSubscription | null> {
  if (!API || !pushSupported() || Notification.permission !== 'granted') return null;
  const reg = await withTimeout(navigator.serviceWorker.ready, 10_000, 'service worker');
  const key = await vapidKey();
  let sub = await reg.pushManager.getSubscription();
  // A subscription made for another server key (keys regenerated on the VPS)
  // or one the server reported dead must be replaced, or nothing ever arrives.
  if (sub && (fresh || keyMismatch(sub.options?.applicationServerKey, key))) {
    await sub.unsubscribe().catch(() => false);
    sub = null;
  }
  return (
    sub ??
    withTimeout(
      reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key as Uint8Array<ArrayBuffer> }),
      20_000,
      'suscripción push',
    )
  );
}

/** Longest reminder id the push server takes (server/src/schedule.js). */
export const MAX_ID_LENGTH = 64;

/**
 * What the push server stores: only when, and which note (or which agenda
 * activity, as `ag:<day>:<activity>`). Title and text stay
 * on this device (the server and its copies would otherwise hold them in the
 * clear): the service worker reads them from IndexedDB when the push arrives.
 */
export function pendingReminders(): {
  id: string;
  at: number;
  repeat: string;
  every: number;
  monthDay?: number;
  minute?: number;
  title: string;
  body: string;
}[] {
  return Object.values(useNotes.getState().notes)
    .filter((n) => n.trashedAt === null && isReminderPending(n.reminder))
    .flatMap((n) => {
      const r = n.reminder!;
      const day = anchorDay(r);
      const minute = anchorMinute(r);
      const repeating = {
        id: n.id,
        repeat: r.repeat,
        every: normalizeEvery(r.every),
        ...(day !== undefined && { monthDay: day }),
        ...(minute !== undefined && { minute }),
        title: '',
        body: '',
      };
      // Postponed occurrence of a repeating reminder: the server sends the
      // postponed one once, and the series goes on at its usual time.
      const next = seriesNext(r);
      if (next !== null) return [{ ...repeating, at: r.at, repeat: 'none', every: 1 }, { ...repeating, at: next }];
      return [{ ...repeating, at: r.at }];
    })
    .concat(upcomingAlerts().map((a) => ({ id: a.id, at: a.at, repeat: 'none', every: 1, title: '', body: '' })))
    // The server refuses the WHOLE list if one id is longer than it accepts
    // (an activity id from an import or another device): leave that one out
    // so every other reminder still arrives with the app closed.
    .filter((r) => r.id.length <= MAX_ID_LENGTH);
}

async function put(sub: PushSubscription, keepalive: boolean): Promise<Response> {
  // Registering a NEW device takes the app password (strangers can't fill the server's device list).
  const authKey = (await sessionKeys())?.authKey;
  const body = JSON.stringify({ subscription: sub.toJSON(), reminders: pendingReminders(), authKey });
  return fetch(`${API}/reminders`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body,
    // Lets the upload finish when iOS suspends the app right after a change.
    keepalive: keepalive && body.length < 60_000,
  });
}

/** Uploads this device's pending reminders to the push server. */
export async function syncReminders({ keepalive = false } = {}): Promise<void> {
  if (!API || !useNotes.getState().hydrated) return;
  try {
    let sub = await ensureSubscription();
    if (!sub) return;
    let res = await put(sub, keepalive);
    if (res.status === 410) {
      // The push service dropped this subscription: make a new one.
      sub = await ensureSubscription(true);
      if (!sub) return;
      res = await put(sub, keepalive);
    }
    if (!res.ok) throw new Error(`servidor de avisos: HTTP ${res.status}`);
    const { count, dropped } = (await res.json()) as { count?: number; dropped?: number };
    record({
      lastSyncAt: Date.now(),
      // The server keeps the soonest ones; the rest go up later, as their turn comes.
      lastError: dropped ? `El servidor guarda los ${count ?? ''} avisos más próximos; ${dropped} más lejanos se enviarán más adelante.` : null,
      count: count ?? null,
    });
  } catch (e) {
    record({ lastError: e instanceof Error ? e.message : String(e) });
    console.warn('[push]', e);
  }
}

export interface ServerPushStatus {
  known: boolean;
  expired: boolean;
  count: number;
  next: number | null;
  lastOkAt: number | null;
  lastError: { at: number; status?: number; message: string } | null;
  serverTime: number;
  timeZone: string;
}

/** Asks the server about this device; null when there is no subscription yet. */
export async function serverStatus(): Promise<ServerPushStatus | null> {
  if (!API || !pushSupported()) return null;
  const reg = await withTimeout(navigator.serviceWorker.ready, 5000, 'service worker');
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return null;
  const res = await fetch(`${API}/push/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: sub.endpoint }),
  });
  if (!res.ok) throw new Error(`servidor de avisos: HTTP ${res.status}`);
  return (await res.json()) as ServerPushStatus;
}

/** Asks the server to push a test notification to this device right now. */
export async function sendTestPush(body: string, delayMs = 0): Promise<void> {
  if (!API) throw new Error('esta versión no tiene servidor de avisos');
  let sub = await ensureSubscription();
  if (!sub) throw new Error('no hay suscripción push');
  // A device the server doesn't know yet needs the app password for a test.
  const authKey = (await sessionKeys())?.authKey;
  const send = (s: PushSubscription): Promise<Response> =>
    fetch(`${API}/push/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: s.toJSON(), body, delayMs, authKey }),
    });
  let res = await send(sub);
  if (res.status === 410) {
    sub = await ensureSubscription(true);
    if (!sub) throw new Error('no hay suscripción push');
    res = await send(sub);
    void syncReminders();
  }
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string; status?: number | null };
    throw new Error(
      err.status ? `el servicio push respondió ${err.status}: ${err.error ?? ''}` : (err.error ?? `HTTP ${res.status}`),
    );
  }
}

export function endpointHost(endpoint: string | undefined): string | null {
  if (!endpoint) return null;
  try {
    return new URL(endpoint).host;
  } catch {
    return null;
  }
}

export function startPushSync(): () => void {
  if (!API) return () => {};
  // null: the first hydrated snapshot always registers the device, even with
  // no reminders, so Ajustes can tell "registered" from "never reached the server".
  let last: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let dirty = false;
  const syncNow = (): void => {
    dirty = false;
    clearTimeout(timer);
    void syncReminders();
  };
  const unsub = useNotes.subscribe((s, prev) => {
    if (!s.hydrated) return;
    if (prev.hydrated && !reminderRelevantChange(prev, s)) return;
    const sig = Object.values(s.notes)
      .filter((n) => n.trashedAt === null && isReminderPending(n.reminder))
      .map((n) => `${n.id}:${n.reminder!.at}:${n.reminder!.repeat}:${normalizeEvery(n.reminder!.every)}:${anchorDay(n.reminder!) ?? ''}:${anchorMinute(n.reminder!) ?? ''}:${n.reminder!.series ?? ''}`)
      .concat(upcomingAlerts().map((a) => `${a.id}:${a.at}`))
      .join('|');
    if (sig === last) return;
    last = sig;
    dirty = true;
    clearTimeout(timer);
    timer = setTimeout(syncNow, 800);
  });
  // iOS freezes the app as soon as it leaves the screen: upload a pending
  // change right away (keepalive) instead of waiting for the debounce.
  // Coming back refreshes the registration (subscriptions can be renewed).
  const onVisibility = (): void => {
    if (document.visibilityState === 'hidden') {
      if (dirty) {
        dirty = false;
        clearTimeout(timer);
        void syncReminders({ keepalive: true });
      }
    } else syncNow();
  };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener(PERMISSION_GRANTED_EVENT, syncNow);
  return () => {
    unsub();
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener(PERMISSION_GRANTED_EVENT, syncNow);
  };
}
