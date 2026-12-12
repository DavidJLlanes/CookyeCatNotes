import { findByName, parseEntry, shopId, tidyName, type Product, type ShopItem } from '@/core/shopping';
import { newId } from '@/core/id';
import { useNotes } from '@/features/notes/notesStore';
import { useUi } from '@/features/shell/uiStore';
import { feedback } from '@/features/sound/feedback';
import { fmt, t } from '@/i18n';
import { productsOf } from './useShopping';

/**
 * Shopping list commands. Each product is a hidden note whose `shop` field
 * holds its state; every command is one small update to one note, which is
 * what sync merges best.
 */

const store = () => useNotes.getState();
const products = (): Product[] => productsOf(store().notes);

/** Always after everything already on the list, even within the same millisecond. */
function nextAddedAt(): number {
  return products().reduce((max, i) => (i.pending ? Math.max(max, i.addedAt + 1) : max), Date.now());
}

function write(id: string, shop: ShopItem): void {
  store().update(id, { shop, title: shop.name }, { touch: false });
}

function patch(id: string, change: Partial<ShopItem>): void {
  const current = store().notes[id]?.shop;
  if (current) write(id, { ...current, ...change });
}

/** Creates the record of a new product (its id comes from its name). */
function createProduct(shop: ShopItem): string {
  const base = shopId(shop.name);
  const taken = store().notes[base];
  const id = taken && !taken.shop?.name ? base : taken ? `${base}-${newId().slice(0, 6)}` : base;
  const note = store().create({ id, title: shop.name, shop });
  // New notes stay in memory until their first edit: a product is complete as created.
  write(note.id, shop);
  return note.id;
}

/** Adds what was typed to the list to buy, reusing the product if it already exists. */
export function addToPending(input: string): void {
  const { name, qty } = parseEntry(input);
  if (!name) return;
  const found = findByName(products(), name);
  if (found?.pending) {
    if (qty && qty !== found.qty) patch(found.id, { qty });
    feedback('soft');
    useUi.getState().toast(fmt(t.shopping.already, { name: found.name }));
    return;
  }
  feedback('pop');
  if (found) patch(found.id, { pending: true, addedAt: nextAddedAt(), qty });
  else createProduct({ name, pending: true, inCatalog: false, addedAt: nextAddedAt(), ...(qty && { qty }) });
}

/** Adds a product straight to the permanent list. */
export function addToCatalog(input: string): void {
  const { name } = parseEntry(input);
  if (!name) return;
  const found = findByName(products(), name);
  feedback('pop');
  if (found) {
    if (!found.inCatalog) patch(found.id, { inCatalog: true });
    return;
  }
  createProduct({ name, pending: false, inCatalog: true, addedAt: nextAddedAt() });
}

/** Ticked off on the list to buy: off the list, and kept among the products. */
export function markBought(id: string): void {
  const before = store().notes[id]?.shop;
  if (!before) return;
  patch(id, { pending: false, inCatalog: true, boughtAt: Date.now(), qty: undefined });
  useUi.getState().toast(fmt(t.shopping.bought, { name: before.name }), {
    label: t.toast.undo,
    run: () => write(id, before),
  });
}

/** From the products list: on or off the list to buy (the product stays either way). */
export function togglePending(id: string): void {
  const item = store().notes[id]?.shop;
  if (!item) return;
  if (item.pending) {
    feedback('soft');
    patch(id, { pending: false });
  } else {
    feedback('pick');
    patch(id, { pending: true, addedAt: nextAddedAt() });
  }
}

export function rename(id: string, input: string): void {
  const name = tidyName(input);
  const item = store().notes[id]?.shop;
  if (!name || !item || name === item.name) return;
  patch(id, { name });
}

export function setQty(id: string, qty: string): void {
  patch(id, { qty: qty.trim() || undefined });
}

/** Off the list to buy without buying it. */
export function removeFromPending(id: string): void {
  const before = store().notes[id]?.shop;
  if (!before) return;
  feedback('whoosh');
  // Never bought and not a saved product: nothing to keep.
  if (!before.inCatalog) {
    const undo = store().deleteForever([id]);
    useUi.getState().toast(fmt(t.shopping.removed, { name: before.name }), { label: t.toast.undo, run: undo });
    return;
  }
  patch(id, { pending: false });
  useUi.getState().toast(fmt(t.shopping.removed, { name: before.name }), { label: t.toast.undo, run: () => write(id, before) });
}

/** Out of the permanent list (and gone entirely unless it is still to buy). */
export function deleteProduct(id: string): void {
  const before = store().notes[id]?.shop;
  if (!before) return;
  feedback('trash');
  if (before.pending) {
    patch(id, { inCatalog: false });
    useUi.getState().toast(fmt(t.shopping.deleted, { name: before.name }), { label: t.toast.undo, run: () => write(id, before) });
    return;
  }
  const undo = store().deleteForever([id]);
  useUi.getState().toast(fmt(t.shopping.deleted, { name: before.name }), { label: t.toast.undo, run: undo });
}
