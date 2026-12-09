import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { useNotes } from '@/features/notes/notesStore';
import { useUi } from '@/features/shell/uiStore';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { IconButton } from '@/ui/IconButton';
import { spring } from '@/ui/motion';
import { Sheet } from '@/ui/Sheet';
import styles from './LabelPicker.module.css';

/** Create, rename and delete labels. */
export function LabelsEditor() {
  const open = useUi((s) => s.dialog === 'labels');
  const labels = useNotes((s) => s.labels);
  const { createLabel, renameLabel, deleteLabel } = useNotes.getState();
  const [draft, setDraft] = useState('');

  const add = (): void => {
    if (!draft.trim()) return;
    createLabel(draft);
    feedback('pop');
    setDraft('');
  };

  return (
    <Sheet open={open} onClose={() => useUi.getState().openDialog(null)} title={t.nav.editLabels} width={400}>
      <div className={styles.picker}>
        <div className={styles.addRow}>
          <input
            className={styles.input}
            value={draft}
            placeholder={t.labels.add}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && add()}
          />
          <IconButton icon="check" label={t.labels.add} variant="solid" disabled={!draft.trim()} onClick={add} sound={null} />
        </div>
        <ul className={styles.list}>
          <AnimatePresence initial={false}>
            {labels.map((l) => (
              <motion.li
                key={l.id}
                layout
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 40, height: 0 }}
                transition={spring.bouncy}
                className={styles.editRow}
              >
                <input
                  className={styles.inlineInput}
                  defaultValue={l.name}
                  aria-label={t.labels.rename}
                  onBlur={(e) => renameLabel(l.id, e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                />
                <IconButton
                  icon="trash"
                  label={t.labels.delete}
                  size="sm"
                  sound="trash"
                  onClick={() => {
                    const { section, setSection } = useUi.getState();
                    if (section.kind === 'label' && section.labelId === l.id) setSection({ kind: 'notes' });
                    deleteLabel(l.id);
                  }}
                />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
        {!labels.length && <p className={styles.empty}>{t.labels.empty}</p>}
      </div>
    </Sheet>
  );
}
