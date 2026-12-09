import { AnimatePresence, motion } from 'motion/react';
import { useId, useState } from 'react';
import type { Label } from '@/core/note';
import { useSettings } from '@/features/settings/settingsStore';
import { feedback } from '@/features/sound/feedback';
import { Segmented } from '@/ui/Controls';
import { Icon } from '@/ui/icons/Icon';
import { spring } from '@/ui/motion';
import styles from './FilterBar.module.css';

export interface FilterBarProps<F extends string> {
  filters: readonly (readonly [F, string])[];
  filter: F;
  onFilter: (f: F) => void;
  labels: Label[];
  labelId: string;
  onLabel: (id: string) => void;
  selecting: boolean;
  onToggleSelect: () => void;
}

/**
 * The wall's filters: one row of glass chips with a sliding pill, plus a
 * round button that unfolds the rarer options (label, order, selection).
 */
export function FilterBar<F extends string>(p: FilterBarProps<F>) {
  const [open, setOpen] = useState(false);
  const sort = useSettings((s) => s.sort);
  const pill = useId();
  const refined = !!p.labelId || sort !== 'recent';
  return (
    <div className={styles.root}>
      <div className={styles.row}>
        <div className={styles.chips} role="group" aria-label="Tipo de nota">
          {p.filters.map(([id, name]) => {
            const active = p.filter === id;
            return (
              <motion.button
                key={id}
                type="button"
                className={styles.chip}
                aria-pressed={active}
                whileTap={{ scale: 0.92 }}
                transition={spring.snappy}
                onClick={() => {
                  feedback(active ? 'soft' : 'pick');
                  p.onFilter(id);
                }}
              >
                {active && <motion.span layoutId={pill} className={styles.pill} transition={spring.bouncy} />}
                <span className={styles.chipLabel}>{name}</span>
              </motion.button>
            );
          })}
        </div>
        <motion.button
          type="button"
          className={styles.more}
          aria-label="Más filtros"
          aria-expanded={open}
          data-on={open || refined || undefined}
          whileTap={{ scale: 0.86 }}
          transition={spring.snappy}
          onClick={() => {
            feedback('tap');
            setOpen(!open);
          }}
        >
          <motion.span animate={{ rotate: open ? 90 : 0 }} transition={spring.jelly} style={{ display: 'grid' }}>
            <Icon name="sliders" size={20} />
          </motion.span>
          {refined && !open && <span className={styles.dot} />}
        </motion.button>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="panel"
            className={styles.panelClip}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={spring.smooth}
          >
            <div className={styles.panel}>
              {p.labels.length > 0 && (
                <div className={styles.group}>
                  <span className={styles.caption}>Etiqueta</span>
                  <div className={styles.tags}>
                    {[{ id: '', name: 'Todas' }, ...p.labels].map((l) => (
                      <motion.button
                        key={l.id || 'all'}
                        type="button"
                        className={styles.tag}
                        aria-pressed={p.labelId === l.id}
                        whileTap={{ scale: 0.92 }}
                        onClick={() => {
                          feedback('pick');
                          p.onLabel(l.id);
                        }}
                      >
                        {l.id && <Icon name="label" size={15} />}
                        {l.name}
                      </motion.button>
                    ))}
                  </div>
                </div>
              )}
              <div className={styles.group}>
                <span className={styles.caption}>Orden</span>
                <Segmented
                  label="Ordenar notas"
                  value={sort}
                  onChange={(v) => useSettings.getState().set('sort', v)}
                  options={[
                    { value: 'recent', label: 'Recientes' },
                    { value: 'manual', label: 'Personal' },
                  ]}
                />
              </div>
              <motion.button
                type="button"
                className={styles.select}
                aria-pressed={p.selecting}
                whileTap={{ scale: 0.95 }}
                onClick={() => {
                  feedback('tap');
                  p.onToggleSelect();
                  setOpen(false);
                }}
              >
                <Icon name="selectNotes" size={19} />
                {p.selecting ? 'Terminar selección' : 'Seleccionar notas'}
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
