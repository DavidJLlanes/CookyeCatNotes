import { motion } from 'motion/react';
import { useRef } from 'react';
import { feedback } from '@/features/sound/feedback';
import { rectOf, useUi } from '@/features/shell/uiStore';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { spring } from '@/ui/motion';
import { useNotes } from './notesStore';
import styles from './Composer.module.css';

/** Creates a note and opens the editor so it grows out of the bar or the FAB. */
export function createAndOpen(origin: Element | null, init: { labelId?: string; checklist?: boolean } = {}): void {
  const note = useNotes.getState().create({
    labels: init.labelId ? [init.labelId] : [],
    ...(init.checklist && {
      doc: {
        type: 'doc',
        content: [{ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph' }] }] }],
      },
    }),
  });
  feedback('pop');
  useUi.getState().openEditor(note.id, rectOf(origin, 24), true);
}

export function Composer({ labelId }: { labelId?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <motion.div
      ref={ref}
      className={styles.composer}
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={spring.bouncy}
    >
      <motion.button
        type="button"
        className={styles.prompt}
        whileTap={{ scale: 0.985 }}
        onClick={() => createAndOpen(ref.current, { labelId })}
      >
        {t.composer.placeholder}
      </motion.button>
      <motion.button
        type="button"
        className={styles.quick}
        aria-label={t.format.taskList}
        title={t.format.taskList}
        whileTap={{ scale: 0.88 }}
        whileHover={{ scale: 1.08 }}
        onClick={() => createAndOpen(ref.current, { labelId, checklist: true })}
      >
        <Icon name="taskList" />
      </motion.button>
    </motion.div>
  );
}
