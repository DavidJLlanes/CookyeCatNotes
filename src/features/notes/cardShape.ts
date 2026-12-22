import { displayTitle } from '@/core/content';
import type { Photo } from '@/core/media';
import type { Note } from '@/core/note';
import type { CardShape } from '@/features/board/heights';

const shapes = new WeakMap<Note, CardShape>();

/** What a note card will contain, without rendering it (used to guess its height). */
export function cardShape(note: Note, unlocked: boolean, showTime: boolean): CardShape {
  const key = note;
  const cached = shapes.get(key);
  const hidden = Boolean(note.locked) && !unlocked;
  if (cached && cached.hidden === hidden && cached.meta === (showTime || hasMeta(note))) return cached;
  const blocks = note.doc.content ?? [];
  const photo = note.media?.find((m): m is Photo => m.kind === 'photo');
  const shape: CardShape = {
    titleChars: (note.title || (blocks.length ? displayTitle(note, unlocked) : '')).length,
    bodyChars: Math.min(note.text.length, 1200),
    blocks: Math.min(blocks.length, 16),
    photoAspect: photo ? photo.width / Math.max(1, photo.height) : undefined,
    audios: note.media?.filter((m) => m.kind === 'audio').length ?? 0,
    handwriting: !!note.handwriting?.length,
    meta: showTime || hasMeta(note),
    hidden,
    list: blocks.some((n) => n.type === 'taskList' || n.type === 'bulletList' || n.type === 'orderedList'),
  };
  shapes.set(key, shape);
  return shape;
}

function hasMeta(note: Note): boolean {
  return note.reminder !== null || note.labels.length > 0;
}
