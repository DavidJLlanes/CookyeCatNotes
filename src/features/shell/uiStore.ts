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
  /** How long it stays up (default: a few seconds). */
  ms?: number;
}

export type Dialog = 'settings' | 'labels' | null;

interface UiState {
  section: Section;
  query: string;
  drawerOpen: boolean;
  dialog: Dialog;
  editor: {
    noteId: string;
    origin: OriginRect | null;
    isNew: boolean;
    fragment?: EditorFragment;
    /** The editor has started its exit: the page behind (and the phone's island) is already back. */
    leaving?: boolean;
  } | null;
  toasts: Toast[];
}

interface UiActions {
  setSection(section: Section): void;
  setQuery(query: string): void;
  setDrawer(open: boolean): void;
  openDialog(dialog: Dialog): void;
  openEditor(noteId: string, origin: OriginRect | null, isNew?: boolean, fragment?: EditorFragment): void;
  /** The editor began closing; it stays mounted until its exit finishes and closeEditor() runs. */
  editorLeaving(noteId: string): void;
  closeEditor(): void;
  toast(message: string, action?: Toast['action'], ms?: number): void;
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
  editorLeaving: (noteId) =>
    set((s) => (s.editor?.noteId === noteId && !s.editor.leaving ? { editor: { ...s.editor, leaving: true } } : s)),
  closeEditor: () => set({ editor: null }),
  toast: (message, action, ms) => set((s) => ({ toasts: [...s.toasts.slice(-2), { id: ++toastSeq, message, action, ms }] })),
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export function rectOf(el: Element | null, radius?: number): OriginRect | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, width: r.width, height: r.height, radius: radius ?? cornerRadius(el) };
}

/** Corner radius (px) of an element, or of its visible face (first child) when it has none. */
export function cornerRadius(el: Element): number {
  for (const node of [el, el.firstElementChild]) {
    if (!node) continue;
    const r = parseFloat(getComputedStyle(node).borderTopLeftRadius);
    if (r > 0) return r;
  }
  return 18;
}
