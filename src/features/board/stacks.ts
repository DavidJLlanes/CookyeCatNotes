import type { Note } from '@/core/note';
import { newId } from '@/core/id';
import { useNotes } from '@/features/notes/notesStore';

export interface WallItem {
  id: string;
  note: Note;
  members?: Note[];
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
      items.push({ id: note.id, note });
      continue;
    }
    if (shown.has(stack.id)) continue;
    shown.add(stack.id);
    const cover = group.find((n) => n.id === stack.coverId) ?? group[0]!;
    items.push({ id: 'stack:' + stack.id, note: cover, members: group });
    if (expanded.has(stack.id)) items.push(...group.map((n) => ({ id: n.id, note: n })));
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
