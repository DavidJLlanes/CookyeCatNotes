import { describe, expect, it } from 'vitest';
import { createNote } from './note';
import { afterFired, dueNotes, nextDueAt, nextOccurrence } from './reminder';

const at = (s: string): number => new Date(s).getTime();

describe('reminders', () => {
  it('rolls monthly reminders to the last valid day', () => {
    expect(nextOccurrence(at('2026-01-31T09:00:00'), 'monthly')).toBe(at('2026-02-28T09:00:00'));
  });

  it('handles leap-day yearly reminders', () => {
    expect(nextOccurrence(at('2028-02-29T09:00:00'), 'yearly')).toBe(at('2029-02-28T09:00:00'));
  });

  it('marks one-shot reminders as fired and rolls repeating ones forward past now', () => {
    const now = at('2026-12-10T10:00:00');
    expect(afterFired({ at: at('2026-12-10T09:00:00'), repeat: 'none', firedAt: null }, now).firedAt).toBe(now);
    const daily = afterFired({ at: at('2026-12-07T09:00:00'), repeat: 'daily', firedAt: null }, now);
    expect(daily).toEqual({ at: at('2026-12-11T09:00:00'), repeat: 'daily', firedAt: null });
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
});
