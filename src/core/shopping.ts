import { newId } from './id';
/**
 * Shopping list domain. One record per product, kept as a hidden note (so it
 * syncs, encrypted, like everything else). A product can be on the list to
 * buy (`pending`), in the permanent catalogue (`inCatalog`), or both.
 * Pure functions only: no React, no storage.
 */

export interface ShopItem {
  /** As the person wrote it ("Aceite de oliva"). */
  name: string;
  /** On the list for the next shop. */
  pending: boolean;
  /** In the permanent list of products. */
  inCatalog: boolean;
  /** Free text amount ("2", "1 kg"), for the pending list. */
  qty?: string;
  /** When it went onto the pending list (keeps the list in the order it was written). */
  addedAt: number;
  /** Last time it was ticked off as bought. */
  boughtAt?: number;
}

/** Folded name used to recognise the same product however it is typed. */
export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Id of a new product record. Random on purpose: record ids reach the sync
 * server in the clear, and a name-based id ("shop-leche", before 1.28) told
 * it what was on the list. Adding a product that already exists reuses it
 * (`findByName`), so only the same new product added on two devices before
 * they sync can show up twice.
 */
export function shopId(): string {
  return `shop-${newId()}`;
}

/** First letter upper case, the rest as typed. */
export function tidyName(name: string): string {
  const clean = name.replace(/\s+/g, ' ').trim();
  return clean.charAt(0).toLocaleUpperCase('es') + clean.slice(1);
}

/**
 * Reads what was typed into a name and an amount:
 * "Leche x2", "leche ×2", "2 leche", "Arroz 1 kg" → name + qty.
 */
export function parseEntry(input: string): { name: string; qty?: string } {
  const text = input.replace(/\s+/g, ' ').trim();
  let m = text.match(/^(.*?)\s*[x×]\s*(\d+(?:[.,]\d+)?)$/i);
  if (m && m[1]) return { name: tidyName(m[1]), qty: m[2] };
  m = text.match(/^(\d+(?:[.,]\d+)?)\s*[x×]?\s+(.+)$/i);
  if (m && m[2]) return { name: tidyName(m[2]), qty: m[1] };
  m = text.match(/^(.*?)\s+(\d+(?:[.,]\d+)?\s?(?:kg|g|gr|l|ml|cl|uds?|unidades?|docenas?|paquetes?|latas?|botellas?))$/i);
  if (m && m[1]) return { name: tidyName(m[1]), qty: m[2] };
  return { name: tidyName(text) };
}

export interface Product extends ShopItem {
  id: string;
}

/** The list to buy, in the order things were written down. */
export function pendingList(items: readonly Product[]): Product[] {
  return items.filter((i) => i.pending).sort((a, b) => a.addedAt - b.addedAt || a.id.localeCompare(b.id));
}

const collator = new Intl.Collator('es', { sensitivity: 'base' });

/** The permanent list, alphabetical, in letter groups like an index. */
export function catalogGroups(items: readonly Product[], query = ''): { letter: string; items: Product[] }[] {
  const q = normalizeName(query);
  const list = items
    .filter((i) => i.inCatalog && (!q || normalizeName(i.name).includes(q)))
    .sort((a, b) => collator.compare(a.name, b.name));
  const groups: { letter: string; items: Product[] }[] = [];
  for (const item of list) {
    const letter = normalizeName(item.name).charAt(0).toUpperCase() || '#';
    const last = groups[groups.length - 1];
    if (last && last.letter === letter) last.items.push(item);
    else groups.push({ letter, items: [item] });
  }
  return groups;
}

/** Finds a product by name, whatever its id (a renamed product keeps its first id). */
export function findByName(items: readonly Product[], name: string): Product | undefined {
  const n = normalizeName(name);
  return items.find((i) => normalizeName(i.name) === n);
}
