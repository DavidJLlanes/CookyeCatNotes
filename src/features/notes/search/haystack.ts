import type { Note } from '@/core/note';
import { normalize } from './normalize';

interface Haystack {
  /** Title only: what a private note exposes while it is locked. */
  title: string;
  /** Title, body, photo/audio text and hanging tag. */
  full: string;
}

/**
 * Searchable text per note, folded once. Notes are immutable snapshots (every
 * edit creates a new object), so a WeakMap keyed by the note stays correct and
 * frees itself: typing a query never re-folds the whole library again.
 */
const cache = new WeakMap<Note, Haystack>();

function build(note: Note): Haystack {
  const media =
    note.media?.map((m) => (m.kind === 'photo' ? m.caption : m.segments.map((s) => s.text).join(' '))).join(' ') ?? '';
  const plan = note.agenda?.activities?.map((a) => a.text).join(' ') ?? '';
  return { title: normalize(note.title), full: normalize([note.title, note.text, media, plan, note.tag ?? ''].join('\n')) };
}

export function haystackOf(note: Note, unlocked: boolean): string {
  let h = cache.get(note);
  if (!h) cache.set(note, (h = build(note)));
  return note.locked && !unlocked ? h.title : h.full;
}
