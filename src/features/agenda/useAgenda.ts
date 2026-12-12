import { useMemo } from 'react';
import { hasContent, type AgendaMeta, type DayKey, type Routine } from '@/core/agenda';
import type { Note } from '@/core/note';
import { useNotes } from '@/features/notes/notesStore';

export interface AgendaIndex {
  /** Day pages by day. */
  pages: ReadonlyMap<DayKey, Note>;
  routines: { id: string; routine: Routine }[];
  /** Days with something on their page. */
  filled: ReadonlySet<DayKey>;
}

const EMPTY_META: AgendaMeta = {};
export const metaOf = (note: Note | undefined): AgendaMeta => note?.agenda ?? EMPTY_META;

/** One pass over the library, redone only when the notes change. */
export function indexAgenda(all: Record<string, Note>): AgendaIndex {
  const pages = new Map<DayKey, Note>();
  const routines: AgendaIndex['routines'] = [];
  const filled = new Set<DayKey>();
  for (const id in all) {
    const n = all[id]!;
    const a = n.agenda;
    if (!a || n.trashedAt !== null) continue;
    if (a.routine) routines.push({ id: n.id, routine: a.routine });
    else if (a.day) {
      pages.set(a.day, n);
      if (hasContent(n)) filled.add(a.day);
    }
  }
  routines.sort((x, y) => x.routine.from.localeCompare(y.routine.from) || x.id.localeCompare(y.id));
  return { pages, routines, filled };
}

export function useAgenda(): AgendaIndex {
  const all = useNotes((s) => s.notes);
  return useMemo(() => indexAgenda(all), [all]);
}
