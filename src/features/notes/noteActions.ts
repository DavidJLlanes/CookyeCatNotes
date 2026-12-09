import { t } from '@/i18n';
import { feedback } from '@/features/sound/feedback';
import { useUi } from '@/features/shell/uiStore';
import { hintExit } from '@/features/board/exitHints';
import { useNotes } from './notesStore';

/**
 * User-level note commands: state change + sound + toast with undo.
 * Components call these instead of the raw store so behaviour stays consistent.
 */
export const noteActions = {
  togglePin(id: string): void {
    feedback('toggle');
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
    });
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
    useNotes.getState().deleteForever([id]);
    useUi.getState().toast(t.toast.deleted);
  },

  emptyTrash(): void {
    const ids = Object.values(useNotes.getState().notes)
      .filter((n) => n.trashedAt !== null)
      .map((n) => n.id);
    if (!ids.length) return;
    feedback('trash');
    useNotes.getState().deleteForever(ids);
  },
};
