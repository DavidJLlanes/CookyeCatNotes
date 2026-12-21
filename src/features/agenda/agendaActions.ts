import {
  addDays,
  dayNoteId,
  nextState,
  type Activity,
  type ActivityState,
  type AgendaMeta,
  type CalendarEvent,
  type DayItem,
  type DayKey,
  type Routine,
} from '@/core/agenda';
import { newId } from '@/core/id';
import { docToText, mergeDocs, type Note } from '@/core/note';
import { useNotes } from '@/features/notes/notesStore';
import { useUi } from '@/features/shell/uiStore';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { longDate, shortDate } from './format';

/**
 * Agenda commands. A day is a normal note (id `agenda-<day>`) created the
 * first time something is written on it, so an untouched agenda stores
 * nothing and two devices adding to the same day meet in one note.
 */

const notes = () => useNotes.getState();

export function pageOf(day: DayKey): Note | undefined {
  const n = notes().notes[dayNoteId(day)];
  return n && n.trashedAt === null ? n : undefined;
}

/** The note of a day, created (or taken out of the trash) when it is needed. */
export function ensureDay(day: DayKey): Note {
  const id = dayNoteId(day);
  const store = notes();
  const found = store.notes[id];
  if (!found) {
    return store.create({ id, title: longDate(day), agenda: { day, activities: [] } });
  }
  if (found.trashedAt !== null) store.update(id, { trashedAt: null });
  return notes().notes[id] ?? found;
}

function edit(day: DayKey, change: (meta: AgendaMeta) => AgendaMeta): void {
  const note = ensureDay(day);
  notes().update(note.id, { agenda: change({ ...note.agenda, day }) });
}

const withActivities = (meta: AgendaMeta, list: Activity[]): AgendaMeta => ({ ...meta, activities: list });

export function addActivity(day: DayKey, text: string, time?: string, extra: Partial<Activity> = {}): Activity {
  const activity: Activity = { id: newId(), text: text.trim(), state: 'todo', ...(time && { time }), ...extra };
  edit(day, (m) => withActivities(m, [...(m.activities ?? []), activity]));
  return activity;
}

/** Saves a routine occurrence on its day so it can change on its own from then on. */
function materialize(day: DayKey, item: DayItem): Activity {
  const { virtual: _virtual, ...activity } = item;
  const saved: Activity = { ...activity, id: newId() };
  edit(day, (m) => withActivities(m, [...(m.activities ?? []), saved]));
  return saved;
}

function patchActivity(day: DayKey, item: DayItem, change: Partial<Activity>): void {
  if (item.virtual) {
    const saved = materialize(day, item);
    patchActivity(day, saved, change);
    return;
  }
  edit(day, (m) =>
    withActivities(
      m,
      (m.activities ?? []).map((a) => (a.id === item.id ? { ...a, ...change } : a)),
    ),
  );
}

export function setState(day: DayKey, item: DayItem, state: ActivityState): void {
  feedback(state === 'done' ? 'stamp' : 'tap');
  patchActivity(day, item, { state });
}

export const cycleState = (day: DayKey, item: DayItem): void => setState(day, item, nextState(item.state));

export function editActivity(day: DayKey, item: DayItem, text: string, time?: string): void {
  const clean = text.trim();
  if (!clean) return;
  patchActivity(day, item, { text: clean, time: time || undefined });
}

/** Sets or clears (undefined) the notification of an activity. */
export function setAlert(day: DayKey, item: DayItem, alert: number | undefined): void {
  feedback('pick');
  patchActivity(day, item, { alert });
}

/** Marks an activity done from its notification, even one that only exists through a routine. */
export function markDoneById(day: DayKey, activityId: string): void {
  const page = pageOf(day);
  const saved = page?.agenda?.activities?.find((a) => a.id === activityId);
  if (saved) return patchActivity(day, saved, { state: 'done' });
  const routineId = activityId.startsWith('routine:') ? activityId.slice('routine:'.length) : null;
  const routine = routineId ? notes().notes[routineId]?.agenda?.routine : undefined;
  if (!routine || !routineId) return;
  // Already written on the day under its own id (edited here or on another device): tick that one.
  const copy = page?.agenda?.activities?.find((a) => a.routineId === routineId);
  if (copy) return copy.state === 'done' ? undefined : patchActivity(day, copy, { state: 'done' });
  patchActivity(day, { id: activityId, text: routine.text, time: routine.time, state: 'todo', routineId, virtual: true, ...(routine.alert !== undefined && { alert: routine.alert }) }, { state: 'done' });
}

export function removeActivity(day: DayKey, item: DayItem): void {
  feedback('whoosh');
  if (item.virtual) {
    edit(day, (m) => ({ ...m, skipped: [...(m.skipped ?? []), item.routineId!] }));
    return;
  }
  const { virtual: _virtual, ...removed } = item;
  edit(day, (m) => withActivities(m, (m.activities ?? []).filter((a) => a.id !== item.id)));
  useUi.getState().toast(t.agenda.removed, {
    label: t.toast.undo,
    run: () => edit(day, (m) => withActivities(m, [...(m.activities ?? []).filter((a) => a.id !== item.id), removed])),
  });
}

/** Moves an activity to another day; the source day keeps nothing of it. */
export function moveActivity(from: DayKey, item: DayItem, to: DayKey): void {
  if (from === to) return;
  feedback('whoosh');
  const moved: Activity = { ...item, id: item.virtual ? newId() : item.id, state: item.state };
  delete (moved as Partial<DayItem>).virtual;
  edit(from, (m) =>
    item.virtual
      ? { ...m, skipped: [...(m.skipped ?? []), item.routineId!] }
      : withActivities(m, (m.activities ?? []).filter((a) => a.id !== item.id)),
  );
  edit(to, (m) => withActivities(m, [...(m.activities ?? []).filter((a) => a.id !== moved.id), moved]));
  useUi.getState().toast(t.agenda.moved.replace('{day}', shortDate(to)), {
    label: t.toast.undo,
    run: () => {
      edit(to, (m) => withActivities(m, (m.activities ?? []).filter((a) => a.id !== moved.id)));
      edit(from, (m) =>
        item.virtual
          ? { ...m, skipped: (m.skipped ?? []).filter((r) => r !== item.routineId) }
          : withActivities(m, [...(m.activities ?? []), moved]),
      );
    },
  });
}

/** Everything not done yet goes to the next day. */
export function carryOver(day: DayKey, items: readonly DayItem[]): number {
  const open = items.filter((i) => i.state !== 'done');
  if (!open.length) {
    useUi.getState().toast(t.agenda.nothingToCarry);
    return 0;
  }
  const to = addDays(day, 1);
  for (const item of open) {
    const moved: Activity = { ...item, id: item.virtual ? newId() : item.id };
    delete (moved as Partial<DayItem>).virtual;
    edit(day, (m) =>
      item.virtual
        ? { ...m, skipped: [...(m.skipped ?? []), item.routineId!] }
        : withActivities(m, (m.activities ?? []).filter((a) => a.id !== item.id)),
    );
    edit(to, (m) => withActivities(m, [...(m.activities ?? []), moved]));
  }
  feedback('whoosh');
  useUi.getState().toast(t.agenda.carried.replace('{n}', String(open.length)));
  return open.length;
}

export function addRoutine(routine: Routine): void {
  const note = notes().create({ title: routine.text, agenda: { routine } });
  // New notes stay in memory until their first edit; a routine is complete as created.
  notes().update(note.id, { agenda: { routine } });
}

/**
 * Saves a date range of the agenda (a new one when `id` is missing). Returns
 * its id, or null when the event was deleted meanwhile (another device). The
 * store is read again after `create`: a snapshot taken before it doesn't hold
 * the new note, and a new note only reaches storage on its first `update`.
 */
export function saveEvent(event: CalendarEvent, id?: string): string | null {
  const target = id ?? notes().create({ agenda: { event } }).id;
  const current = notes().notes[target];
  if (!current?.agenda?.event || current.trashedAt !== null) return null;
  notes().update(target, { agenda: { event } });
  return target;
}

export function removeRoutine(id: string): void {
  feedback('whoosh');
  const undo = notes().deleteForever([id]);
  useUi.getState().toast(t.agenda.routineRemoved, { label: t.toast.undo, run: undo });
}

/** Turns an activity into a full note, linked both ways, and opens it. */
export function activityToNote(day: DayKey, item: DayItem, origin: Element | null): void {
  const note = notes().create({ title: item.text });
  // New notes stay in memory until their first edit: save it now, or the activity could point to a note that never existed.
  notes().update(note.id, { title: item.text });
  patchActivity(day, item, { noteId: note.id });
  feedback('pop');
  const r = origin?.getBoundingClientRect();
  useUi.getState().openEditor(note.id, r ? { x: r.x, y: r.y, width: r.width, height: r.height, radius: 12 } : null, true);
}

/** Notes → agenda: the note becomes an activity of a day. */
export function noteToActivity(noteId: string, day: DayKey, time?: string): void {
  const n = notes().notes[noteId];
  if (!n) return;
  const text = n.title.trim() || n.text.trim().split('\n')[0] || t.agenda.pageNote;
  addActivity(day, text, time, { noteId });
  useUi.getState().toast(t.agenda.sent);
}

/** Notes → agenda: the note's text is written into the day's sheet. */
export function noteIntoPage(noteId: string, day: DayKey): void {
  const n = notes().notes[noteId];
  if (!n) return;
  const page = ensureDay(day);
  notes().setDoc(page.id, mergeDocs(page.doc, n.title, n.doc), undefined);
  notes().update(page.id, { text: docToText(notes().notes[page.id]!.doc) });
  useUi.getState().toast(t.agenda.sent);
}
