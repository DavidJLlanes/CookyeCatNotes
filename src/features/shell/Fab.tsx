import { motion } from 'motion/react';
import { useRef } from 'react';
import { createAndOpen } from '@/features/notes/Composer';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { spring } from '@/ui/motion';
import { useUi } from './uiStore';
import styles from './Fab.module.css';

/** Floating create button (phones). A glossy 3D cookie-orange orb. */
export function Fab() {
  const ref = useRef<HTMLButtonElement>(null);
  const section = useUi((s) => s.section);
  if (section.kind !== 'notes' && section.kind !== 'label') return null;
  return (
    <motion.button
      ref={ref}
      type="button"
      className={styles.fab}
      aria-label={t.composer.newNote}
      initial={{ scale: 0, rotate: -90 }}
      animate={{ scale: 1, rotate: 0 }}
      whileTap={{ scale: 0.86, rotate: 90 }}
      transition={spring.jelly}
      onClick={() => createAndOpen(ref.current, { labelId: section.kind === 'label' ? section.labelId : undefined })}
    >
      <span className={styles.shine} />
      <Icon name="plus" size={30} strokeWidth={2.6} />
    </motion.button>
  );
}
