import { matchesType, type ContentFilter } from '@/core/content';
import { editedAt, isListedNote, type Note } from '@/core/note';
import { isReminderPending } from '@/core/reminder';
import { haystackOf, queryWords } from './search';

export type Section =
  | { kind: 'notes' }
  | { kind: 'reminders' }
  | { kind: 'agenda' }
  | { kind: 'shopping' }
  | { kind: 'archive' }
  | { kind: 'trash' }
  | { kind: 'label'; labelId: string };

export function sectionKey(section: Section): string {
  return section.kind === 'label' ? `label:${section.labelId}` : section.kind;
}

function inSection(note: Note, section: Section): boolean {
  // Records kept as notes (agenda routines, shopping products) live only in their own sections.
  if (!isListedNote(note)) return false;
  switch (section.kind) {
    case 'notes':
      return note.trashedAt === null && !note.archived;
    case 'reminders':
      return note.trashedAt === null && note.reminder !== null;
    case 'agenda':
    case 'shopping':
      return false;
    case 'archive':
      return note.trashedAt === null && note.archived;
    case 'trash':
      return note.trashedAt !== null;
    case 'label':
      return note.trashedAt === null && note.labels.includes(section.labelId);
  }
}

export { normalize } from './search';

export function matchesQuery(note: Note, query: string, unlocked = false): boolean {
  const words = queryWords(query);
  return !words.length || matchesWords(note, words, unlocked);
}

/** Same as `matchesQuery` for a query already split into folded words (one split per search, not per note). */
export function matchesWords(note: Note, words: readonly string[], unlocked = false): boolean {
  if (!words.length) return true;
  // Private notes are only searchable by title.
  const haystack = haystackOf(note, unlocked);
  return words.every((word) => haystack.includes(word));
}

export interface SectionNotes {
  pinned: Note[];
  others: Note[];
}

export function selectSection(
  all: Record<string, Note>,
  section: Section,
  query: string,
  options: { filter?: ContentFilter; labelId?: string; sort?: 'manual' | 'recent'; unlocked?: boolean } = {},
): SectionNotes {
  const words = queryWords(query);
  const list = Object.values(all).filter(
    (n) =>
      inSection(n, section) &&
      (!options.labelId || n.labels.includes(options.labelId)) &&
      matchesType(n, options.filter ?? 'all', options.unlocked) &&
      matchesWords(n, words, options.unlocked),
  );
  if (section.kind === 'reminders') {
    list.sort((a, b) => {
      const pa = isReminderPending(a.reminder) ? 0 : 1;
      const pb = isReminderPending(b.reminder) ? 0 : 1;
      return pa - pb || (a.reminder?.at ?? 0) - (b.reminder?.at ?? 0);
    });
    return { pinned: [], others: list };
  }
  if (section.kind === 'trash') {
    list.sort((a, b) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0));
    return { pinned: [], others: list };
  }
  list.sort((a, b) => (options.sort === 'recent' ? editedAt(b) - editedAt(a) || b.order - a.order : b.order - a.order));
  return { pinned: list.filter((n) => n.pinned), others: list.filter((n) => !n.pinned) };
}

export type TimelineBucket = 'today' | 'yesterday' | 'thisWeek' | 'earlier';

export function timelineBucket(at: number, now = Date.now()): TimelineBucket {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const day = 86_400_000;
  if (at >= start.getTime()) return 'today';
  if (at >= start.getTime() - day) return 'yesterday';
  if (at >= start.getTime() - 6 * day) return 'thisWeek';
  return 'earlier';
}
