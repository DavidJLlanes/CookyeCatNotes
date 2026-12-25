import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useNotes } from '@/features/notes/notesStore';
import { useSettings } from '@/features/settings/settingsStore';
import { loadChosenFonts } from '@/features/theme/fonts';
import { t } from '@/i18n';
import { CookieCat } from '@/ui/brand/CookieCat';
import styles from './Splash.module.css';

const MIN_MS = 750;

/** Brief branded launch screen: the cat pops in, then the app is revealed with depth. */
export function Splash() {
  const hydrated = useNotes((s) => s.hydrated);
  const [minElapsed, setMinElapsed] = useState(false);
  useEffect(() => {
    // Wait for both the minimum time and the web fonts, so the board never
    // reflows from fallback to Fraunces/Jakarta in front of the user.
    // A 2 s cap keeps a slow font request from holding the app hostage.
    let alive = true;
    // Ask for the faces the board uses explicitly: `fonts.ready` alone resolves
    // early when nothing on the splash has requested them yet.
    const fonts = document.fonts
      ? Promise.all([
          document.fonts.load('600 1em "Fraunces Variable"', 'Ab'),
          document.fonts.load('400 1em "Plus Jakarta Sans Variable"', 'Ab'),
          document.fonts.load('600 1em "Plus Jakarta Sans Variable"', 'Ab'),
          loadChosenFonts(useSettings.getState().fonts),
        ]).then(() => document.fonts.ready)
      : Promise.resolve();
    void Promise.all([
      new Promise((r) => setTimeout(r, MIN_MS)),
      Promise.race([fonts, new Promise((r) => setTimeout(r, 2000))]),
    ]).then(() => alive && setMinElapsed(true));
    return () => {
      alive = false;
    };
  }, []);
  const visible = !(hydrated && minElapsed);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          className={styles.splash}
          data-font="original"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.06, filter: 'blur(8px)' }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        >
          <motion.div
            initial={{ scale: 0.3, opacity: 0, rotate: -20 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 16 }}
          >
            <CookieCat size={132} interactive={false} float={false} />
          </motion.div>
          <motion.span
            className={styles.name}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.18, duration: 0.4 }}
          >
            {t.app.name}
          </motion.span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
