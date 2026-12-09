import { create } from 'zustand';
import type { Section } from '@/features/notes/selectors';

export interface OriginRect {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
}

export interface EditorFragment {
  from: number;
  to: number;
}

export interface Toast {
  id: number;
  message: string;
  action?: { label: string; run: () => void };
}

export type Dialog = 'settings' | 'labels' | null;

interface UiState {
  section: Section;
  query: string;
  drawerOpen: boolean;
  dialog: Dialog;
  editor: { noteId: string; origin: OriginRect | null; isNew: boolean; fragment?: EditorFragment } | null;
  toasts: Toast[];
}

interface UiActions {
  setSection(section: Section): void;
  setQuery(query: string): void;
  setDrawer(open: boolean): void;
  openDialog(dialog: Dialog): void;
  openEditor(noteId: string, origin: OriginRect | null, isNew?: boolean, fragment?: EditorFragment): void;
  closeEditor(): void;
  toast(message: string, action?: Toast['action']): void;
  dismissToast(id: number): void;
}

let toastSeq = 0;

export const useUi = create<UiState & UiActions>()((set) => ({
  section: { kind: 'notes' },
  query: '',
  drawerOpen: false,
  dialog: null,
  editor: null,
  toasts: [],

  setSection: (section) => set({ section, drawerOpen: false }),
  setQuery: (query) => set({ query }),
  setDrawer: (drawerOpen) => set({ drawerOpen }),
  openDialog: (dialog) => set({ dialog, drawerOpen: false }),
  openEditor: (noteId, origin, isNew = false, fragment) => set({ editor: { noteId, origin, isNew, fragment } }),
  closeEditor: () => set({ editor: null }),
  toast: (message, action) => set((s) => ({ toasts: [...s.toasts.slice(-2), { id: ++toastSeq, message, action }] })),
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export function rectOf(el: Element | null, radius = 18): OriginRect | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, width: r.width, height: r.height, radius };
}
