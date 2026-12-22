/**
 * Agenda domain: calendar days, the activities planned in them and routines
 * that repeat. Pure functions, no React and no browser: a day is a plain
 * `YYYY-MM-DD` string in the person's own time zone, never a timestamp, so it
 * means the same on every device and never shifts with daylight saving.
 */

export type DayKey = string;
export type ActivityState = 'todo' | 'doing' | 'done';
export type RoutineRepeat = 'daily' | 'weekdays' | 'weekly' | 'monthly';

/** One thing planned for a day. */
export interface Activity {
  id: string;
  text: string;
  /** `HH:MM`, 24 h. Without it the activity floats at the top of the day. */
  time?: string;
  state: ActivityState;
  /** A note this activity points to (opens it, or was made from it). */
  noteId?: string;
  /** The routine this activity came from, once it was touched on its day. */
  routineId?: string;
  /** Notify this many minutes before `time` (0 = at the time). Needs a time. */
  alert?: number;
}

export interface Routine {
  text: string;
  repeat: RoutineRepeat;
  /** First day it happens; weekly routines keep this day's weekday, monthly ones its day number. */
  from: DayKey;
  until?: DayKey;
  time?: string;
  /** Like Activity.alert, for every day the routine happens. */
  alert?: number;
}

/**
 * What makes a note part of the agenda. A note with `day` is that day's page
 * (its id is `agenda-<day>`, so two devices creating the same day meet in one
 * note instead of two). A note with `routine` is a routine definition.
 */
export interface CalendarEvent {
  name: string;
  start: DayKey;
  end: DayKey;
  color: string;
}

export interface AgendaMeta {
  event?: CalendarEvent;
  day?: DayKey;
  activities?: Activity[];
  routine?: Routine;
  /** Routines the person removed from this one day. */
  skipped?: string[];
}

export const dayNoteId = (day: DayKey): string => `agenda-${day}`;

/**
 * The page of a day. A "(otra versión)" copy made before 1.35.3 also carries
 * the day: it is just a note, and must not stand in for the real page.
 */
export function isDayPage(note: { id: string; agenda?: AgendaMeta }): boolean {
  return Boolean(note.agenda?.day) && note.id === dayNoteId(note.agenda!.day!);
}

const pad = (n: number): string => String(n).padStart(2, '0');

export function toKey(date: Date): DayKey {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function isDayKey(value: unknown): value is DayKey {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return toKey(fromKey(value)) === value;
}

/** Local noon of a day: far from any midnight, so daylight-saving shifts cannot change the date. */
export function fromKey(key: DayKey): Date {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d, 12);
}

export const todayKey = (now = new Date()): DayKey => toKey(now);

export function addDays(key: DayKey, days: number): DayKey {
  const d = fromKey(key);
  d.setDate(d.getDate() + days);
  return toKey(d);
}

/** Same day number `months` later, or the month's last day when it has fewer days. */
export function addMonths(key: DayKey, months: number): DayKey {
  const d = fromKey(key);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return toKey(d);
}

/** 0 = Monday … 6 = Sunday. */
export function weekdayOf(key: DayKey): number {
  return (fromKey(key).getDay() + 6) % 7;
}

export function monthStart(key: DayKey): DayKey {
  return key.slice(0, 8) + '01';
}

export function sameMonth(a: DayKey, b: DayKey): boolean {
  return a.slice(0, 7) === b.slice(0, 7);
}

/** Weeks of a month, Monday first. Days outside the month are `null`. */
export function monthGrid(key: DayKey): (DayKey | null)[][] {
  const first = monthStart(key);
  const [y, m] = first.split('-').map(Number) as [number, number];
  const count = new Date(y, m, 0).getDate();
  const cells: (DayKey | null)[] = Array.from({ length: weekdayOf(first) }, () => null);
  for (let d = 1; d <= count; d++) cells.push(`${first.slice(0, 8)}${pad(d)}`);
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

export const STATES: readonly ActivityState[] = ['todo', 'doing', 'done'];

export function nextState(state: ActivityState): ActivityState {
  return STATES[(STATES.indexOf(state) + 1) % STATES.length]!;
}

/** Timed activities in clock order, then the untimed ones in the order they were added. */
export function sortActivities<T extends { time?: string }>(list: readonly T[]): T[] {
  const timed = list.filter((a) => a.time).sort((a, b) => a.time!.localeCompare(b.time!));
  return [...timed, ...list.filter((a) => !a.time)];
}

export function isTime(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** Whether a routine happens on `key`. */
export function occursOn(routine: Routine, key: DayKey): boolean {
  if (key < routine.from || (routine.until && key > routine.until)) return false;
  switch (routine.repeat) {
    case 'daily':
      return true;
    case 'weekdays':
      return weekdayOf(key) < 5;
    case 'weekly':
      return weekdayOf(key) === weekdayOf(routine.from);
    case 'monthly':
      // A routine on the 31st happens on the last day of shorter months.
      return Number(key.slice(8)) === Math.min(Number(routine.from.slice(8)), lastDayOf(key));
  }
}

function lastDayOf(key: DayKey): number {
  const [y, m] = key.split('-').map(Number) as [number, number];
  return new Date(y, m, 0).getDate();
}

/** What the page of a day shows: its saved activities plus the routines due that it has not yet absorbed. */
export interface DayItem extends Activity {
  /** From a routine and not saved on the day yet (touching it saves it). */
  virtual?: boolean;
}

export function dayItems(
  saved: readonly Activity[] | undefined,
  routines: readonly { id: string; routine: Routine }[],
  key: DayKey,
  skipped: readonly string[] = [],
): DayItem[] {
  const list: DayItem[] = [...(saved ?? [])];
  const taken = new Set([...skipped, ...list.flatMap((a) => (a.routineId ? [a.routineId] : []))]);
  for (const { id, routine } of routines) {
    if (taken.has(id) || !occursOn(routine, key)) continue;
    list.push({
      id: `routine:${id}`,
      text: routine.text,
      time: routine.time,
      state: 'todo',
      routineId: id,
      virtual: true,
      ...(routine.time && isAlert(routine.alert) && { alert: routine.alert }),
    });
  }
  return sortActivities(list);
}

/** A day page worth a dot on the calendar: it has activities or something written. */
export function hasContent(note: {
  text: string;
  agenda?: AgendaMeta;
  trashedAt: number | null;
  handwriting?: readonly unknown[];
}): boolean {
  return note.trashedAt === null && Boolean(note.text.trim() || note.agenda?.activities?.length || note.handwriting?.length);
}

/** Minutes before the time an activity can warn: at the time, 5, 15, 30 min, 1 h or a day before. */
export const ALERT_OPTIONS = [0, 5, 15, 30, 60, 1440] as const;

export function isAlert(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 1440;
}

/** Epoch ms when an activity of `day` at `time` warns `alert` minutes earlier. */
export function alertAt(day: DayKey, time: string, alert: number): number {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const [hh, mm] = time.split(':').map(Number) as [number, number];
  return new Date(y, m - 1, d, hh, mm).getTime() - alert * 60_000;
}

/** One notification due for an activity of the agenda. */
export interface AgendaAlert {
  /** `ag:<day>:<activity id>`: stable, short (the push server takes 64 characters) and readable back. */
  id: string;
  at: number;
  day: DayKey;
  activityId: string;
  text: string;
  time: string;
  alert: number;
}

export const ALERT_PREFIX = 'ag:';

interface AgendaNote {
  id: string;
  trashedAt: number | null;
  agenda?: AgendaMeta;
}

/**
 * Every alert of activities not done yet whose time falls in `[from, to)`:
 * the ones saved on day pages and those of routines on the days they happen.
 */
export function agendaAlerts(notes: Iterable<AgendaNote>, from: number, to: number): AgendaAlert[] {
  const pages = new Map<DayKey, AgendaMeta>();
  const routines: { id: string; routine: Routine }[] = [];
  for (const n of notes) {
    if (n.trashedAt !== null || !n.agenda) continue;
    if (isDayPage(n)) pages.set(n.agenda.day!, n.agenda);
    else if (n.agenda.routine) routines.push({ id: n.id, routine: n.agenda.routine });
  }
  const timedRoutines = routines.filter((r) => r.routine.time && isAlert(r.routine.alert));
  // A day earlier than `from` can still warn inside the window (an alert a day ahead), one later cannot.
  const first = addDays(toKey(new Date(from)), -1);
  const last = addDays(toKey(new Date(to)), 1);
  const days = new Set<DayKey>();
  for (const day of pages.keys()) if (day >= first && day <= last) days.add(day);
  if (timedRoutines.length) for (let d = first; d <= last; d = addDays(d, 1)) days.add(d);

  const out: AgendaAlert[] = [];
  for (const day of days) {
    const page = pages.get(day);
    for (const item of dayItems(page?.activities, timedRoutines, day, page?.skipped)) {
      if (item.state === 'done' || !isTime(item.time) || !isAlert(item.alert)) continue;
      const at = alertAt(day, item.time, item.alert);
      if (at < from || at >= to) continue;
      out.push({ id: `${ALERT_PREFIX}${day}:${item.id}`, at, day, activityId: item.id, text: item.text, time: item.time, alert: item.alert });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}
