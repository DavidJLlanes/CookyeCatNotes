import { describe, expect, it } from 'vitest';
import { createNote, type Reminder } from './note';
import { afterFired, dueNotes, nextDueAt, nextOccurrence } from './reminder';

const at = (s: string): number => new Date(s).getTime();

describe('reminders', () => {
  it('rolls monthly reminders to the last valid day', () => {
    expect(nextOccurrence(at('2026-01-31T09:00:00'), 'monthly')).toBe(at('2026-02-28T09:00:00'));
  });

  it('a monthly reminder on the 31st goes back to the 31st after February', () => {
    let r: Reminder = { at: at('2026-01-31T09:00:00'), repeat: 'monthly', firedAt: null };
    r = afterFired(r, at('2026-01-31T09:00:01'));
    expect(r.at).toBe(at('2026-02-28T09:00:00'));
    r = afterFired(r, at('2026-02-28T09:00:01'));
    expect(r.at).toBe(at('2026-03-31T09:00:00'));
    r = afterFired(r, at('2026-03-31T09:00:01'));
    expect(r.at).toBe(at('2026-04-30T09:00:00'));
    expect(nextOccurrence(at('2026-04-30T09:00:00'), 'monthly', 1, 31)).toBe(at('2026-05-31T09:00:00'));
    // A leap-day yearly reminder returns to the 29th on leap years.
    expect(nextOccurrence(at('2031-02-28T09:00:00'), 'yearly', 1, 29)).toBe(at('2032-02-29T09:00:00'));
  });

  it('handles leap-day yearly reminders', () => {
    expect(nextOccurrence(at('2028-02-29T09:00:00'), 'yearly')).toBe(at('2029-02-28T09:00:00'));
  });

  it('marks one-shot reminders as fired and rolls repeating ones forward past now', () => {
    const now = at('2026-12-10T10:00:00');
    expect(afterFired({ at: at('2026-12-10T09:00:00'), repeat: 'none', firedAt: null }, now).firedAt).toBe(now);
    const daily = afterFired({ at: at('2026-12-07T09:00:00'), repeat: 'daily', firedAt: null }, now);
    // It now remembers its time of day (9:00 = 540 minutes), see reminderSeries.test.ts.
    expect(daily).toEqual({ at: at('2026-12-11T09:00:00'), repeat: 'daily', firedAt: null, minute: 540 });
  });

  it('finds due and next reminders, ignoring trashed notes', () => {
    const now = 1000;
    const notes = [
      createNote('a', 0, { reminder: { at: 900, repeat: 'none', firedAt: null } }),
      createNote('b', 0, { reminder: { at: 1500, repeat: 'none', firedAt: null } }),
      createNote('c', 0, { reminder: { at: 1200, repeat: 'none', firedAt: null }, trashedAt: 5 }),
      createNote('d', 0, { reminder: { at: 800, repeat: 'none', firedAt: 850 } }),
    ];
    expect(dueNotes(notes, now).map((n) => n.id)).toEqual(['a']);
    expect(nextDueAt(notes, now)).toBe(1500);
  });

  it('repeats every N days, weeks, months and years', () => {
    const t = at('2026-01-31T09:00:00');
    expect(nextOccurrence(t, 'daily', 3)).toBe(at('2026-02-03T09:00:00'));
    expect(nextOccurrence(t, 'weekly', 2)).toBe(at('2026-02-14T09:00:00'));
    expect(nextOccurrence(t, 'monthly', 3)).toBe(at('2026-04-30T09:00:00'));
    expect(nextOccurrence(at('2028-02-29T09:00:00'), 'yearly', 2)).toBe(at('2030-02-28T09:00:00'));
  });

  it('reads a missing or invalid interval as 1', () => {
    const t = at('2026-03-10T09:00:00');
    for (const every of [undefined, 0, -2, 2.5, 1000, Number.NaN]) {
      expect(nextOccurrence(t, 'daily', every as number)).toBe(at('2026-03-11T09:00:00'));
    }
  });

  it('rolls an every-N reminder forward past now and keeps its interval', () => {
    const now = at('2026-12-10T10:00:00');
    const r = afterFired({ at: at('2026-12-01T09:00:00'), repeat: 'daily', every: 4, firedAt: null }, now);
    expect(r).toEqual({ at: at('2026-12-13T09:00:00'), repeat: 'daily', every: 4, firedAt: null, minute: 540 });
  });
});
