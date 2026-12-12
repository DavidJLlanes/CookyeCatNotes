import { MAX_EVERY, type Note, type Reminder, type RepeatRule } from './note';

/** A whole number from 1 to MAX_EVERY; anything else (absent, 0, 2.5, text) is 1. */
export function normalizeEvery(every: unknown): number {
  const n = Number(every);
  return Number.isInteger(n) && n >= 1 && n <= MAX_EVERY ? n : 1;
}

/** Returns the occurrence that follows `at` for a repeating rule, every `every` units. */
export function nextOccurrence(at: number, repeat: RepeatRule, every: number = 1): number | null {
  if (repeat === 'none') return null;
  const n = normalizeEvery(every);
  const d = new Date(at);
  switch (repeat) {
    case 'daily':
      d.setDate(d.getDate() + n);
      break;
    case 'weekly':
      d.setDate(d.getDate() + 7 * n);
      break;
    case 'monthly': {
      const day = d.getDate();
      d.setDate(1);
      d.setMonth(d.getMonth() + n);
      const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      d.setDate(Math.min(day, lastDay));
      break;
    }
    case 'yearly': {
      const month = d.getMonth();
      d.setFullYear(d.getFullYear() + n);
      // 29 Feb → 28 Feb on non-leap years.
      if (d.getMonth() !== month) d.setDate(0);
      break;
    }
  }
  return d.getTime();
}

/**
 * The reminder state after its current occurrence has been delivered.
 * Repeating reminders roll forward past `now`; one-shot ones keep `at` and record `firedAt`.
 */
export function afterFired(reminder: Reminder, now: number): Reminder {
  let next = nextOccurrence(reminder.at, reminder.repeat, reminder.every);
  if (next === null) return { ...reminder, firedAt: now };
  while (next <= now) next = nextOccurrence(next, reminder.repeat, reminder.every)!;
  return { ...reminder, at: next, firedAt: null };
}

export function isReminderPending(reminder: Reminder | null): reminder is Reminder {
  return reminder !== null && reminder.firedAt === null;
}

/** Active (not trashed) notes whose pending reminder is due at `now`. */
export function dueNotes(notes: readonly Note[], now: number): Note[] {
  return notes.filter((n) => n.trashedAt === null && isReminderPending(n.reminder) && n.reminder.at <= now);
}

/** Epoch ms of the soonest pending reminder in the future, or null. */
export function nextDueAt(notes: readonly Note[], now: number): number | null {
  let min: number | null = null;
  for (const n of notes) {
    if (n.trashedAt !== null || !isReminderPending(n.reminder)) continue;
    const at = n.reminder.at;
    if (at > now && (min === null || at < min)) min = at;
  }
  return min;
}

/** Quick presets shown in the reminder picker, computed relative to `now`. */
export function reminderPresets(now: Date): { key: string; at: number }[] {
  const at = (days: number, hours: number): number => {
    const d = new Date(now);
    d.setDate(d.getDate() + days);
    d.setHours(hours, 0, 0, 0);
    return d.getTime();
  };
  const presets: { key: string; at: number }[] = [];
  const laterToday = at(0, now.getHours() < 17 ? 18 : 20);
  if (laterToday > now.getTime() + 30 * 60_000) presets.push({ key: 'laterToday', at: laterToday });
  presets.push({ key: 'tomorrow', at: at(1, 9) });
  const daysToMonday = ((8 - now.getDay()) % 7) || 7;
  presets.push({ key: 'nextWeek', at: at(daysToMonday, 9) });
  return presets;
}
