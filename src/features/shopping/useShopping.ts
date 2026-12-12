import { useEffect, useState } from 'react';
import type { Product } from '@/core/shopping';
import type { Note } from '@/core/note';
import { useNotes } from '@/features/notes/notesStore';

export function productsOf(all: Record<string, Note>): Product[] {
  const out: Product[] = [];
  for (const id in all) {
    const n = all[id]!;
    if (n.shop && n.trashedAt === null) out.push({ ...n.shop, id: n.id });
  }
  return out;
}

const touchesShop = (s: { notes: Record<string, Note>; changed: { notes: Record<string, Note>; ids: readonly string[] } | null }, before: Record<string, Note>): boolean => {
  // `changed` names the notes of this very update; otherwise (a sync batch) look again.
  if (!s.changed || s.changed.notes !== s.notes) return true;
  return s.changed.ids.some((id) => Boolean(s.notes[id]?.shop || before[id]?.shop));
};

/**
 * Every product of the shopping list. Re-read only when a product changed, so
 * typing in a note elsewhere never re-renders the list.
 */
export function useShopping(): Product[] {
  const [items, setItems] = useState(() => productsOf(useNotes.getState().notes));
  useEffect(() => {
    setItems(productsOf(useNotes.getState().notes));
    return useNotes.subscribe((s, prev) => {
      if (s.notes === prev.notes || !touchesShop(s, prev.notes)) return;
      setItems(productsOf(s.notes));
    });
  }, []);
  return items;
}
