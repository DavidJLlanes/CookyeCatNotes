import { CatShow } from '@/features/pet/CatShow';
import { Companion } from '@/features/pet/Companion';
import { NoteEditorHost } from '@/features/editor/NoteEditor';
import { LabelsEditor } from '@/features/labels/LabelsEditor';
import { Onboarding } from '@/features/onboarding/Onboarding';
import { SettingsDialog } from '@/features/settings/SettingsDialog';
import { Sidebar } from '@/features/shell/Sidebar';
import { Stage } from '@/features/shell/Stage';
import { TabBar } from '@/features/shell/TabBar';
import { TopBar } from '@/features/shell/TopBar';
import { OfflineBanner } from '@/features/sync/OfflineBanner';
import { CommandPalette } from '@/features/palette/CommandPalette';
import { SectionView } from './SectionView';
import styles from './App.module.css';

/**
 * Everything shown once the notes are open. It is its own chunk so the lock
 * screen paints from a small bundle; App starts loading it at once, so it is
 * ready (from the service worker cache) by the time the password is typed.
 */
export default function OpenApp() {
  return (
    <>
      <Stage>
        <TopBar />
        <div className={styles.body}>
          <Sidebar />
          <main className={styles.main}>
            <SectionView />
          </main>
        </div>
      </Stage>
      <TabBar />
      <Companion />
      <CatShow />
      <NoteEditorHost />
      <SettingsDialog />
      <LabelsEditor />
      <Onboarding />
      <OfflineBanner />
      <CommandPalette />
    </>
  );
}
