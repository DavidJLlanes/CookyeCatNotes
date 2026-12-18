import { AgendaView } from '@/features/agenda/AgendaView';
import { NotesView } from '@/features/notes/NotesView';
import { inNotebook, useUi } from '@/features/shell/uiStore';
import { ShoppingView } from '@/features/shopping/ShoppingView';
import { useEffect } from 'react';
import styles from './App.module.css';

/**
 * The main area: one view per kind of section. Notes, reminders, archive,
 * trash and labels share the notes view; the planner sections have their own.
 * A new section only adds a line here.
 */
export function SectionView() {
  const kind = useUi((s) => s.section.kind);
  const view = kind === 'agenda' ? 'agenda' : kind === 'shopping' ? 'shopping' : 'notes';
  const still = useUi((s) => inNotebook(s.previous) && inNotebook(s.section.kind));
  // The planner fits the phone's screen: the page itself mustn't scroll or bounce.
  useEffect(() => {
    if (view === 'notes') return;
    document.documentElement.dataset.fit = '';
    return () => {
      delete document.documentElement.dataset.fit;
    };
  }, [view]);
  return (
    // Opacity only: a transform here would trap the board's fixed-position pieces while it runs.
    <div key={view} className={styles.fade} data-still={still || undefined}>
      {view === 'agenda' ? <AgendaView /> : view === 'shopping' ? <ShoppingView /> : <NotesView />}
    </div>
  );
}
