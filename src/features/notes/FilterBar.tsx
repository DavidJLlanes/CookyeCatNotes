import { AnimatePresence, motion } from 'motion/react';
import { useId, useState, type ReactNode } from 'react';
import type { Label } from '@/core/note';
import { useSettings } from '@/features/settings/settingsStore';
import { feedback } from '@/features/sound/feedback';
import { Segmented } from '@/ui/Controls';
import { Icon } from '@/ui/icons/Icon';
import { Sheet } from '@/ui/Sheet';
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
  /** Phones: one quiet pill beside the greeting; everything lives in a sheet. */
  compact?: boolean;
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
  const options = (
    <>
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
    </>
  );
  if (p.compact) return <CompactFilters {...p} refined={refined} options={options} />;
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
            <div className={styles.panel}>{options}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The phone version: a small pill that names the active filter and opens a sheet. */
function CompactFilters<F extends string>(p: FilterBarProps<F> & { refined: boolean; options: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pill = useId();
  const current = p.filters.find(([id]) => id === p.filter);
  const filtered = p.filter !== p.filters[0]?.[0];
  return (
    <>
      <motion.button
        type="button"
        className={styles.trigger}
        aria-label="Filtrar y ordenar"
        aria-haspopup="dialog"
        data-on={filtered || p.refined || p.selecting || undefined}
        whileTap={{ scale: 0.9 }}
        transition={spring.snappy}
        onClick={() => {
          feedback('tap');
          setOpen(true);
        }}
      >
        <Icon name="sliders" size={17} />
        <AnimatePresence initial={false} mode="popLayout">
          {(filtered || p.selecting) && (
            <motion.span
              key={p.selecting ? 'sel' : p.filter}
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -6 }}
              transition={spring.snappy}
            >
              {p.selecting ? 'Selección' : current?.[1]}
            </motion.span>
          )}
        </AnimatePresence>
        {p.refined && !filtered && !p.selecting && <span className={styles.dot} />}
      </motion.button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Filtrar y ordenar">
        <div className={styles.sheet}>
          <div className={styles.group}>
            <span className={styles.caption}>Tipo</span>
            <div className={styles.tags} role="group" aria-label="Tipo de nota">
              {p.filters.map(([id, name]) => {
                const active = p.filter === id;
                return (
                  <motion.button
                    key={id}
                    type="button"
                    className={styles.tag}
                    aria-pressed={active}
                    whileTap={{ scale: 0.92 }}
                    onClick={() => {
                      feedback(active ? 'soft' : 'pick');
                      p.onFilter(id);
                    }}
                  >
                    {active && <motion.span layoutId={pill} className={styles.tagPill} transition={spring.bouncy} />}
                    <span className={styles.chipLabel}>{name}</span>
                  </motion.button>
                );
              })}
            </div>
          </div>
          <div
            className={styles.sheetOptions}
            onClickCapture={(e) => {
              // Starting a selection closes the sheet so the wall is in view.
              if ((e.target as HTMLElement).closest('.' + styles.select)) setOpen(false);
            }}
          >
            {p.options}
          </div>
        </div>
      </Sheet>
    </>
  );
}
