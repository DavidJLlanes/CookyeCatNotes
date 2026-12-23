import { MAX_EVERY, type Note, type Reminder, type RepeatRule } from './note';

/** A whole number from 1 to MAX_EVERY; anything else (absent, 0, 2.5, text) is 1. */
export function normalizeEvery(every: unknown): number {
  const n = Number(every);
  return Number.isInteger(n) && n >= 1 && n <= MAX_EVERY ? n : 1;
}

/** A day of the month from 1 to 31, or undefined. */
export function normalizeMonthDay(day: unknown): number | undefined {
  const n = Number(day);
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : undefined;
}

/**
 * Returns the occurrence that follows `at` for a repeating rule, every `every`
 * units. `monthDay` is the day of the month the reminder was set for: a
 * monthly reminder on the 31st falls on the 28th/29th/30th in shorter months
 * and goes back to the 31st when the month has one (same for 29 Feb yearly).
 */
export function nextOccurrence(at: number, repeat: RepeatRule, every: number = 1, monthDay?: number, minute?: number): number | null {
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
      const day = normalizeMonthDay(monthDay) ?? d.getDate();
      d.setDate(1);
      d.setMonth(d.getMonth() + n);
      const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      d.setDate(Math.min(day, lastDay));
      break;
    }
    case 'yearly': {
      // 29 Feb → 28 Feb on non-leap years, and back to the 29th on leap years.
      const day = normalizeMonthDay(monthDay) ?? d.getDate();
      const month = d.getMonth();
      d.setDate(1);
      d.setFullYear(d.getFullYear() + n);
      d.setMonth(month);
      d.setDate(Math.min(day, new Date(d.getFullYear(), month + 1, 0).getDate()));
      break;
    }
  }
  // Back to the time it was set for (a missing hour on a DST night moved it).
  const m = normalizeMinute(minute);
  if (m !== undefined) d.setHours(Math.floor(m / 60), m % 60, 0, 0);
  return d.getTime();
}

/** A time of day in minutes (0–1439), or undefined. */
export function normalizeMinute(minute: unknown): number | undefined {
  const n = Number(minute);
  return minute !== undefined && minute !== null && Number.isInteger(n) && n >= 0 && n < 1440 ? n : undefined;
}

/**
 * The time of day a repeating reminder belongs to: the one it remembers, or
 * (reminders from before 1.52) the time of its series' current date.
 */
export function anchorMinute(reminder: Pick<Reminder, 'at' | 'repeat' | 'minute' | 'series'>): number | undefined {
  if (reminder.repeat === 'none') return undefined;
  const known = normalizeMinute(reminder.minute);
  if (known !== undefined) return known;
  const d = new Date(reminder.series ?? reminder.at);
  return d.getHours() * 60 + d.getMinutes();
}

/**
 * The reminder state after its current occurrence has been delivered.
 * Repeating reminders roll forward past `now`; one-shot ones keep `at` and record `firedAt`.
 */
export function afterFired(reminder: Reminder, now: number): Reminder {
  const day = anchorDay(reminder);
  const minute = anchorMinute(reminder);
  // A postponed occurrence: the series goes on from where it was, not from the postponed time.
  const { series, ...rest } = reminder;
  let next = nextOccurrence(series ?? reminder.at, reminder.repeat, reminder.every, day, minute);
  if (next === null) return { ...rest, firedAt: now };
  while (next <= now) next = nextOccurrence(next, reminder.repeat, reminder.every, day, minute)!;
  return { ...rest, at: next, firedAt: null, ...(day !== undefined && { monthDay: day }), ...(minute !== undefined && { minute }) };
}

/**
 * «Posponer»: the reminder shows again `delay` ms from now. A repeating one
 * remembers the occurrence it came from, so its later dates stay where they were.
 */
export function postpone(reminder: Reminder, now: number, delay: number): Reminder {
  const day = anchorDay(reminder);
  const minute = anchorMinute(reminder);
  return {
    ...reminder,
    at: now + delay,
    firedAt: null,
    ...(reminder.repeat !== 'none' && { series: reminder.series ?? reminder.at }),
    ...(day !== undefined && { monthDay: day }),
    ...(minute !== undefined && { minute }),
  };
}

/** For a postponed repeating reminder: when its series comes next, after the postponed time. */
export function seriesNext(reminder: Reminder): number | null {
  if (reminder.series === undefined || reminder.repeat === 'none') return null;
  return afterFired(reminder, reminder.at).at;
}

/**
 * The day of the month a monthly or yearly reminder belongs to: the one it
 * remembers, or (reminders from before 1.28) the day of its current date.
 */
export function anchorDay(reminder: Pick<Reminder, 'at' | 'repeat' | 'monthDay' | 'series'>): number | undefined {
  if (reminder.repeat !== 'monthly' && reminder.repeat !== 'yearly') return undefined;
  return normalizeMonthDay(reminder.monthDay) ?? new Date(reminder.series ?? reminder.at).getDate();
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
