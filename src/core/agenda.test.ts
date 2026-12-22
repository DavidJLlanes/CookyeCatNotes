import { describe, expect, it } from 'vitest';
import {
  addDays,
  agendaAlerts,
  alertAt,
  dayNoteId,
  type Activity,
  addMonths,
  dayItems,
  hasContent,
  isDayKey,
  monthGrid,
  nextState,
  occursOn,
  sortActivities,
  weekdayOf,
  type Routine,
} from './agenda';

describe('days', () => {
  it('validates keys', () => {
    expect(isDayKey('2026-12-18')).toBe(true);
    expect(isDayKey('2026-02-30')).toBe(false);
    expect(isDayKey('18/12/2026')).toBe(false);
  });
  it('adds days across months, years and daylight-saving changes', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
    expect(addDays('2026-10-24', 2)).toBe('2026-10-26');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('adds months clamping to the last day', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
    expect(addMonths('2026-01-15', -1)).toBe('2025-12-15');
  });
  it('starts weeks on Monday', () => {
    expect(weekdayOf('2026-12-18')).toBe(4); // Friday
    expect(weekdayOf('2026-12-21')).toBe(0);
  });
  it('lays a month out in whole weeks', () => {
    const grid = monthGrid('2026-12-10');
    expect(grid.every((w) => w.length === 7)).toBe(true);
    expect(grid[0]![1]).toBe('2026-12-01'); // Tuesday
    expect(grid.flat().filter(Boolean)).toHaveLength(31);
  });
});

describe('routines', () => {
  const r = (repeat: Routine['repeat'], from: string, until?: string): Routine => ({ text: 'x', repeat, from, ...(until && { until }) });
  it('never happens before it starts or after it ends', () => {
    expect(occursOn(r('daily', '2026-12-10'), '2026-12-09')).toBe(false);
    expect(occursOn(r('daily', '2026-12-10', '2026-12-12'), '2026-12-13')).toBe(false);
    expect(occursOn(r('daily', '2026-12-10'), '2026-12-10')).toBe(true);
  });
  it('weekdays skip the weekend', () => {
    expect(occursOn(r('weekdays', '2026-12-01'), '2026-12-18')).toBe(true);
    expect(occursOn(r('weekdays', '2026-12-01'), '2026-12-19')).toBe(false);
  });
  it('weekly keeps the weekday of its first day', () => {
    expect(occursOn(r('weekly', '2026-12-04'), '2026-12-18')).toBe(true);
    expect(occursOn(r('weekly', '2026-12-04'), '2026-12-17')).toBe(false);
  });
  it('monthly on the 31st falls on the last day of short months', () => {
    expect(occursOn(r('monthly', '2026-01-31'), '2026-02-28')).toBe(true);
    expect(occursOn(r('monthly', '2026-01-31'), '2026-02-27')).toBe(false);
    expect(occursOn(r('monthly', '2026-01-31'), '2026-03-31')).toBe(true);
  });
});

describe('day items', () => {
  const routines = [{ id: 'r1', routine: { text: 'Correr', repeat: 'daily' as const, from: '2026-12-01', time: '07:00' } }];
  it('shows due routines that the day has not absorbed', () => {
    const items = dayItems([], routines, '2026-12-18');
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ text: 'Correr', virtual: true, routineId: 'r1' });
  });
  it('does not repeat a routine already saved or skipped on that day', () => {
    const saved = [{ id: 'a', text: 'Correr', state: 'done' as const, routineId: 'r1' }];
    expect(dayItems(saved, routines, '2026-12-18')).toHaveLength(1);
    expect(dayItems(saved, routines, '2026-12-18')[0]!.virtual).toBeUndefined();
    expect(dayItems([], routines, '2026-12-18', ['r1'])).toHaveLength(0);
  });
  it('orders timed activities by the clock, then the rest as added', () => {
    const list = sortActivities([{ id: 1 }, { id: 2, time: '18:00' }, { id: 3, time: '09:30' }, { id: 4 }] as { id: number; time?: string }[]);
    expect(list.map((a) => a.id)).toEqual([3, 2, 1, 4]);
  });
  it('cycles states', () => {
    expect(nextState('todo')).toBe('doing');
    expect(nextState('doing')).toBe('done');
    expect(nextState('done')).toBe('todo');
  });
  it('gives a dot only to pages with something in them', () => {
    expect(hasContent({ text: '', trashedAt: null, agenda: { activities: [] } })).toBe(false);
    expect(hasContent({ text: ' hola ', trashedAt: null })).toBe(true);
    expect(hasContent({ text: '', trashedAt: null, agenda: { activities: [{ id: '1', text: 'a', state: 'todo' }] } })).toBe(true);
    expect(hasContent({ text: 'x', trashedAt: 5 })).toBe(false);
    expect(hasContent({ text: '', trashedAt: null, handwriting: [{}] })).toBe(true);
  });
});

describe('agendaAlerts', () => {
  const at = (day: string, time: string): number => alertAt(day, time, 0);
  const page = (day: string, activities: Activity[], skipped?: string[]) => ({
    id: dayNoteId(day),
    trashedAt: null,
    agenda: { day, activities, ...(skipped && { skipped }) },
  });

  it('warns the chosen minutes before a timed activity, never for untimed or done ones', () => {
    const notes = [
      page('2026-12-14', [
        { id: 'a', text: 'Dentista', time: '10:30', state: 'todo', alert: 15 },
        { id: 'b', text: 'Sin hora', state: 'todo', alert: 0 },
        { id: 'c', text: 'Hecha', time: '11:00', state: 'done', alert: 0 },
        { id: 'd', text: 'Sin aviso', time: '12:00', state: 'todo' },
      ]),
    ];
    const list = agendaAlerts(notes, at('2026-12-14', '00:00'), at('2026-12-15', '00:00'));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: 'ag:2026-12-14:a', text: 'Dentista', time: '10:30', alert: 15 });
    expect(list[0]!.at).toBe(at('2026-12-14', '10:15'));
  });

  it('includes routines on the days they happen, unless skipped or already saved', () => {
    const routine = { id: 'r1', trashedAt: null, agenda: { routine: { text: 'Pastilla', repeat: 'daily' as const, from: '2026-12-14', time: '09:00', alert: 0 } } };
    const notes = [routine, page('2026-12-15', [], ['r1'])];
    const list = agendaAlerts(notes, at('2026-12-14', '00:00'), at('2026-12-17', '00:00'));
    expect(list.map((a) => a.id)).toEqual(['ag:2026-12-14:routine:r1', 'ag:2026-12-16:routine:r1']);
  });

  it('an alert a day ahead falls on the previous day', () => {
    const notes = [page('2026-12-15', [{ id: 'a', text: 'Viaje', time: '08:00', state: 'todo', alert: 1440 }])];
    const list = agendaAlerts(notes, at('2026-12-14', '00:00'), at('2026-12-15', '00:00'));
    expect(list[0]?.at).toBe(at('2026-12-14', '08:00'));
  });
});
