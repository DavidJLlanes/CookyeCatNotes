import { create } from 'zustand';

export type ShoppingTab = 'pending' | 'products';

interface ShoppingViewState {
  tab: ShoppingTab;
  query: string;
  setTab(tab: ShoppingTab): void;
  setQuery(query: string): void;
}

/** Which list is open, kept while moving around the app. */
export const useShoppingView = create<ShoppingViewState>()((set) => ({
  tab: 'pending',
  query: '',
  setTab: (tab) => set({ tab }),
  setQuery: (query) => set({ query }),
}));

/** Where the field to add something lives; the + of the bottom bar focuses it. */
export const ADD_FIELD = 'data-shop-add';
