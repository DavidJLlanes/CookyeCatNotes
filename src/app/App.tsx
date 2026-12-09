import { AnimatePresence, MotionConfig } from 'motion/react';
import { NoteEditorHost } from '@/features/editor/NoteEditor';
import { LockScreen } from '@/features/lock/LockScreen';
import { useLock } from '@/features/lock/lockStore';
import { LabelsEditor } from '@/features/labels/LabelsEditor';
import { Onboarding } from '@/features/onboarding/Onboarding';
import { NotesView } from '@/features/notes/NotesView';
import { SettingsDialog } from '@/features/settings/SettingsDialog';
import { useSettings } from '@/features/settings/settingsStore';
import { Ambient } from '@/features/shell/Ambient';
import { useUi } from '@/features/shell/uiStore';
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
  // The wall takes its room back the moment the editor starts closing, so it settles while the panel lands.
  const editing = useUi((s) => !!s.editor && !s.editor.leaving);
  const reducedMotion = useSettings((s) => s.reducedMotion);
  // While locked, the notes are not rendered at all (nothing to peek at in the DOM).
  const open = useLock((s) => s.mode === 'open');

  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
      <Ambient />
      {open && (
        <>
          <Stage>
            <TopBar />
            <div className={styles.body} data-editing={editing || undefined}>
              <Sidebar />
              <main className={styles.main}>
                <NotesView />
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
