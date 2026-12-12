import { AnimatePresence, MotionConfig } from 'motion/react';
import { NoteEditorHost } from '@/features/editor/NoteEditor';
import { LockScreen } from '@/features/lock/LockScreen';
import { useLock } from '@/features/lock/lockStore';
import { LabelsEditor } from '@/features/labels/LabelsEditor';
import { Onboarding } from '@/features/onboarding/Onboarding';
import { AgendaView } from '@/features/agenda/AgendaView';
import { useUi } from '@/features/shell/uiStore';
import { NotesView } from '@/features/notes/NotesView';
import { SettingsDialog } from '@/features/settings/SettingsDialog';
import { useSettings } from '@/features/settings/settingsStore';
import { Ambient } from '@/features/shell/Ambient';
import { Sidebar } from '@/features/shell/Sidebar';
import { Stage } from '@/features/shell/Stage';
import { Splash } from '@/features/shell/Splash';
import { TabBar } from '@/features/shell/TabBar';
import { TopBar } from '@/features/shell/TopBar';
import { useApplyTheme } from '@/features/theme/theme';
import { Toaster } from '@/ui/Toaster';
import { useAppLifecycle } from './useAppLifecycle';
import styles from './App.module.css';

export function App() {
  useApplyTheme();
  useAppLifecycle();
  const reducedMotion = useSettings((s) => s.reducedMotion);
  // While locked, the notes are not rendered at all (nothing to peek at in the DOM).
  const open = useLock((s) => s.mode === 'open');
  const section = useUi((s) => s.section.kind);

  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
      <Ambient />
      {open && (
        <>
          <Stage>
            <TopBar />
            <div className={styles.body}>
              <Sidebar />
              <main className={styles.main}>
                {/* Opacity only: a transform here would trap the board's fixed-position pieces while it runs. */}
                <div key={section === 'agenda' ? 'agenda' : 'notes'} className={styles.fade}>
                  {section === 'agenda' ? <AgendaView /> : <NotesView />}
                </div>
              </main>
            </div>
          </Stage>
          <TabBar />
          <NoteEditorHost />
          <SettingsDialog />
          <LabelsEditor />
          <Onboarding />
        </>
      )}
      <AnimatePresence>{!open && <LockScreen key="lock" />}</AnimatePresence>
      <Toaster />
      <Splash />
    </MotionConfig>
  );
}
