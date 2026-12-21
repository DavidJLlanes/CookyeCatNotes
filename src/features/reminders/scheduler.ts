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
/** Notes whose reminder is being shown right now (a check can run again meanwhile). */
const delivering = new Set<string>();
/** Failed attempts per occurrence (`id:at`): retried on the next checks, then given up. */
const failures = new Map<string, number>();
const MAX_ATTEMPTS = 5;
/** Notes whose notification was answered («Hecho», «Posponer») before the app loaded: not shown again. */
const answered = new Map<string, number>();
/** How long such an answer counts (only for the occurrence that was due as the app opened). */
const ANSWER_MS = 2 * 60 * 1000;

/**
 * Marks a note's due reminder as already seen by the person (they tapped a
 * button on its notification), so opening the app doesn't show it again.
 */
export function acknowledgeReminder(noteId: string): void {
  answered.set(noteId, Date.now() + ANSWER_MS);
}

async function deliverOne(note: Note, now: number): Promise<void> {
  const reminder = note.reminder!;
  const occurrence = `${note.id}:${reminder.at}`;
  const seen = (answered.get(note.id) ?? 0) > now && reminder.at <= now;
  answered.delete(note.id);
  let shown = !(now - reminder.at < STALE_MS) || seen;
  if (!shown) {
    // Not over the lock screen; and a private note never shows its title or text.
    if (document.visibilityState === 'visible' && useLock.getState().mode === 'open') {
      feedback('chime');
      const label = note.locked ? t.reminder.title : note.title.trim() || note.text.trim().slice(0, 40) || t.reminder.title;
      useUi.getState().toast(`⏰ ${label}`, {
        label: t.reminder.view,
        run: () => useUi.getState().openEditor(note.id, null),
      });
      shown = true;
    }
    try {
      // false = notifications not allowed here: nothing to retry, the app shows it as due.
      await showReminderNotification(note);
      shown = true;
    } catch (e) {
      console.warn('[reminder] notification failed', e);
      const attempts = (failures.get(occurrence) ?? 0) + 1;
      failures.set(occurrence, attempts);
      // Kept pending (tried again on the next check), unless it keeps failing.
      if (attempts >= MAX_ATTEMPTS) shown = true;
    }
  }
  if (!shown) return;
  failures.delete(occurrence);
  // The note may have changed while the notification was being shown.
  const current = useNotes.getState().notes[note.id]?.reminder;
  if (!current || current.at !== reminder.at || current.firedAt !== null) return;
  useNotes.getState().update(note.id, { reminder: afterFired(current, Date.now()) }, { touch: false });
}

function deliver(notes: Note[], now: number): void {
  for (const note of notes) {
    if (delivering.has(note.id)) continue;
    delivering.add(note.id);
    void deliverOne(note, now).finally(() => delivering.delete(note.id));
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
