import { AnimatePresence, motion } from 'motion/react';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { pressScale, spring } from '@/ui/motion';
import { switchTheme, useResolvedTheme } from './theme';
import styles from './ThemeToggle.module.css';

/** Sun/moon button: the glyph spins and morphs, the page reveals the new theme in a circle. */
export function ThemeToggle() {
  const theme = useResolvedTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <motion.button
      type="button"
      className={styles.toggle}
      aria-label={next === 'dark' ? t.theme.toDark : t.theme.toLight}
      title={next === 'dark' ? t.theme.toDark : t.theme.toLight}
      whileTap={{ scale: pressScale }}
      whileHover={{ scale: 1.06 }}
      transition={spring.snappy}
      onClick={(e) => {
        feedback('toggle');
        const r = e.currentTarget.getBoundingClientRect();
        switchTheme(next, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
      }}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={theme}
          className={styles.glyph}
          data-theme={theme}
          initial={{ rotate: -120, scale: 0.2, opacity: 0 }}
          animate={{ rotate: 0, scale: 1, opacity: 1 }}
          exit={{ rotate: 120, scale: 0.2, opacity: 0 }}
          transition={spring.jelly}
        >
          <Icon name={theme === 'dark' ? 'moon' : 'sun'} size={22} />
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}
