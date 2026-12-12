import { describe, expect, it } from 'vitest';
import { createNote } from '@/core/note';
import { matchesQuery, matchesWords } from '../selectors';
import { haystackOf, queryWords } from './index';

describe('búsqueda', () => {
  const note = createNote('a', 1, { title: 'Árbol de Navidad', text: 'Comprar luces y bolas' });

  it('ignora acentos y mayúsculas', () => {
    expect(matchesQuery(note, 'ARBOL')).toBe(true);
    expect(matchesQuery(note, 'navidad luces')).toBe(true);
    expect(matchesQuery(note, 'pascua')).toBe(false);
  });

  it('una consulta vacía lo encuentra todo', () => {
    expect(queryWords('   ')).toEqual([]);
    expect(matchesWords(note, [])).toBe(true);
  });

  it('una nota privada bloqueada solo se busca por título', () => {
    const locked = createNote('b', 1, { title: 'Secreto', text: 'contraseña', locked: true });
    expect(matchesQuery(locked, 'contraseña', false)).toBe(false);
    expect(matchesQuery(locked, 'secreto', false)).toBe(true);
    expect(matchesQuery(locked, 'contraseña', true)).toBe(true);
  });

  it('guarda el texto plegado una sola vez por nota', () => {
    expect(haystackOf(note, true)).toBe(haystackOf(note, true));
    expect(haystackOf(note, true)).toContain('arbol de navidad');
  });
});
