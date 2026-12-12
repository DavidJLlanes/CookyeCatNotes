import type { Note } from '@/core/note';
import { newId } from '@/core/id';
import { useNotes } from '@/features/notes/notesStore';

export interface WallItem {
  id: string;
  note: Note;
  members?: Note[];
}

/**
 * Wall items are cached per note object. A note that did not change keeps the
 * very same item between renders, so the board can skip its card by reference.
 */
const singles = new WeakMap<Note, WallItem>();
const stacks = new WeakMap<Note, WallItem>();

function single(note: Note): WallItem {
  let item = singles.get(note);
  if (!item) singles.set(note, (item = { id: note.id, note }));
  return item;
}

function stacked(cover: Note, group: Note[], id: string): WallItem {
  const cached = stacks.get(cover);
  if (
    cached &&
    cached.id === id &&
    cached.members?.length === group.length &&
    cached.members.every((n, i) => n === group[i])
  )
    return cached;
  const item: WallItem = { id, note: cover, members: group };
  stacks.set(cover, item);
  return item;
}

export function stackItems(notes: Note[], expanded: ReadonlySet<string>, grouped: boolean): WallItem[] {
  const members = new Map<string, Note[]>();
  if (grouped)
    for (const note of notes) {
      if (!note.stack) continue;
      const group = members.get(note.stack.id) ?? [];
      group.push(note);
      members.set(note.stack.id, group);
    }
  const items: WallItem[] = [],
    shown = new Set<string>();
  for (const note of notes) {
    const stack = note.stack,
      group = stack && members.get(stack.id);
    if (!stack || !group || group.length < 2) {
      items.push(single(note));
      continue;
    }
    if (shown.has(stack.id)) continue;
    shown.add(stack.id);
    const cover = group.find((n) => n.id === stack.coverId) ?? group[0]!;
    items.push(stacked(cover, group, 'stack:' + stack.id));
    if (expanded.has(stack.id)) items.push(...group.map(single));
  }
  return items;
}

export function saveStack(ids: string[], name: string, coverId: string, stackId = newId()): void {
  if (ids.length < 2) return;
  const stack = { id: stackId, name: name.trim() || 'Pila de notas', coverId };
  useNotes.getState().updateMany(ids, () => ({ stack }));
}

export function unstack(ids: string[]): void {
  useNotes.getState().updateMany(ids, () => ({ stack: null }));
}
