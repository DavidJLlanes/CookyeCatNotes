import { AnimatePresence, motion } from 'motion/react';
import { NOTE_COLORS, type NoteColor } from '@/core/note';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { spring } from '@/ui/motion';
import styles from './ColorPicker.module.css';

interface ColorPickerProps {
  value: NoteColor;
  onChange(color: NoteColor): void;
}

export function ColorPicker({ value, onChange }: ColorPickerProps) {
  return (
    <>
      <div className={styles.grid} role="radiogroup" aria-label={t.note.color}>
        {NOTE_COLORS.map((c, i) => (
          <motion.button
            key={c}
            type="button"
            role="radio"
            aria-checked={c === value}
            aria-label={t.colors[c]}
            title={t.colors[c]}
            className={styles.swatch}
            data-color={c}
            style={{ ['--swatch' as string]: `var(--note-${c})` }}
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ ...spring.jelly, delay: i * 0.018 }}
            whileHover={{ scale: 1.1, y: -2 }}
            whileTap={{ scale: 0.86 }}
            onClick={() => {
              feedback('pick');
              onChange(c);
            }}
          >
            {c === 'default' && <Icon name="noColor" size={20} className={styles.noColor} />}
            <AnimatePresence>
              {c === value && (
                <motion.span
                  className={styles.check}
                  initial={{ scale: 0, rotate: -40 }}
                  animate={{ scale: 1, rotate: 0 }}
                  exit={{ scale: 0 }}
                  transition={spring.jelly}
                >
                  <Icon name="check" size={16} strokeWidth={3} />
                </motion.span>
              )}
            </AnimatePresence>
          </motion.button>
        ))}
      </div>
      <p className={styles.name} aria-live="polite">
        <span className={styles.nameDot} style={{ ['--swatch' as string]: `var(--note-${value})` }} />
        {t.colors[value]}
      </p>
    </>
  );
}
