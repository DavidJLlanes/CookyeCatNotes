import { useEffect, useState } from 'react';
import { hasContent, isDayPage, type AgendaMeta, type CalendarEvent, type DayKey, type Routine } from '@/core/agenda';
import type { Note } from '@/core/note';
import { useNotes } from '@/features/notes/notesStore';

export interface AgendaIndex {
  events: ReadonlyMap<string, CalendarEvent>;
  /** What is planned on each day that has a page (its agenda data, not the whole note). */
  pages: ReadonlyMap<DayKey, AgendaMeta>;
  routines: readonly { id: string; routine: Routine }[];
  /** Days with something on their page. */
  filled: ReadonlySet<DayKey>;
}

const EMPTY_META: AgendaMeta = {};
export const metaOf = (meta: AgendaMeta | undefined): AgendaMeta => meta ?? EMPTY_META;

const byStart = (x: { id: string; routine: Routine }, y: { id: string; routine: Routine }): number =>
  x.routine.from.localeCompare(y.routine.from) || x.id.localeCompare(y.id);

/** One pass over the whole library (start-up, or after a change that touched many notes). */
export function indexAgenda(all: Record<string, Note>): AgendaIndex {
  const events = new Map<string, CalendarEvent>();
  const pages = new Map<DayKey, AgendaMeta>();
  const routines: { id: string; routine: Routine }[] = [];
  const filled = new Set<DayKey>();
  for (const id in all) {
    const n = all[id]!;
    const a = n.agenda;
    if (!a || n.trashedAt !== null) continue;
    if (a.event) events.set(id, a.event);
    if (a.routine) routines.push({ id: n.id, routine: a.routine });
    else if (a.day && isDayPage(n)) {
      pages.set(a.day, a);
      if (hasContent(n)) filled.add(a.day);
    }
  }
  routines.sort(byStart);
  return { pages, routines, filled, events };
}

/**
 * Applies a change to a few notes. Whatever did not change keeps its identity,
 * and when nothing the agenda shows changed (typing on a sheet changes only
 * its text) the same index comes back, so nothing re-renders. Cost is
 * proportional to the notes changed, not to the size of the library.
 */
export function updateIndex(prev: AgendaIndex, all: Record<string, Note>, ids: readonly string[]): AgendaIndex {
  let pages = prev.pages as Map<DayKey, AgendaMeta>;
  let filled = prev.filled as Set<DayKey>;
  let routines = prev.routines;
  let events = prev.events as Map<string, CalendarEvent>;
  const pagesOwn = (): Map<DayKey, AgendaMeta> => (pages === prev.pages ? (pages = new Map(pages)) : pages);
  const filledOwn = (): Set<DayKey> => (filled === prev.filled ? (filled = new Set(filled)) : filled);

  for (const id of ids) {
    const n = all[id];
    const live = n && n.trashedAt === null ? n.agenda : undefined;
    if (events.get(id) !== live?.event) {
      if (events === prev.events) events = new Map(events);
      if (live?.event) events.set(id, live.event);
      else events.delete(id);
    }
    // Routine definitions.
    const had = routines.findIndex((r) => r.id === id);
    if (live?.routine) {
      if (had < 0 || routines[had]!.routine !== live.routine) {
        routines = [...routines.filter((r) => r.id !== id), { id, routine: live.routine }].sort(byStart);
      }
    } else if (had >= 0) routines = routines.filter((r) => r.id !== id);
    // Day pages: their id is `agenda-<day>`.
    const day = id.startsWith('agenda-') ? id.slice(7) : undefined;
    if (!day) continue;
    if (live?.day) {
      if (pages.get(day) !== live) pagesOwn().set(day, live);
    } else if (pages.has(day)) pagesOwn().delete(day);
    const full = Boolean(live?.day && n && hasContent(n));
    if (full !== filled.has(day)) {
      if (full) filledOwn().add(day);
      else filledOwn().delete(day);
    }
  }
  if (events === prev.events && pages === prev.pages && filled === prev.filled && routines === prev.routines) return prev;
  return { pages, filled, routines, events };
}

/** The agenda's view of the library, kept up to date from the store's own change list. */
export function useAgenda(): AgendaIndex {
  const [index, setIndex] = useState(() => indexAgenda(useNotes.getState().notes));
  useEffect(() => {
    let current = indexAgenda(useNotes.getState().notes);
    setIndex(current);
    return useNotes.subscribe((s, before) => {
      if (s.notes === before.notes) return;
      // `changed` names the notes of this very update; anything else (a sync batch) is re-read in full.
      const next =
        s.changed && s.changed.notes === s.notes ? updateIndex(current, s.notes, s.changed.ids) : indexAgenda(s.notes);
      if (next === current) return;
      current = next;
      setIndex(next);
    });
  }, []);
  return index;
}
