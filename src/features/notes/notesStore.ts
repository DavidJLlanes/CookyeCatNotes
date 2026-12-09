import type { AssetPart, Attachment } from '@/core/media';
import { useUi } from '@/features/shell/uiStore';
import { create } from 'zustand';
import { newId } from '@/core/id';
import {
  TRASH_RETENTION_MS,
  createNote,
  docToText,
  type Label,
  type Note,
  type NotePatch,
  type RichDoc,
} from '@/core/note';
import type { NotesRepository, Snapshot } from '@/data/repository';

interface NotesState {
  hydrated: boolean;
  notes: Record<string, Note>;
  labels: Label[];
}

interface NotesActions {
  /** Connects the store to storage. Returns a disposer. */
  connect(repo: NotesRepository): () => void;
  create(init?: Partial<Note>): Note;
  update(id: string, patch: NotePatch, opts?: { touch?: boolean }): void;
  updateMany(ids: string[], change: (note: Note) => NotePatch): void;
  attach(id: string, media: Attachment, parts: AssetPart[]): Promise<void>;
  setDoc(id: string, doc: RichDoc): void;
  togglePin(id: string): void;
  setArchived(id: string, archived: boolean): void;
  trash(id: string): void;
  restore(id: string): void;
  deleteForever(ids: string[]): void;
  duplicate(id: string): Promise<Note | null>;
  /** Persists a manual order: ids first-to-last. */
  reorder(ids: string[]): void;
  /** Writes immediately anything still waiting in the debounce queue. */
  flush(): Promise<void>;
  createLabel(name: string): Label;
  renameLabel(id: string, name: string): void;
  deleteLabel(id: string): void;
  toggleLabel(noteId: string, labelId: string): void;
}

export type NotesStore = NotesState & NotesActions;

const WRITE_DEBOUNCE_MS = 350;

let repo: NotesRepository | null = null;
const pending = new Map<string, Note>();
const partsPending = new Map<string, AssetPart[]>();
const deleting = new Set<string>();
let writing: Promise<void> | null = null;
/** Notes created in memory that have not been written yet (empty drafts). */
const drafts = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

function schedule(notes: Note[], immediate = false): void {
  notes.forEach((n) => {
    pending.set(n.id, n);
    drafts.delete(n.id);
  });
  if (timer) clearTimeout(timer);
  if (immediate) persistSoon();
  else timer = setTimeout(persistSoon, WRITE_DEBOUNCE_MS);
}

function persistSoon(): void {
  void writePending().catch(() =>
    useUi.getState().toast('El guardado está pendiente. Comprueba el espacio disponible.', {
      label: 'Reintentar',
      run: persistSoon,
    }),
  );
}

async function writePending(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  if (writing) {
    await writing;
    return writePending();
  }
  if (!repo || !pending.size) return;
  const batch = [...pending.values()];
  const parts = batch.flatMap((n) => partsPending.get(n.id) ?? []);
  const operation = repo.putNotes(batch, parts);
  writing = operation;
  try {
    await operation;
    for (const note of batch) {
      if (pending.get(note.id) === note) pending.delete(note.id);
      const sent = new Set(parts.map((p) => p.id));
      const remaining = partsPending.get(note.id)?.filter((p) => !sent.has(p.id)) ?? [];
      if (remaining.length) partsPending.set(note.id, remaining);
      else partsPending.delete(note.id);
    }
  } finally {
    writing = null;
  }
  if (pending.size) await writePending();
}

/** Last-writer-wins merge so a storage echo never clobbers newer in-memory edits. */
function merge(current: Record<string, Note>, snapshot: Snapshot): Record<string, Note> {
  const next: Record<string, Note> = {};
  for (const n of snapshot.notes) {
    if (deleting.has(n.id)) continue;
    const mine = current[n.id];
    next[n.id] = mine && mine.updatedAt > n.updatedAt ? mine : n;
  }
  for (const id of [...pending.keys(), ...drafts]) {
    const mine = current[id];
    if (mine && !next[id]) next[id] = mine;
  }
  return next;
}

export const useNotes = create<NotesStore>()((set, get) => {
  const patch = (id: string, change: NotePatch, opts: { touch?: boolean; immediate?: boolean } = {}): Note | null => {
    const prev = get().notes[id];
    if (!prev) return null;
    const note: Note = {
      ...prev,
      ...change,
      updatedAt: opts.touch === false ? prev.updatedAt : Math.max(Date.now(), prev.updatedAt + 1),
    };
    set((s) => ({ notes: { ...s.notes, [id]: note } }));
    schedule([note], opts.immediate ?? true);
    return note;
  };

  return {
    hydrated: false,
    notes: {},
    labels: [],

    connect(r) {
      repo = r;
      const unsubscribe = r.subscribe((snapshot) => {
        set((s) => ({ hydrated: true, notes: merge(s.notes, snapshot), labels: snapshot.labels }));
        // Housekeeping: purge notes that have been in the trash past retention.
        const expired = snapshot.notes.filter(
          (n) => n.trashedAt !== null && Date.now() - n.trashedAt > TRASH_RETENTION_MS,
        );
        if (expired.length) void r.deleteNotes(expired.map((n) => n.id));
      });
      const onHide = persistSoon;
      window.addEventListener('pagehide', onHide);
      document.addEventListener('visibilitychange', onHide);
      return () => {
        unsubscribe();
        window.removeEventListener('pagehide', onHide);
        document.removeEventListener('visibilitychange', onHide);
      };
    },

    create(init = {}) {
      const now = Date.now();
      const top = Math.max(now, ...Object.values(get().notes).map((n) => n.order + 1));
      const note = createNote(newId(), now, { order: top, ...init });
      drafts.add(note.id);
      set((s) => ({ notes: { ...s.notes, [note.id]: note } }));
      // New notes are persisted lazily, on first real edit (see `update`).
      return note;
    },

    update(id, change, opts) {
      patch(id, change, { touch: opts?.touch, immediate: false });
    },

    updateMany(ids, change) {
      const current = get().notes;
      const next = { ...current };
      const changed: Note[] = [];
      for (const id of new Set(ids)) {
        const note = current[id];
        if (!note) continue;
        const updated = { ...note, ...change(note), updatedAt: Math.max(Date.now(), note.updatedAt + 1) };
        next[id] = updated;
        changed.push(updated);
      }
      set({ notes: next });
      schedule(changed, true);
    },

    async attach(id, media, parts) {
      const note = get().notes[id];
      if (!note || !repo || note.trashedAt !== null) throw new Error('La nota ya no está disponible.');
      const next = {
        ...note,
        media: [...(note.media ?? []), media],
        updatedAt: Math.max(Date.now(), note.updatedAt + 1),
      };
      partsPending.set(id, [...(partsPending.get(id) ?? []), ...parts]);
      pending.set(id, next);
      drafts.delete(id);
      set((s) => ({ notes: { ...s.notes, [id]: next } }));
      try {
        await writePending();
      } catch (error) {
        partsPending.set(
          id,
          (partsPending.get(id) ?? []).filter((p) => p.assetId !== media.id),
        );
        const current = get().notes[id];
        if (current) patch(id, { media: current.media?.filter((m) => m.id !== media.id) });
        throw error;
      }
    },

    setDoc(id, doc) {
      patch(id, { doc, text: docToText(doc) }, { immediate: false });
    },

    togglePin(id) {
      const n = get().notes[id];
      if (n) patch(id, { pinned: !n.pinned, archived: n.pinned ? n.archived : false });
    },

    setArchived(id, archived) {
      patch(id, { archived, pinned: archived ? false : (get().notes[id]?.pinned ?? false) });
    },

    trash(id) {
      patch(id, { trashedAt: Date.now(), pinned: false });
    },

    restore(id) {
      patch(id, { trashedAt: null });
    },

    deleteForever(ids) {
      const original = ids.flatMap((id) => (get().notes[id] ? [get().notes[id]!] : []));
      ids.forEach((id) => deleting.add(id));
      set((s) => {
        const notes = { ...s.notes };
        ids.forEach((id) => {
          delete notes[id];
          pending.delete(id);
          partsPending.delete(id);
          drafts.delete(id);
        });
        return { notes };
      });
      void (async () => {
        if (writing) await writing.catch(() => {});
        await repo?.deleteNotes(ids);
      })()
        .catch(() => {
          set((s) => ({ notes: { ...s.notes, ...Object.fromEntries(original.map((n) => [n.id, n])) } }));
          useUi.getState().toast('No se pudo borrar. Inténtalo otra vez.');
        })
        .finally(() => ids.forEach((id) => deleting.delete(id)));
    },

    async duplicate(id) {
      const src = get().notes[id];
      if (!src) return null;
      await writePending();
      const media: Attachment[] = [];
      const parts: AssetPart[] = [];
      const { encodeAsset } = await import('@/features/media/assets');
      for (const attachment of src.media ?? []) {
        const blob = await repo?.readAsset(attachment);
        if (!blob) throw new Error('El archivo todavía está sincronizándose.');
        const assetId = newId();
        const chunks = await encodeAsset(blob, assetId);
        media.push({ ...structuredClone(attachment), id: assetId, parts: chunks.length });
        parts.push(...chunks);
      }
      const copy = get().create({
        title: src.title,
        doc: structuredClone(src.doc),
        text: src.text,
        color: src.color,
        labels: [...src.labels],
        archived: src.archived,
        locked: src.locked,
        media: media.length ? media : undefined,
        order: src.order + 0.5,
      });
      if (parts.length) partsPending.set(copy.id, parts);
      schedule([copy]);
      await writePending();
      return copy;
    },

    reorder(ids) {
      const notes = get().notes;
      const orders = ids.map((id) => notes[id]?.order ?? 0).sort((a, b) => b - a);
      const changed: Note[] = [];
      ids.forEach((id, i) => {
        const n = notes[id];
        const order = orders[i];
        if (n && order !== undefined && n.order !== order)
          changed.push({ ...n, order, updatedAt: Math.max(Date.now(), n.updatedAt + 1) });
      });
      if (!changed.length) return;
      set((s) => {
        const next = { ...s.notes };
        changed.forEach((n) => (next[n.id] = n));
        return { notes: next };
      });
      schedule(changed, true);
    },

    flush: async () => {
      try {
        await writePending();
      } catch {
        persistSoon();
      }
    },

    createLabel(name) {
      const trimmed = name.trim();
      const existing = get().labels.find((l) => l.name.toLowerCase() === trimmed.toLowerCase());
      if (existing) return existing;
      const label: Label = { id: newId(), name: trimmed, createdAt: Date.now() };
      set((s) => ({ labels: [...s.labels, label].sort((a, b) => a.name.localeCompare(b.name)) }));
      void repo?.putLabel(label);
      return label;
    },

    renameLabel(id, name) {
      const label = get().labels.find((l) => l.id === id);
      if (!label || !name.trim()) return;
      const next = { ...label, name: name.trim() };
      set((s) => ({ labels: s.labels.map((l) => (l.id === id ? next : l)) }));
      void repo?.putLabel(next);
    },

    deleteLabel(id) {
      set((s) => ({
        labels: s.labels.filter((l) => l.id !== id),
        notes: Object.fromEntries(
          Object.entries(s.notes).map(([k, n]) => [
            k,
            n.labels.includes(id) ? { ...n, labels: n.labels.filter((l) => l !== id) } : n,
          ]),
        ),
      }));
      void repo?.deleteLabel(id);
    },

    toggleLabel(noteId, labelId) {
      const n = get().notes[noteId];
      if (!n) return;
      const labels = n.labels.includes(labelId) ? n.labels.filter((l) => l !== labelId) : [...n.labels, labelId];
      patch(noteId, { labels });
    },
  };
});
