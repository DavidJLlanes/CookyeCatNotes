import { flushSync } from 'react-dom';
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
  mark?: 'saved' | 'archive';
  id: number;
  message: string;
  action?: { label: string; run: () => void };
  /** How long it stays up (default: a few seconds). */
  ms?: number;
}

export type Dialog = 'settings' | 'labels' | null;

interface UiState {
  section: Section;
  /** The section before this one: turning between the planner's dividers keeps the binder still. */
  previous: Section['kind'] | null;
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
  toast(message: string, action?: Toast['action'], ms?: number, mark?: Toast['mark']): void;
  dismissToast(id: number): void;
}

let toastSeq = 0;

/** Agenda and shopping are both pages of the ring binder. */
export function inNotebook(kind: Section['kind'] | null): boolean {
  return kind === 'agenda' || kind === 'shopping';
}

type Vt = { finished: Promise<void> };
type VtDocument = Document & { startViewTransition?: (update: () => void) => Vt };

/**
 * Agenda ⇄ shopping: the binder stays on the desk and only the page changes
 * (a View Transition morphs the one binder into the other). Everything else,
 * no View Transitions support, or reduced motion: the plain switch.
 */
function turnPage(from: Section['kind'], to: Section['kind'], apply: () => void): void {
  const doc = typeof document === 'undefined' ? null : (document as VtDocument);
  if (!doc?.startViewTransition || from === to || !inNotebook(from) || !inNotebook(to)) {
    apply();
    return;
  }
  const root = doc.documentElement;
  if (root.dataset.motion === 'reduced' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    apply();
    return;
  }
  root.dataset.vt = 'page';
  try {
    void doc.startViewTransition(() => flushSync(apply)).finished.finally(() => delete root.dataset.vt);
  } catch {
    delete root.dataset.vt;
    apply();
  }
}

export const useUi = create<UiState & UiActions>()((set, get) => ({
  section: { kind: 'notes' },
  previous: null,
  query: '',
  drawerOpen: false,
  dialog: null,
  editor: null,
  toasts: [],

  setSection: (section) => {
    const from = get().section.kind;
    turnPage(from, section.kind, () => set({ section, previous: from, drawerOpen: false }));
  },
  setQuery: (query) => set({ query }),
  setDrawer: (drawerOpen) => set({ drawerOpen }),
  openDialog: (dialog) => set({ dialog, drawerOpen: false }),
  openEditor: (noteId, origin, isNew = false, fragment) => set({ editor: { noteId, origin, isNew, fragment } }),
  editorLeaving: (noteId) =>
    set((s) => (s.editor?.noteId === noteId && !s.editor.leaving ? { editor: { ...s.editor, leaving: true } } : s)),
  closeEditor: () => set({ editor: null }),
  toast: (message, action, ms, mark) => set((s) => ({ toasts: [...s.toasts.slice(-2), { id: ++toastSeq, message, action, ms, mark }] })),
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
