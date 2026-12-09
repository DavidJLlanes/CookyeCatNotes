import { MotionConfig } from 'motion/react';
import { NoteEditorHost } from '@/features/editor/NoteEditor';
import { LabelsEditor } from '@/features/labels/LabelsEditor';
import { NotesView } from '@/features/notes/NotesView';
import { SettingsDialog } from '@/features/settings/SettingsDialog';
import { useSettings } from '@/features/settings/settingsStore';
import { Ambient } from '@/features/shell/Ambient';
import { Sidebar } from '@/features/shell/Sidebar';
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

  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
      <Ambient />
      <TopBar />
      <div className={styles.body}>
        <Sidebar />
        <main className={styles.main}>
          <NotesView />
        </main>
      </div>
      <TabBar />
      <NoteEditorHost />
      <SettingsDialog />
      <LabelsEditor />
      <Toaster />
      <Splash />
    </MotionConfig>
  );
}
