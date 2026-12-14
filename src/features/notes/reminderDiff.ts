import type { Note } from '@/core/note';

/**
 * True when something a reminder depends on (its time, the note's title or
 * lock, the agenda's activities and their alerts, being trashed, existing at all) changed between two note maps.
 *
 * Reminder watchers used to rebuild a signature of every note on every store
 * update, i.e. on every keystroke. Comparing references is O(notes) too, but
 * it allocates nothing and stops at the first difference.
 */
export function reminderRelevantChange(
  prevState: { notes: Record<string, Note> },
  state: { notes: Record<string, Note>; changed: { notes: Record<string, Note>; ids: readonly string[] } | null },
): boolean {
  const prev = prevState.notes;
  const next = state.notes;
  if (prev === next) return false;
  // A local edit says exactly which notes it touched: look only at those.
  if (state.changed?.notes === next) {
    return state.changed.ids.some((id) => touched(prev[id], next[id]));
  }
  let count = 0;
  for (const id in next) {
    count++;
    const a = prev[id];
    const b = next[id]!;
    if (touched(a, b)) return true;
  }
  let before = 0;
  for (const _ in prev) before++;
  return before !== count;
}

function touched(a: Note | undefined, b: Note | undefined): boolean {
  if (a === b) return false;
  if (!a || !b) return true;
  return a.reminder !== b.reminder || a.trashedAt !== b.trashedAt || a.title !== b.title || a.locked !== b.locked || a.agenda !== b.agenda;
}
