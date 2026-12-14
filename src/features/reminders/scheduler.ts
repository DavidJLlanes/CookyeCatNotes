import type { Note } from '@/core/note';
import { afterFired, dueNotes, nextDueAt } from '@/core/reminder';
import { fmt, formatWhen, t } from '@/i18n';
import { useLock } from '@/features/lock/lockStore';
import { useNotes } from '@/features/notes/notesStore';
import { reminderRelevantChange } from '@/features/notes/reminderDiff';
import { feedback } from '@/features/sound/feedback';
import { useUi } from '@/features/shell/uiStore';
import { showReminderNotification } from './notifications';

/** Reminders missed by more than this are marked as delivered without a ping. */
const STALE_MS = 12 * 60 * 60 * 1000;
/** setTimeout overflows past ~24.8 days; re-arm in chunks. */
const MAX_TIMEOUT = 2 ** 31 - 1;

let timer: ReturnType<typeof setTimeout> | undefined;

function deliver(notes: Note[], now: number): void {
  const store = useNotes.getState();
  for (const note of notes) {
    const reminder = note.reminder!;
    const fresh = now - reminder.at < STALE_MS;
    if (fresh) {
      showReminderNotification(note).catch((e: unknown) => console.warn('[reminder] notification failed', e));
      // Not over the lock screen; and a private note never shows its text.
      if (document.visibilityState === 'visible' && useLock.getState().mode === 'open') {
        feedback('chime');
        const label = note.title.trim() || (note.locked ? '' : note.text.trim().slice(0, 40)) || t.reminder.title;
        useUi.getState().toast(`⏰ ${label}`, {
          label: t.reminder.view,
          run: () => useUi.getState().openEditor(note.id, null),
        });
      }
    }
    store.update(note.id, { reminder: afterFired(reminder, now) }, { touch: false });
  }
}

function check(): void {
  clearTimeout(timer);
  const notes = Object.values(useNotes.getState().notes);
  const now = Date.now();
  const due = dueNotes(notes, now);
  if (due.length) deliver(due, now);
  const next = nextDueAt(Object.values(useNotes.getState().notes), Date.now());
  if (next !== null) timer = setTimeout(check, Math.min(MAX_TIMEOUT, Math.max(250, next - Date.now())));
}

/**
 * In-page scheduler: fires at the exact time while the app is open or alive in
 * the background, and catches up on anything missed when it is reopened.
 * Delivery with the app fully closed is handled by the push backend (pushSync).
 */
export function startReminderScheduler(): () => void {
  let lastSignature = '';
  const unsub = useNotes.subscribe((s, prev) => {
    if (!s.hydrated) return;
    if (prev.hydrated && !reminderRelevantChange(prev, s)) return;
    const signature = Object.values(s.notes)
      .map((n) => (n.reminder && n.trashedAt === null ? `${n.id}:${n.reminder.at}:${n.reminder.firedAt}` : ''))
      .join('|');
    if (signature !== lastSignature) {
      lastSignature = signature;
      check();
    }
  });
  const onVisible = (): void => {
    if (document.visibilityState === 'visible') check();
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('focus', check);
  // Wake-up guard: timers are throttled in background tabs; re-check every 30s.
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

export function reminderSetMessage(at: number): string {
  return fmt(t.toast.reminderSet, { when: formatWhen(at).toLowerCase() });
}
