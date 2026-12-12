import { describe, expect, it } from 'vitest';
import { createNote } from '@/core/note';
import { reminderRelevantChange } from './reminderDiff';

const at = { at: 5, repeat: 'none' as const, firedAt: null };
const base = { a: createNote('a', 1), b: createNote('b', 2) };

describe('cambios que afectan a los recordatorios', () => {
  it('teclear en el cuerpo no cuenta', () => {
    const next = { ...base, a: { ...base.a, text: 'hola', updatedAt: 3 } };
    expect(reminderRelevantChange({ notes: base }, { notes: next, changed: { notes: next, ids: ['a'] } })).toBe(false);
    expect(reminderRelevantChange({ notes: base }, { notes: next, changed: null })).toBe(false);
  });

  it('poner un recordatorio, la papelera, el título o borrar sí cuentan', () => {
    const cases = [
      { ...base, a: { ...base.a, reminder: at } },
      { ...base, a: { ...base.a, trashedAt: 9 } },
      { ...base, a: { ...base.a, title: 'nuevo' } },
      { a: base.a },
      { ...base, c: createNote('c', 3) },
    ];
    for (const next of cases)
      expect(reminderRelevantChange({ notes: base }, { notes: next, changed: null })).toBe(true);
  });

  it('con la lista de notas tocadas solo mira esas', () => {
    const next = { ...base, a: { ...base.a, reminder: at } };
    expect(reminderRelevantChange({ notes: base }, { notes: next, changed: { notes: next, ids: ['a'] } })).toBe(true);
    expect(reminderRelevantChange({ notes: base }, { notes: next, changed: { notes: next, ids: ['b'] } })).toBe(false);
    // A stale list (it describes another map) is ignored and everything is compared.
    expect(reminderRelevantChange({ notes: base }, { notes: next, changed: { notes: base, ids: ['b'] } })).toBe(true);
  });
});
