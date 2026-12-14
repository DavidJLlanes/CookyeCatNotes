import { agendaAlerts, type AgendaAlert } from '@/core/agenda';
import { fmt, t } from '@/i18n';
import { useAgendaView } from '@/features/agenda/viewStore';
import { useLock } from '@/features/lock/lockStore';
import { useNotes } from '@/features/notes/notesStore';
import { reminderRelevantChange } from '@/features/notes/reminderDiff';
import { useUi } from '@/features/shell/uiStore';
import { feedback } from '@/features/sound/feedback';
import { notificationStatus, requestNotificationPermission } from './notifications';

/**
 * Notifications of agenda activities ("avísame 15 min antes"). The in-page
 * part lives here: it fires while the app is open or alive in the background.
 * With the app closed the push server sends them (pushSync uploads them as
 * one-shot reminders with ids `ag:<day>:<activity>`).
 */

/** How far ahead alerts are uploaded to the push server; refreshed every time the app opens. */
export const ALERT_HORIZON_MS = 60 * 24 * 60 * 60 * 1000;
/** Alerts missed by more than this (app closed) are not shown late by this page. */
const LATE_MS = 2 * 60 * 60 * 1000;
const MAX_TIMEOUT = 2 ** 31 - 1;
const LAST_KEY = 'ccn.agendaAlerts.checked';

const base = import.meta.env.BASE_URL;
const pushConfigured = Boolean(import.meta.env.VITE_PUSH_API);

export function agendaUrl(alert: Pick<AgendaAlert, 'day' | 'activityId'>): string {
  return `${base}?section=agenda&day=${alert.day}&activity=${encodeURIComponent(alert.activityId)}`;
}

/** The line under the activity's text in the notification. */
export function alertBody(alert: Pick<AgendaAlert, 'time' | 'alert'>): string {
  if (alert.alert === 0) return fmt(t.agenda.alertAtTime, { time: alert.time });
  if (alert.alert >= 1440) return fmt(t.agenda.alertDayBefore, { time: alert.time });
  const lead = alert.alert >= 60 ? `${alert.alert / 60} h` : `${alert.alert} min`;
  return fmt(t.agenda.alertBefore, { time: alert.time, lead });
}

export function upcomingAlerts(now = Date.now()): AgendaAlert[] {
  return agendaAlerts(Object.values(useNotes.getState().notes), now, now + ALERT_HORIZON_MS);
}

async function show(alert: AgendaAlert): Promise<void> {
  if (notificationStatus() !== 'granted') return;
  const options: NotificationOptions & { actions?: { action: string; title: string }[]; vibrate?: number[]; renotify?: boolean } = {
    body: alertBody(alert),
    // Same tag as the push the server sends: whichever comes second replaces the first.
    tag: `reminder-${alert.id}`,
    renotify: !pushConfigured,
    requireInteraction: true,
    icon: `${base}icons/icon-192.png`,
    badge: `${base}icons/badge-96.png`,
    vibrate: [30, 60, 30],
    data: { url: agendaUrl(alert) },
    actions: [{ action: 'done', title: t.reminder.done }],
  };
  const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
  if (reg) return reg.showNotification(alert.text, options);
  const n = new Notification(alert.text, options);
  n.onclick = () => {
    window.focus();
    window.location.assign(agendaUrl(alert));
  };
}

function lastChecked(now: number): number {
  const saved = Number(localStorage.getItem(LAST_KEY));
  return Number.isFinite(saved) && saved > 0 && saved <= now ? saved : now;
}

function saveChecked(now: number): void {
  try {
    localStorage.setItem(LAST_KEY, String(now));
  } catch {
    /* Private mode: alerts of a closed app are then not caught up. */
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;

function check(): void {
  clearTimeout(timer);
  if (!useNotes.getState().hydrated) return;
  const now = Date.now();
  // Everything that came due since the last look (the page was asleep or closed), but not hours late.
  const from = Math.max(lastChecked(now) + 1, now - LATE_MS);
  const notes = Object.values(useNotes.getState().notes);
  const due = agendaAlerts(notes, from, now + 1);
  saveChecked(now);
  for (const alert of due) {
    show(alert).catch((e: unknown) => console.warn('[agenda] notification failed', e));
    // Not over the lock screen: the agenda stays out of sight until it is unlocked.
    if (document.visibilityState === 'visible' && useLock.getState().mode === 'open') {
      feedback('chime');
      useUi.getState().toast(`⏰ ${alert.text} · ${alert.time}`, {
        label: t.agenda.alertView,
        run: () => openAgendaDay(alert.day),
      });
    }
  }
  const next = agendaAlerts(notes, now + 1, now + ALERT_HORIZON_MS)[0];
  if (next) timer = setTimeout(check, Math.min(MAX_TIMEOUT, Math.max(250, next.at - Date.now())));
}

export function openAgendaDay(day: string): void {
  useUi.getState().setSection({ kind: 'agenda' });
  useAgendaView.getState().openDay(day);
}

export function startAgendaAlerts(): () => void {
  const unsub = useNotes.subscribe((s, prev) => {
    if (!s.hydrated) return;
    if (prev.hydrated && !reminderRelevantChange(prev, s)) return;
    check();
  });
  const onVisible = (): void => {
    if (document.visibilityState === 'visible') check();
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('focus', check);
  const interval = setInterval(check, 30_000);
  check();
  return () => {
    unsub();
    clearTimeout(timer);
    clearInterval(interval);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('focus', check);
  };
}

/**
 * Asks for notification permission when the first alert is set, and tells
 * the person when notifications can't reach them on this device.
 */
export async function ensureAlertPermission(): Promise<void> {
  let status = notificationStatus();
  if (status === 'default') status = await requestNotificationPermission();
  if (status === 'denied') useUi.getState().toast(t.agenda.alertBlocked);
  else if (status === 'ios-needs-install') useUi.getState().toast(t.agenda.alertIos);
}
