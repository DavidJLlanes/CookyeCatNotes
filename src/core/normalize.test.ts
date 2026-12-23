import { describe, expect, it } from 'vitest';
import { createNote } from './note';
import { normalizeNote } from './normalize';

const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hola' }] }] };

describe('normalizeNote', () => {
  it('hands back the very same object for a sound note', () => {
    const note = createNote('a', 1, { title: 'Hola', media: [], handwriting: [] });
    expect(normalizeNote(note)).toBe(note);
  });

  it('is not a note without an id', () => {
    expect(normalizeNote({ doc })).toBeNull();
    expect(normalizeNote(null)).toBeNull();
    expect(normalizeNote('x')).toBeNull();
  });

  it('puts every field the screens rely on back into shape', () => {
    const fixed = normalizeNote({
      id: 'b',
      doc: { type: 'doc', content: 'x' },
      title: 42,
      labels: 'casa',
      media: {},
      handwriting: null,
      reminder: { at: 'mañana', repeat: 'none', firedAt: null },
      trashedAt: 'ayer',
      color: 'neón',
      pinned: 'true',
      updatedAt: 10,
      agenda: { activities: 'x', skipped: [1, 'r'], routine: 3 },
    })!;
    expect(fixed.doc.content).toEqual([]);
    expect(fixed.title).toBe('42');
    expect(fixed.text).toBe('');
    expect(fixed.labels).toEqual([]);
    expect(fixed.media).toBeUndefined();
    expect(fixed.handwriting).toBeUndefined();
    expect(fixed.reminder).toBeNull();
    expect(fixed.trashedAt).toBeNull();
    expect(fixed.color).toBe('default');
    expect(fixed.pinned).toBe(true);
    expect(fixed.agenda).toEqual({ activities: [], skipped: ['r'] });
  });

  it('keeps the good parts of a list and drops the broken ones', () => {
    const fixed = normalizeNote({
      ...createNote('c', 1),
      labels: ['l1', 7, 'l2'],
      media: [{ id: 'p', kind: 'photo', parts: 1 }, { kind: 'photo' }],
      doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 5 }, null] }] },
    })!;
    expect(fixed.labels).toEqual(['l1', 'l2']);
    expect(fixed.media).toHaveLength(1);
    expect(fixed.doc.content![0]!.content).toEqual([{ type: 'text', text: '5' }]);
  });
});
