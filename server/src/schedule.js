/**
 * Pure scheduling rules. Mirrors src/core/reminder.ts in the web app:
 * keep both in sync (the test suite checks the same edge cases).
 */

export const REPEATS = ['none', 'daily', 'weekly', 'monthly', 'yearly'];
export const MAX_EVERY = 999;

/** A whole number from 1 to MAX_EVERY; anything else (absent, 0, 2.5, text) is 1. */
export function normalizeEvery(every) {
  const n = Number(every);
  return Number.isInteger(n) && n >= 1 && n <= MAX_EVERY ? n : 1;
}

/** A day of the month from 1 to 31, or undefined. */
export function normalizeMonthDay(day) {
  const n = Number(day);
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : undefined;
}

/**
 * The occurrence after `at`, every `every` days / weeks / months / years.
 * `monthDay` is the day the reminder was set for (31 stays 31 after February).
 */
export function nextOccurrence(at, repeat, every = 1, monthDay, minute) {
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
    default:
      return null;
  }
  // Back to the time it was set for (a missing hour on a DST night moved it).
  const m = normalizeMinute(minute);
  if (m !== undefined) d.setHours(Math.floor(m / 60), m % 60, 0, 0);
  return d.getTime();
}

/** A time of day in minutes (0–1439), or undefined. */
export function normalizeMinute(minute) {
  const n = Number(minute);
  return minute !== undefined && minute !== null && Number.isInteger(n) && n >= 0 && n < 1440 ? n : undefined;
}

const DAY = 24 * 60 * 60 * 1000;

/**
 * Moves a repeating reminder from the distant past to shortly before `now` in
 * one jump, keeping its day and time. Rolling it forward one occurrence at a
 * time from, say, the year −10000 would block the server for minutes.
 */
export function fastForward(at, repeat, now, every = 1, monthDay) {
  if (repeat === 'none' || !(at < now - 400 * DAY * normalizeEvery(every))) return at;
  const n = normalizeEvery(every);
  const d = new Date(at);
  const target = new Date(now - 40 * DAY * n);
  if (Number.isNaN(d.getTime())) return at;
  // Whole steps only, so an "every N" reminder keeps its rhythm.
  if (repeat === 'daily' || repeat === 'weekly') {
    const step = (repeat === 'daily' ? 1 : 7) * n;
    d.setDate(d.getDate() + Math.floor((target.getTime() - d.getTime()) / DAY / step) * step);
  } else if (repeat === 'monthly') {
    const months = (target.getFullYear() - d.getFullYear()) * 12 + (target.getMonth() - d.getMonth()) - 1;
    const day = normalizeMonthDay(monthDay) ?? d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + Math.floor(months / n) * n);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  } else if (repeat === 'yearly') {
    const day = normalizeMonthDay(monthDay) ?? d.getDate();
    const month = d.getMonth();
    const years = target.getFullYear() - 1 - d.getFullYear();
    d.setDate(1);
    d.setFullYear(d.getFullYear() + Math.floor(years / n) * n);
    d.setMonth(month);
    d.setDate(Math.min(day, new Date(d.getFullYear(), month + 1, 0).getDate()));
  }
  return d.getTime();
}

const bad = (message) => Object.assign(new Error(message), { status: 400 });

/**
 * Validates and normalises a reminder list sent by a client. Title and text
 * are dropped (1.21): the server keeps only which note is due and when, and
 * the device's service worker fills in the words from its own copy.
 */
/** Reminders kept per device; the soonest ones when a device sends more. */
export const MAX_REMINDERS = 2000;

export function sanitizeReminders(input, now = Date.now(), out = {}) {
  if (!Array.isArray(input)) throw bad('reminders must be an array');
  // The list is read whole (the body limit already bounds it) and the soonest
  // are kept: cutting it in the order it came used to drop near reminders
  // (agenda alerts come last) without a word. `out.dropped` says how many went.
  const all = input.slice(0, 20_000).map((r) => {
    if (typeof r?.id !== 'string' || !r.id || r.id.length > 64) throw bad('invalid id');
    const at = Number(r.at);
    // Outside what a Date can hold (±8.64e15 ms) nothing would ever be scheduled right.
    if (!Number.isFinite(at) || Math.abs(at) > 8.64e15) throw bad('invalid at');
    const repeat = REPEATS.includes(r.repeat) ? r.repeat : 'none';
    const every = repeat === 'none' ? 1 : normalizeEvery(r.every);
    const monthDay = repeat === 'monthly' || repeat === 'yearly' ? normalizeMonthDay(r.monthDay) : undefined;
    const minute = repeat === 'none' ? undefined : normalizeMinute(r.minute);
    return {
      id: r.id,
      at: fastForward(at, repeat, now, every, monthDay),
      repeat,
      every,
      ...(monthDay !== undefined && { monthDay }),
      ...(minute !== undefined && { minute }),
      title: '',
      body: '',
    };
  });
  if (all.length <= MAX_REMINDERS) return all;
  out.dropped = all.length - MAX_REMINDERS;
  return all.sort((a, b) => a.at - b.at).slice(0, MAX_REMINDERS);
}

const STALE_MS = 12 * 60 * 60 * 1000;

/**
 * Given a device's reminders and the set of already-sent occurrence keys,
 * returns what to send now and the updated reminder list.
 * Occurrences older than 12 h are skipped silently (the app shows them as overdue).
 */
export function collectDue(reminders, sent, now) {
  const toSend = [];
  const next = [];
  for (const r of reminders) {
    if (r.at > now) {
      next.push(r);
      continue;
    }
    const key = `${r.id}:${r.at}`;
    if (!sent.has(key) && now - r.at < STALE_MS) toSend.push({ ...r, key });
    else if (!sent.has(key)) sent.add(key);
    // The day it was set for: the device's, or (older apps) the day of the first date seen here.
    const day = r.repeat === 'monthly' || r.repeat === 'yearly' ? (normalizeMonthDay(r.monthDay) ?? new Date(r.at).getDate()) : undefined;
    // The time of day it belongs to: the device's, or (older apps) the time first seen here.
    const minute = r.repeat === 'none' ? undefined : (normalizeMinute(r.minute) ?? new Date(r.at).getHours() * 60 + new Date(r.at).getMinutes());
    let at = nextOccurrence(fastForward(r.at, r.repeat, now, r.every, day), r.repeat, r.every, day, minute);
    if (at === null || Number.isNaN(at)) continue;
    while (at <= now) at = nextOccurrence(at, r.repeat, r.every, day, minute);
    next.push({ ...r, at, ...(day !== undefined && { monthDay: day }), ...(minute !== undefined && { minute }) });
  }
  return { toSend, next };
}
