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
  const act = (id: string, state: 'todo' | 'done' = 'todo', text = id) => ({ id, text, state });
  const page = (agenda: object, updatedAt: number, extra = {}) =>
    createNote('agenda-2026-12-18', 1, { agenda: { day: '2026-12-18', ...agenda }, updatedAt, ...extra });
  const opts = { conflictId: 'x', now: 10 };

  it('an activity ticked on one device survives an unrelated change on the other', () => {
    const base = page({ activities: [act('a'), act('b')] }, 1);
    const local = page({ activities: [act('a'), act('b'), act('c')] }, 6);
    const remote = page({ activities: [act('a', 'done'), act('b')] }, 5);
    const list = mergeNote(base, local, remote, opts).merged.agenda!.activities!;
    expect(list.map((a) => [a.id, a.state])).toEqual([['a', 'done'], ['b', 'todo'], ['c', 'todo']]);
  });

  it('an activity removed on one device but rewritten on the other stays; skipped routines add up', () => {
    const base = page({ activities: [act('a')], skipped: ['r0'] }, 1);
    const local = page({ activities: [], skipped: ['r0', 'r1'] }, 6);
    const remote = page({ activities: [act('a', 'todo', 'nuevo texto')], skipped: ['r0', 'r2'] }, 5);
    const meta = mergeNote(base, local, remote, opts).merged.agenda!;
    expect(meta.activities!.map((a) => a.text)).toEqual(['nuevo texto']);
    expect(meta.skipped).toEqual(['r0', 'r1', 'r2']);
  });

  it('the copy of a text conflict is a plain note: no second page for the day, no second reminder', () => {
    const doc = (text: string) => ({ type: 'doc' as const, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
    const reminder = { at: 99, repeat: 'none' as const, firedAt: null };
    const base = page({}, 1, { doc: doc('a') });
    const { merged, conflict } = mergeNote(base, page({}, 2, { doc: doc('b'), reminder }), page({}, 3, { doc: doc('c'), reminder }), opts);
    expect(merged.reminder).toEqual(reminder);
    expect(conflict).toMatchObject({ doc: doc('c'), reminder: null });
    expect(conflict!.agenda).toBeUndefined();
  });

  it('a product renamed on two devices keeps the newer name, without a copy', () => {
    const shop = (name: string, updatedAt: number) =>
      createNote('shop-1', 1, { title: name, updatedAt, shop: { name, pending: true, inCatalog: false, addedAt: 1 } });
    const { merged, conflict } = mergeNote(shop('Leche', 1), shop('Leche entera', 2), shop('Leche fresca', 3), opts);
    expect(conflict).toBeNull();
    expect([merged.title, merged.shop!.name]).toEqual(['Leche fresca', 'Leche fresca']);
  });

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

  it('trazos a pluma en dos dispositivos: quedan los de los dos, y lo deshecho no vuelve', () => {
    const stroke = (n: number) => ({ ink: 'royal' as const, points: [[n, n, 1] as [number, number, number]] });
    const base = note({ handwriting: [stroke(1), stroke(2)] });
    const local = note({ handwriting: [stroke(1), stroke(2), stroke(3)], updatedAt: 2000 });
    const remote = note({ handwriting: [stroke(1), stroke(4)], updatedAt: 3000 });
    const { merged, conflict } = mergeNote(base, local, remote, opts);
    expect(merged.handwriting).toEqual([stroke(1), stroke(3), stroke(4)]);
    expect(conflict).toBeNull();
    expect(mergeNote(base, note({ updatedAt: 2000 }), note({ updatedAt: 3000 }), opts).merged).not.toHaveProperty('handwriting');
  });
});
