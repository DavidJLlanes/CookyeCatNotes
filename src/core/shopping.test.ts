import { describe, expect, it } from 'vitest';
import { catalogGroups, findByName, normalizeName, parseEntry, pendingList, shopId, type Product } from './shopping';

const p = (id: string, name: string, extra: Partial<Product> = {}): Product => ({
  id,
  name,
  pending: false,
  inCatalog: true,
  addedAt: 0,
  ...extra,
});

describe('shopping', () => {
  it('recognises the same product however it is typed', () => {
    expect(normalizeName('  Café  ')).toBe(normalizeName('cafe'));
    // Random: the id reaches the sync server in the clear and must not reveal the product.
    expect(shopId()).toMatch(/^shop-[\w-]{16}$/);
    expect(shopId()).not.toBe(shopId());
  });

  it('reads amounts from what was typed', () => {
    expect(parseEntry('leche x2')).toEqual({ name: 'Leche', qty: '2' });
    expect(parseEntry('Huevos ×12')).toEqual({ name: 'Huevos', qty: '12' });
    expect(parseEntry('3 tomates')).toEqual({ name: 'Tomates', qty: '3' });
    expect(parseEntry('Arroz 1 kg')).toEqual({ name: 'Arroz', qty: '1 kg' });
    expect(parseEntry('pan')).toEqual({ name: 'Pan' });
  });

  it('keeps the list to buy in the order it was written', () => {
    const list = pendingList([p('b', 'Leche', { pending: true, addedAt: 2 }), p('a', 'Pan', { pending: true, addedAt: 1 }), p('c', 'Arroz')]);
    expect(list.map((i) => i.name)).toEqual(['Pan', 'Leche']);
  });

  it('groups the catalogue by letter, alphabetically, and filters it', () => {
    const items = [p('1', 'Queso'), p('2', 'Arroz'), p('3', 'Aceite de oliva'), p('4', 'Pan', { inCatalog: false })];
    expect(catalogGroups(items).map((g) => [g.letter, g.items.map((i) => i.name)])).toEqual([
      ['A', ['Aceite de oliva', 'Arroz']],
      ['Q', ['Queso']],
    ]);
    expect(catalogGroups(items, 'arr')[0]!.items.map((i) => i.name)).toEqual(['Arroz']);
    expect(findByName(items, 'queso ')?.id).toBe('1');
  });
});
