import { t } from '@/i18n';
import { feedback } from '@/features/sound/feedback';
import { useUi } from '@/features/shell/uiStore';
import { hintExit } from '@/features/board/exitHints';
import { docToText, mergeDocs } from '@/core/note';
import { useNotes } from './notesStore';

/**
 * User-level note commands: state change + sound + toast with undo.
 * Components call these instead of the raw store so behaviour stays consistent.
 */
export const noteActions = {
  togglePin(id: string): void {
    feedback(useNotes.getState().notes[id]?.pinned ? 'pick' : 'pin');
    useNotes.getState().togglePin(id);
  },

  archive(id: string): void {
    const store = useNotes.getState();
    const wasPinned = store.notes[id]?.pinned ?? false;
    feedback('whoosh');
    hintExit(id, 'archive');
    store.setArchived(id, true);
    useUi.getState().toast(t.toast.archived, {
      label: t.toast.undo,
      run: () => {
        useNotes.getState().setArchived(id, false);
        if (wasPinned) useNotes.getState().togglePin(id);
      },
    }, undefined, 'archive');
  },

  unarchive(id: string): void {
    feedback('whoosh');
    useNotes.getState().setArchived(id, false);
    useUi.getState().toast(t.toast.unarchived, {
      label: t.toast.undo,
      run: () => useNotes.getState().setArchived(id, true),
    });
  },

  trash(id: string): void {
    const store = useNotes.getState();
    const wasPinned = store.notes[id]?.pinned ?? false;
    feedback('trash');
    hintExit(id, 'trash');
    store.trash(id);
    useUi.getState().toast(t.toast.trashed, {
      label: t.toast.undo,
      run: () => {
        useNotes.getState().restore(id);
        if (wasPinned) useNotes.getState().togglePin(id);
      },
    });
  },

  restore(id: string): void {
    feedback('pop');
    useNotes.getState().restore(id);
    useUi.getState().toast(t.toast.restored);
  },

  deleteForever(id: string): void {
    feedback('trash');
    hintExit(id, 'trash');
    const undo = useNotes.getState().deleteForever([id]);
    useUi.getState().toast(t.toast.deleted, { label: t.toast.undo, run: undo });
  },

  /** Dropping one note onto another: the target absorbs it, the source goes to the trash. */
  merge(sourceId: string, targetId: string): void {
    const store = useNotes.getState();
    const source = store.notes[sourceId];
    const target = store.notes[targetId];
    if (!source || !target || source.locked || target.locked) return;
    const before = { doc: target.doc, text: target.text, labels: target.labels, media: target.media, reminder: target.reminder };
    const doc = mergeDocs(target.doc, source.title, source.doc);
    feedback('drop');
    hintExit(sourceId, 'merge');
    store.update(targetId, {
      doc,
      text: docToText(doc),
      labels: [...new Set([...target.labels, ...source.labels])],
      // Photos, recordings and the reminder come along: the absorbed note is
      // emptied from the trash in 30 days and would take them with it.
      ...(source.media?.length && { media: [...(target.media ?? []), ...source.media] }),
      ...(!target.reminder && source.reminder && { reminder: source.reminder }),
    });
    store.trash(sourceId);
    useUi.getState().toast(t.merge.done, {
      label: t.toast.undo,
      run: () => {
        useNotes.getState().update(targetId, before);
        useNotes.getState().restore(sourceId);
      },
    });
  },

  /** Callers confirm first: this empties the whole trash (undoable for a few seconds). */
  emptyTrash(): void {
    const ids = Object.values(useNotes.getState().notes)
      .filter((n) => n.trashedAt !== null)
      .map((n) => n.id);
    if (!ids.length) return;
    feedback('trash');
    ids.forEach((id) => hintExit(id, 'trash'));
    const undo = useNotes.getState().deleteForever(ids);
    useUi.getState().toast(t.toast.trashEmptied, { label: t.toast.undo, run: undo });
  },

  /** Several notes at once (selection): exit animations that match the action. */
  hintMany(ids: string[], kind: 'trash' | 'archive'): void {
    ids.forEach((id) => hintExit(id, kind));
  },
};
