import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { useNotes } from '@/features/notes/notesStore';
import { feedback } from '@/features/sound/feedback';
import { fmt, t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { spring } from '@/ui/motion';
import styles from './LabelPicker.module.css';

export function LabelPicker({ noteId }: { noteId: string }) {
  const labels = useNotes((s) => s.labels);
  const selected = useNotes((s) => s.notes[noteId]?.labels ?? []);
  const { createLabel, toggleLabel } = useNotes.getState();
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();
  const filtered = labels.filter((l) => l.name.toLowerCase().includes(q));
  const canCreate = q.length > 0 && !labels.some((l) => l.name.toLowerCase() === q);

  const create = (): void => {
    const label = createLabel(query);
    toggleLabel(noteId, label.id);
    feedback('pop');
    setQuery('');
  };

  return (
    <div className={styles.picker}>
      <input
        className={styles.input}
        value={query}
        placeholder={t.labels.placeholder}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && canCreate) create();
        }}
      />
      <ul className={styles.list}>
        <AnimatePresence initial={false}>
          {canCreate && (
            <motion.li key="__create" layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring.snappy}>
              <button type="button" className={styles.row} onClick={create}>
                <Icon name="plus" size={20} />
                <span>{fmt(t.labels.create, { name: query.trim() })}</span>
              </button>
            </motion.li>
          )}
          {filtered.map((l) => {
            const on = selected.includes(l.id);
            return (
              <motion.li key={l.id} layout transition={spring.snappy}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  className={styles.row}
                  onClick={() => {
                    feedback(on ? 'soft' : 'pick');
                    toggleLabel(noteId, l.id);
                  }}
                >
                  <span className={styles.check} data-on={on || undefined}>
                    <AnimatePresence>
                      {on && (
                        <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={spring.jelly}>
                          <Icon name="check" size={14} strokeWidth={3} />
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </span>
                  <span>{l.name}</span>
                </button>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
      {!labels.length && !canCreate && <p className={styles.empty}>{t.labels.empty}</p>}
    </div>
  );
}
