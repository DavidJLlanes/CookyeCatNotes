import type { Note, RichDoc, RichNode } from './note';

export type ContentFilter = 'all' | 'text' | 'list' | 'photo' | 'audio' | 'marked';

export function firstLine(note: Note): string {
  return (
    note.text
      .split('\n')
      .find((line) => line.trim())
      ?.trim() ?? ''
  );
}

export function displayTitle(note: Note, showPrivate = false): string {
  if (note.title.trim()) return note.title.trim();
  if (note.locked && !showPrivate) return 'Nota privada';
  const media = note.media?.[0];
  return (
    firstLine(note) ||
    (media?.kind === 'photo'
      ? media.caption || 'Fotografía'
      : media
        ? 'Nota de voz'
        : note.handwriting?.length
          ? 'Nota manuscrita'
          : 'Nueva nota')
  );
}

export function toggleTask(doc: RichDoc, path: number[]): RichDoc {
  function visit(parent: RichNode, depth: number): RichNode {
    const index = path[depth];
    if (index === undefined) {
      return parent.type === 'taskItem'
        ? { ...parent, attrs: { ...parent.attrs, checked: !parent.attrs?.checked } }
        : parent;
    }
    const child = parent.content?.[index];
    if (!child) return parent;
    const updated = visit(child, depth + 1);
    if (updated === child) return parent;
    const content = [...parent.content!];
    content[index] = updated;
    return { ...parent, content };
  }
  return visit(doc, 0) as RichDoc;
}

export interface Excerpt {
  text: string;
  from: number;
  to: number;
}

// ProseMirror positions count UTF-16 text units and one token at either end of a block.
export function markedPassages(doc: RichDoc): Excerpt[] {
  const result: Excerpt[] = [];
  function walk(node: RichNode, pos: number): number {
    if (node.type === 'text') {
      const text = node.text ?? '';
      if (text && node.marks?.some((m) => m.type === 'highlight' || m.type === 'underline')) {
        const last = result.at(-1);
        if (last && last.to === pos) {
          last.text += text;
          last.to += text.length;
        } else result.push({ text, from: pos, to: pos + text.length });
      }
      return text.length;
    }
    if (node.type === 'hardBreak' || node.type === 'horizontalRule') return 1;
    let size = 0;
    for (const child of node.content ?? []) size += walk(child, pos + size + 1);
    return size + 2;
  }
  let pos = 0;
  for (const node of doc.content ?? []) pos += walk(node, pos);
  return result;
}

export function hasTasks(node: RichNode): boolean {
  return node.type === 'taskList' || !!node.content?.some(hasTasks);
}

export function matchesType(note: Note, filter: ContentFilter, unlocked = false): boolean {
  if (filter === 'all') return true;
  if (note.locked && !unlocked) return false;
  if (filter === 'marked') return markedPassages(note.doc).length > 0;
  if (filter === 'list') return hasTasks(note.doc);
  if (filter === 'text') return Boolean(note.text) && !note.media?.length && !hasTasks(note.doc);
  return !!note.media?.some((m) => m.kind === filter);
}
