import { beforeEach, describe, expect, it } from 'vitest';
import { catalogGroups, pendingList } from '@/core/shopping';
import { useNotes } from '@/features/notes/notesStore';
import { selectSection } from '@/features/notes/selectors';
import { addToCatalog, addToPending, deleteProduct, markBought, removeFromPending, togglePending } from './shoppingActions';
import { productsOf } from './useShopping';

const items = () => productsOf(useNotes.getState().notes);
const pending = () => pendingList(items()).map((i) => i.name + (i.qty ? ` ${i.qty}` : ''));
const catalog = () => catalogGroups(items()).flatMap((g) => g.items.map((i) => i.name));
const id = (name: string) => items().find((i) => i.name === name)!.id;

beforeEach(() => useNotes.setState({ notes: {}, labels: [] }));

describe('shopping list', () => {
  it('adds to the list to buy, reading the amount, without duplicating', () => {
    addToPending('leche x2');
    addToPending('Pan');
    addToPending('LECHE');
    expect(pending()).toEqual(['Leche 2', 'Pan']);
    expect(catalog()).toEqual([]);
  });

  it('ticking off moves a product to the permanent list and off the list to buy', () => {
    addToPending('Huevos');
    markBought(id('Huevos'));
    expect(pending()).toEqual([]);
    expect(catalog()).toEqual(['Huevos']);
  });

  it('a product can go back onto the list from the products, and stays a product', () => {
    addToCatalog('Café');
    addToCatalog('Arroz');
    togglePending(id('Café'));
    togglePending(id('Arroz'));
    expect(pending()).toEqual(['Café', 'Arroz']);
    expect(catalog()).toEqual(['Arroz', 'Café']);
    togglePending(id('Café'));
    expect(pending()).toEqual(['Arroz']);
  });

  it('adding a known product by name reuses it', () => {
    addToCatalog('Queso');
    addToPending('queso');
    expect(items()).toHaveLength(1);
    expect(pending()).toEqual(['Queso']);
  });

  it('removing from the list keeps saved products and drops one-offs', () => {
    addToCatalog('Fruta');
    togglePending(id('Fruta'));
    addToPending('Velas');
    removeFromPending(id('Fruta'));
    removeFromPending(id('Velas'));
    expect(pending()).toEqual([]);
    expect(catalog()).toEqual(['Fruta']);
    expect(items().map((i) => i.name)).toEqual(['Fruta']);
  });

  it('deleting a product keeps it on the list to buy if it is there', () => {
    addToCatalog('Pasta');
    togglePending(id('Pasta'));
    deleteProduct(id('Pasta'));
    expect(catalog()).toEqual([]);
    expect(pending()).toEqual(['Pasta']);
  });

  it('never shows products among the notes', () => {
    addToPending('Tomates');
    expect(selectSection(useNotes.getState().notes, { kind: 'notes' }, '').others).toHaveLength(0);
  });
});
