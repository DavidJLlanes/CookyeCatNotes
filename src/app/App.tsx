import { AnimatePresence, MotionConfig } from 'motion/react';
import { lazy, Suspense } from 'react';
import { LockScreen } from '@/features/lock/LockScreen';
import { useLock } from '@/features/lock/lockStore';
import { useSettings } from '@/features/settings/settingsStore';
import { Ambient } from '@/features/shell/Ambient';
import { Splash } from '@/features/shell/Splash';
import { GlassEffects } from '@/features/theme/GlassEffects';
import { useApplyTheme } from '@/features/theme/theme';
import { Toaster } from '@/ui/Toaster';
import { useAppLifecycle } from './useAppLifecycle';

// Requested right away (not on unlock): it downloads while the lock screen is up.
const loadOpenApp = () => import('./OpenApp');
const openAppReady = loadOpenApp();
const OpenApp = lazy(() => openAppReady.catch(loadOpenApp));

export function App() {
  useApplyTheme();
  useAppLifecycle();
  const reducedMotion = useSettings((s) => s.reducedMotion);
  // While locked, the notes are not rendered at all (nothing to peek at in the DOM).
  const open = useLock((s) => s.mode === 'open');

  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
      <GlassEffects />
      <Ambient />
      {open && (
        <Suspense fallback={null}>
          <OpenApp />
        </Suspense>
      )}
      <AnimatePresence>{!open && <LockScreen key="lock" />}</AnimatePresence>
      <Toaster />
      <Splash />
    </MotionConfig>
  );
}
