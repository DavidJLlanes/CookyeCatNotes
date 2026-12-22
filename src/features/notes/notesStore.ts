import { copyWriting } from '@/core/writing';
import { copyPersonality } from '@/core/personality';
import type { AssetPart, Attachment } from '@/core/media';
import { useUi } from '@/features/shell/uiStore';
import { create } from 'zustand';
import { newId } from '@/core/id';
import { deepEqual, mergeNote } from '@/core/noteMerge';
import {
  CONTENT_FIELDS,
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
  /**
   * Which notes the last local edit touched. Valid only while `notes` is still
   * the very map it describes; anything else (a storage snapshot, a bulk
   * label change) leaves it stale, and readers fall back to comparing everything.
   */
  changed: { notes: Record<string, Note>; ids: readonly string[] } | null;
}

interface NotesActions {
  /** Connects the store to storage. Returns a disposer. */
  connect(repo: NotesRepository): () => void;
  create(init?: Partial<Note>): Note;
  update(id: string, patch: NotePatch, opts?: { touch?: boolean }): void;
  updateMany(ids: string[], change: (note: Note) => NotePatch): void;
  /**
   * Adds a photo or recording to a note. `replace` swaps an existing one in
   * place; `at` puts it back at a position (undoing a removal).
   */
  attach(
    id: string,
    media: Attachment,
    parts: AssetPart[],
    opts?: { replace?: string; at?: number; touch?: boolean },
  ): Promise<void>;
  setDoc(id: string, doc: RichDoc, text?: string): void;
  togglePin(id: string): void;
  setArchived(id: string, archived: boolean): void;
  trash(id: string): void;
  restore(id: string): void;
  /**
   * Removes notes for good. The removal is shown at once but only written
   * after a short grace period (or when the app is hidden), so it can be
   * undone. Returns the undo function.
   */
  deleteForever(ids: string[]): () => void;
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

const WRITE_DEBOUNCE_MS = 300;
/** Continuous typing still reaches storage at least this often. */
const WRITE_MAX_WAIT_MS = 1200;
/** Undo window for "delete forever" (a bit longer than the toast). */
const DELETE_GRACE_MS = 6000;
/**
 * Synchronous safety net: every pending edit is also mirrored in
 * localStorage, so a tab killed before IndexedDB commits (iOS closing the
 * app, a reload right after typing) loses nothing. Replayed on next launch.
 */
const JOURNAL_KEY = 'ccn.journal';
/**
 * Each open tab keeps its own journal (`ccn.journal.<tab>`), so two tabs
 * editing at once can't overwrite each other's. The plain key is the one
 * versions before 1.28 wrote: still replayed.
 */
const TAB_JOURNAL_KEY = `${JOURNAL_KEY}.${newId()}`;

let repo: NotesRepository | null = null;
const pending = new Map<string, Note>();
const partsPending = new Map<string, AssetPart[]>();
const deleting = new Set<string>();
/** Deletions waiting for their undo window to pass. */
const deleteQueue = new Map<string, ReturnType<typeof setTimeout>>();
let writing: Promise<void> | null = null;
/** Notes created in memory that have not been written yet (empty drafts). */
const drafts = new Set<string>();
/** The stored version each in-memory note descends from (base for merges). */
const bases = new Map<string, Note>();
/** Last version this store sent to storage, per note (to recognise echoes). */
const ownWrites = new Map<string, Note>();
let timer: ReturnType<typeof setTimeout> | null = null;
let firstPendingAt = 0;

function writeJournal(): void {
  try {
    if (pending.size) localStorage.setItem(TAB_JOURNAL_KEY, JSON.stringify([...pending.values()]));
    else localStorage.removeItem(TAB_JOURNAL_KEY);
  } catch {
    /* Quota or private mode: IndexedDB is still the real store. */
  }
}

/** Journal keys of this and other tabs (and of older versions), with what they hold. */
function readJournals(): { key: string; notes: Note[] }[] {
  const out: { key: string; notes: Note[] }[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || (key !== JOURNAL_KEY && !key.startsWith(`${JOURNAL_KEY}.`))) continue;
      try {
        const raw = localStorage.getItem(key);
        const notes = raw ? (JSON.parse(raw) as Note[]) : [];
        out.push({ key, notes: Array.isArray(notes) ? notes.filter((n) => n && typeof n.id === 'string' && n.doc) : [] });
      } catch {
        /* An unreadable journal is left where it is. */
      }
    }
  } catch {
    /* No localStorage. */
  }
  return out;
}

function schedule(notes: Note[], immediate = false): void {
  notes.forEach((n) => {
    pending.set(n.id, n);
    drafts.delete(n.id);
  });
  writeJournal();
  const now = Date.now();
  if (!firstPendingAt) firstPendingAt = now;
  if (timer) clearTimeout(timer);
  if (immediate || now - firstPendingAt >= WRITE_MAX_WAIT_MS) persistSoon();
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

export async function flushNotes(confirm = false): Promise<void> {
  try {
    await writePending();
  } catch {
    persistSoon();
    return;
  }
  if (confirm && repo && !pending.size) useUi.getState().toast('Nota guardada', undefined, 1500, 'saved');
}

async function writePending(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  if (writing) {
    await writing;
    return writePending();
  }
  if (!repo || !pending.size) return;
  firstPendingAt = 0;
  const batch = [...pending.values()];
  const parts = batch.flatMap((n) => partsPending.get(n.id) ?? []);
  const expected = new Map<string, Note>();
  batch.forEach((n) => {
    const known = bases.get(n.id);
    if (known) expected.set(n.id, known);
    ownWrites.set(n.id, n);
  });
  const operation = repo.putNotes(batch, parts, expected);
  writing = operation;
  try {
    await operation;
    const sent = new Set(parts.map((p) => p.id));
    for (const note of batch) {
      if (pending.get(note.id) === note) pending.delete(note.id);
      // Storage now holds this version, unless a newer one was seen meanwhile.
      if (bases.get(note.id) === expected.get(note.id)) bases.set(note.id, note);
      const remaining = partsPending.get(note.id)?.filter((p) => !sent.has(p.id)) ?? [];
      if (remaining.length) partsPending.set(note.id, remaining);
      else partsPending.delete(note.id);
    }
    writeJournal();
  } finally {
    writing = null;
  }
  if (pending.size) await writePending();
}

/** Writes the queued permanent deletions now (undo window over or app hidden). */
function commitDeletes(ids: string[] = [...deleteQueue.keys()]): void {
  const due = ids.filter((id) => deleteQueue.has(id));
  if (!due.length) return;
  due.forEach((id) => {
    clearTimeout(deleteQueue.get(id));
    deleteQueue.delete(id);
    pending.delete(id);
    partsPending.delete(id);
  });
  writeJournal();
  void (async () => {
    if (writing) await writing.catch(() => {});
    await repo?.deleteNotes(due);
    due.forEach((id) => {
      bases.delete(id);
      ownWrites.delete(id);
    });
  })()
    .catch(() => {
      useUi.getState().toast('No se pudo borrar. Inténtalo otra vez.');
    })
    .finally(() => due.forEach((id) => deleting.delete(id)));
}

/**
 * Reconciles what storage says with what is in memory.
 *  - Notes with edits not written yet keep them; if storage changed meanwhile
 *    (a sync from another device), both versions are merged field by field.
 *  - A stale echo of our own earlier write never replaces newer memory.
 */
function merge(current: Record<string, Note>, snapshot: Snapshot): { notes: Record<string, Note>; extra: Note[] } {
  const next: Record<string, Note> = {};
  const extra: Note[] = [];
  for (const n of snapshot.notes) {
    if (deleting.has(n.id)) continue;
    const mine = current[n.id];
    const base = bases.get(n.id);
    // The repository hands back the same object for a note that did not change:
    // nothing to compare, nothing to re-render.
    if (mine === n && base === n && !pending.has(n.id)) {
      next[n.id] = n;
      continue;
    }
    const own = ownWrites.get(n.id);
    const echo = own !== undefined && deepEqual(n, own);
    // A read from before our last write committed: ignore it.
    const stale = !echo && own !== undefined && mine !== undefined && n.updatedAt < own.updatedAt && base === own;
    if (stale) {
      next[n.id] = mine;
      continue;
    }
    const moved = !echo && base !== undefined && !deepEqual(n, base);
    if (mine && pending.has(n.id)) {
      if (moved && !deepEqual(n, mine)) {
        // Someone else (sync) changed it while we were editing: merge.
        const { merged, conflict } = mergeNote(base, mine, n, { conflictId: newId(), now: Date.now() });
        next[n.id] = merged;
        pending.set(n.id, merged);
        if (conflict) extra.push(conflict);
      } else next[n.id] = mine;
    } else next[n.id] = n;
    bases.set(n.id, n);
  }
  for (const id of [...pending.keys(), ...drafts]) {
    const mine = current[id];
    if (mine && !next[id] && !deleting.has(id)) next[id] = mine;
  }
  extra.forEach((n) => (next[n.id] = n));
  return { notes: next, extra };
}

export const useNotes = create<NotesStore>()((set, get) => {
  const patch = (id: string, change: NotePatch, opts: { touch?: boolean; immediate?: boolean } = {}): Note | null => {
    const prev = get().notes[id];
    if (!prev) return null;
    const now = Date.now();
    const edits = opts.touch !== false && CONTENT_FIELDS.some((f) => f in change);
    const note: Note = {
      ...prev,
      ...change,
      // Both pickers edit one edge. Save the replacement in the same revision.
      ...(change.border ? { stitch: null } : change.stitch ? { border: null } : {}),
      // updatedAt versions every change; editedAt only what the note says.
      updatedAt: Math.max(now, prev.updatedAt + 1),
      ...(edits && { editedAt: now }),
    };
    set((s) => {
      const notes = { ...s.notes, [id]: note };
      return { notes, changed: { notes, ids: [id] } };
    });
    schedule([note], opts.immediate ?? true);
    return note;
  };

  return {
    hydrated: false,
    notes: {},
    labels: [],
    changed: null,

    connect(r) {
      repo = r;
      // Replay edits that a killed tab could not write last time. The newest
      // version of each note wins (recover never goes back in time), and a
      // journal is only removed once what it held is safely in IndexedDB.
      const journals = readJournals().filter((j) => j.key !== TAB_JOURNAL_KEY);
      const replay = new Map<string, Note>();
      for (const { notes } of journals)
        for (const n of notes) if ((replay.get(n.id)?.updatedAt ?? -Infinity) < n.updatedAt) replay.set(n.id, n);
      if (journals.length)
        void r.recover([...replay.values()]).then(
          () => {
            try {
              // A tab that is still open writes its journal again on its next edit.
              journals.forEach((j) => localStorage.removeItem(j.key));
            } catch {
              /* ignore */
            }
          },
          () => {},
        );
      const unsubscribe = r.subscribe((snapshot) => {
        let extra: Note[] = [];
        set((s) => {
          const result = merge(s.notes, snapshot);
          extra = result.extra;
          return { hydrated: true, notes: result.notes, labels: snapshot.labels };
        });
        if (extra.length) schedule(extra, true);
        // Housekeeping: purge notes that have been in the trash past retention.
        const expired = snapshot.notes.filter(
          (n) => n.trashedAt !== null && Date.now() - n.trashedAt > TRASH_RETENTION_MS && !pending.has(n.id),
        );
        if (expired.length) void r.deleteNotes(expired.map((n) => n.id));
      });
      const onHide = (e: Event): void => {
        if (e.type === 'visibilitychange' && document.visibilityState === 'visible') return;
        persistSoon();
        commitDeletes();
      };
      window.addEventListener('pagehide', onHide);
      document.addEventListener('visibilitychange', onHide);
      return () => {
        commitDeletes();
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
        const patchFor = change(note);
        const now = Date.now();
        const edits = CONTENT_FIELDS.some((f) => f in patchFor);
        const updated = {
          ...note,
          ...patchFor,
          updatedAt: Math.max(now, note.updatedAt + 1),
          ...(edits && { editedAt: now }),
        };
        next[id] = updated;
        changed.push(updated);
      }
      set({ notes: next, changed: { notes: next, ids: changed.map((n) => n.id) } });
      schedule(changed, true);
    },

    async attach(id, media, parts, opts = {}) {
      const note = get().notes[id];
      if (!note || !repo || note.trashedAt !== null) throw new Error('La nota ya no está disponible.');
      const list = (note.media ?? []).filter((m) => m.id !== media.id);
      const slot = opts.replace ? list.findIndex((m) => m.id === opts.replace) : -1;
      if (opts.replace && slot < 0) throw new Error('La foto ya no está en la nota.');
      if (slot >= 0) list.splice(slot, 1, media);
      else list.splice(Math.min(list.length, Math.max(0, opts.at ?? list.length)), 0, media);
      const next = {
        ...note,
        media: list,
        updatedAt: Math.max(Date.now(), note.updatedAt + 1),
        // Re-encoding an old photo is housekeeping, not an edit: the note keeps its place.
        ...(opts.touch !== false && { editedAt: Date.now() }),
      };
      partsPending.set(id, [...(partsPending.get(id) ?? []), ...parts]);
      pending.set(id, next);
      drafts.delete(id);
      writeJournal();
      set((s) => ({ notes: { ...s.notes, [id]: next } }));
      try {
        await writePending();
      } catch (error) {
        partsPending.set(
          id,
          (partsPending.get(id) ?? []).filter((p) => p.assetId !== media.id),
        );
        const current = get().notes[id];
        if (current) patch(id, { media: opts.replace ? note.media : current.media?.filter((m) => m.id !== media.id) });
        throw error;
      }
    },

    setDoc(id, doc, text = docToText(doc)) {
      patch(id, { doc, text }, { immediate: false });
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
      // Unsaved drafts never reached storage: just drop them.
      const stored = ids.filter((id) => !drafts.has(id));
      stored.forEach((id) => deleting.add(id));
      set((s) => {
        const notes = { ...s.notes };
        ids.forEach((id) => {
          delete notes[id];
          drafts.delete(id);
        });
        return { notes };
      });
      // Edits still queued for these notes are kept until the deletion is final,
      // so undo brings back the latest version.
      stored.forEach((id) => {
        clearTimeout(deleteQueue.get(id));
        deleteQueue.set(
          id,
          setTimeout(() => commitDeletes([id]), DELETE_GRACE_MS),
        );
      });
      let undone = false;
      return () => {
        if (undone) return;
        undone = true;
        const back = original.filter((n) => deleteQueue.has(n.id));
        back.forEach((n) => {
          clearTimeout(deleteQueue.get(n.id));
          deleteQueue.delete(n.id);
          deleting.delete(n.id);
        });
        if (back.length) set((s) => ({ notes: { ...s.notes, ...Object.fromEntries(back.map((n) => [n.id, n])) } }));
      };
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
        seal: src.seal,
        stitch: src.stitch,
        paper: src.paper,
        border: src.border,
        ...copyPersonality(src),
        ...copyWriting(src),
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

    flush: () => flushNotes(),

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
      // Names are unique in storage: a repeated one would show here and be lost on reload.
      if (get().labels.some((l) => l.id !== id && l.name.toLowerCase() === name.trim().toLowerCase())) {
        useUi.getState().toast('Ya hay una etiqueta con ese nombre.');
        return;
      }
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
            n.labels.includes(id)
              ? { ...n, labels: n.labels.filter((l) => l !== id), updatedAt: Math.max(Date.now(), n.updatedAt + 1) }
              : n,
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
