import { describe, expect, it } from 'vitest';
import { createNote } from '@/core/note';
import { stackItems } from './stacks';

describe('elementos del muro', () => {
  it('la misma nota da siempre el mismo elemento (el tablero se salta su tarjeta)', () => {
    const a = createNote('a', 1);
    const b = createNote('b', 2);
    const first = stackItems([a, b], new Set(), true);
    const second = stackItems([a, b], new Set(), true);
    expect(second[0]).toBe(first[0]);
    expect(second[1]).toBe(first[1]);
    const edited = { ...a, title: 'x' };
    expect(stackItems([edited, b], new Set(), true)[0]).not.toBe(first[0]);
  });

  it('una pila conserva su elemento mientras sus notas no cambian', () => {
    const stack = { id: 's', name: 'Viaje', coverId: 'a' };
    const a = createNote('a', 1, { stack });
    const b = createNote('b', 2, { stack });
    const first = stackItems([a, b], new Set(), true);
    expect(stackItems([a, b], new Set(), true)[0]).toBe(first[0]);
    expect(stackItems([a, { ...b, title: 'x' }], new Set(), true)[0]).not.toBe(first[0]);
  });
});
