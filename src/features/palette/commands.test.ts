import { describe, expect, it } from 'vitest';
import { createNote } from '@/core/note';
import { MAX_NOTES, paletteCommands } from './commands';

const base = { theme: 'light' as const, labels: [{ id: 'l1', name: 'Trabajo', createdAt: 1 }], unlocked: false };
const note = (id: string, title: string, extra = {}) => ({ ...createNote(id, 1, { title, text: title }), ...extra });

describe('paleta de comandos', () => {
  it('sin texto lista las acciones y las secciones, sin notas', () => {
    const list = paletteCommands({ ...base, query: '', notes: [note('a', 'Hola')] });
    expect(list.map((c) => c.id)).toContain('new');
    expect(list.map((c) => c.id)).toContain('go:agenda');
    expect(list.map((c) => c.id)).toContain('label:l1');
    expect(list.some((c) => c.run.type === 'open')).toBe(false);
  });

  it('filtra sin tener en cuenta acentos ni mayúsculas, y por palabras clave', () => {
    expect(paletteCommands({ ...base, query: 'AGENDA', notes: [] })[0]!.id).toBe('go:agenda');
    expect(paletteCommands({ ...base, query: 'calendario', notes: [] })[0]!.id).toBe('go:agenda');
    expect(paletteCommands({ ...base, query: 'modo oscuro', notes: [] })[0]!.id).toBe('theme');
  });

  it('encuentra notas y deja fuera la papelera, la compra y las privadas bloqueadas', () => {
    const notes = [
      note('a', 'Receta de galletas'),
      note('b', 'Galletas viejas', { trashedAt: 5 }),
      note('c', 'galletas', { shop: { name: 'galletas', pending: true, inCatalog: true } }),
      { ...note('d', ''), text: 'galletas secretas', locked: true },
    ];
    const found = paletteCommands({ ...base, query: 'galletas', notes }).filter((c) => c.run.type === 'open');
    expect(found.map((c) => c.id)).toEqual(['note:a']);
  });

  it(`muestra como mucho ${MAX_NOTES} notas y siempre ofrece buscar`, () => {
    const notes = Array.from({ length: 20 }, (_, i) => note(`n${i}`, `Idea ${i}`));
    const list = paletteCommands({ ...base, query: 'idea', notes });
    expect(list.filter((c) => c.run.type === 'open')).toHaveLength(MAX_NOTES);
    expect(list.at(-1)!.run).toEqual({ type: 'search', query: 'idea' });
  });
});
