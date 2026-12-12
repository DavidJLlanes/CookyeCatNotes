/**
 * Pure scheduling rules. Mirrors src/core/reminder.ts in the web app:
 * keep both in sync (the test suite checks the same edge cases).
 */

export const REPEATS = ['none', 'daily', 'weekly', 'monthly', 'yearly'];

export function nextOccurrence(at, repeat) {
  if (repeat === 'none') return null;
  const d = new Date(at);
  switch (repeat) {
    case 'daily':
      d.setDate(d.getDate() + 1);
      break;
    case 'weekly':
      d.setDate(d.getDate() + 7);
      break;
    case 'monthly': {
      const day = d.getDate();
      d.setDate(1);
      d.setMonth(d.getMonth() + 1);
      const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      d.setDate(Math.min(day, lastDay));
      break;
    }
    case 'yearly': {
      const month = d.getMonth();
      d.setFullYear(d.getFullYear() + 1);
      if (d.getMonth() !== month) d.setDate(0);
      break;
    }
    default:
      return null;
  }
  return d.getTime();
}

const bad = (message) => Object.assign(new Error(message), { status: 400 });

/**
 * Validates and normalises a reminder list sent by a client. Title and text
 * are dropped (1.21): the server keeps only which note is due and when, and
 * the device's service worker fills in the words from its own copy.
 */
export function sanitizeReminders(input) {
  if (!Array.isArray(input)) throw bad('reminders must be an array');
  return input.slice(0, 2000).map((r) => {
    if (typeof r?.id !== 'string' || !r.id || r.id.length > 64) throw bad('invalid id');
    const at = Number(r.at);
    if (!Number.isFinite(at)) throw bad('invalid at');
    return {
      id: r.id,
      at,
      repeat: REPEATS.includes(r.repeat) ? r.repeat : 'none',
      title: '',
      body: '',
    };
  });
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
    let at = nextOccurrence(r.at, r.repeat);
    if (at === null) continue;
    while (at <= now) at = nextOccurrence(at, r.repeat);
    next.push({ ...r, at });
  }
  return { toSend, next };
}
