import { describe, expect, it } from 'vitest';
import { createNote, type Note, type RichDoc } from './note';
import { deepEqual, mergeNote } from './noteMerge';

const doc = (text: string): RichDoc => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});
const note = (over: Partial<Note> = {}): Note =>
  createNote('n1', 1000, { title: 'Compra', doc: doc('leche'), text: 'leche', ...over });
const opts = { conflictId: 'copy', now: 5000 };

describe('mergeNote (sin pérdida de datos entre dispositivos)', () => {
  it('título cambiado en un lado y texto en el otro: se conservan los dos', () => {
    const base = note();
    const local = note({ doc: doc('leche y pan'), text: 'leche y pan', updatedAt: 2000 });
    const remote = note({ title: 'Compra semanal', updatedAt: 3000 });
    const { merged, conflict } = mergeNote(base, local, remote, opts);
    expect(merged.title).toBe('Compra semanal');
    expect(merged.text).toBe('leche y pan');
    expect(conflict).toBeNull();
    expect(merged.updatedAt).toBeGreaterThan(3000);
  });

  it('el mismo texto editado en los dos lados: ninguna versión se pierde', () => {
    const base = note();
    const local = note({ doc: doc('leche + A'), text: 'leche + A', updatedAt: 2000 });
    const remote = note({ doc: doc('leche + B'), text: 'leche + B', updatedAt: 3000 });
    const { merged, conflict } = mergeNote(base, local, remote, opts);
    expect(merged.text).toBe('leche + A');
    expect(conflict?.text).toBe('leche + B');
    expect(conflict?.id).toBe('copy');
    expect(conflict?.title).toContain('Compra');
  });

  it('sin base conocida y textos distintos: crea copia en vez de sobrescribir', () => {
    const local = note({ doc: doc('uno'), text: 'uno' });
    const remote = note({ doc: doc('dos'), text: 'dos', updatedAt: 9000 });
    const { merged, conflict } = mergeNote(null, local, remote, opts);
    expect([merged.text, conflict?.text].sort()).toEqual(['dos', 'uno']);
  });

  it('etiquetas y adjuntos se combinan como conjuntos (añadidos y quitados en cada lado)', () => {
    const base = note({ labels: ['a', 'b'] });
    const local = note({ labels: ['a', 'b', 'c'] });
    const remote = note({ labels: ['a'] });
    expect(mergeNote(base, local, remote, opts).merged.labels.sort()).toEqual(['a', 'c']);
  });

  it('metadatos: gana el lado que lo cambió; si cambian los dos, el más reciente', () => {
    const base = note();
    const local = note({ color: 'mint', archived: true, updatedAt: 4000 });
    const remote = note({ color: 'rose', pinned: true, updatedAt: 3000 });
    const { merged } = mergeNote(base, local, remote, opts);
    expect(merged.archived).toBe(true);
    expect(merged.pinned).toBe(true);
    expect(merged.color).toBe('mint');
  });

  it('deepEqual ignora el orden de claves y trata undefined como ausente', () => {
    expect(deepEqual({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true);
    expect(deepEqual({ a: 1, stack: undefined }, { a: 1 })).toBe(true);
    expect(deepEqual({ a: 1 }, { a: 2 })).toBe(false);
  });
});

describe('agenda day pages', () => {
  it('keeps activities added on two devices and honours a removal', () => {
    const a1 = { id: 'a', text: 'uno', state: 'todo' as const };
    const a2 = { id: 'b', text: 'dos', state: 'todo' as const };
    const a3 = { id: 'c', text: 'tres', state: 'todo' as const };
    const make = (list: (typeof a1)[], updatedAt: number) =>
      createNote('agenda-2026-12-18', 1, { agenda: { day: '2026-12-18', activities: list }, updatedAt });
    const base = make([a1, a2], 1);
    const local = make([a1, a2, a3], 5);
    const remote = make([a2], 6);
    const { merged } = mergeNote(base, local, remote, { conflictId: 'x', now: 10 });
    expect(merged.agenda?.activities?.map((x) => x.id).sort()).toEqual(['b', 'c']);
  });
});
