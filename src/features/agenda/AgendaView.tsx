import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { addDays, addMonths, dayItems, monthStart, todayKey } from '@/core/agenda';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { Segmented } from '@/ui/Controls';
import { spring } from '@/ui/motion';
import { useMediaQuery } from '@/ui/useMediaQuery';
import { DayPage } from './DayPage';
import { MonthPage } from './MonthPage';
import { Notebook } from './Notebook';
import { RoutinesSheet } from './RoutinesSheet';
import { moveActivity } from './agendaActions';
import { dayNumber, longDate, weekdayName } from './format';
import { metaOf, useAgenda } from './useAgenda';
import { useAgendaView } from './viewStore';
import styles from './AgendaView.module.css';

/** Two pages side by side from here up; one below. */
export const SPREAD_QUERY = '(min-width: 1080px)';

export function AgendaView() {
  const spread = useMediaQuery(SPREAD_QUERY);
  const pages = spread ? 2 : 1;
  const view = useAgendaView();
  const index = useAgenda();
  const [routines, setRoutines] = useState(false);
  // Which way the page turned, so it can slide the right way.
  const [dir, setDir] = useState<1 | -1>(1);

  const { mode, selected, month } = view;
  const second = addDays(selected, 1);

  const turn = (step: 1 | -1): void => {
    feedback('soft');
    setDir(step);
    if (mode === 'month') view.setMonth(addMonths(month, step * pages));
    else view.select(addDays(selected, step * pages));
  };

  const pick = (day: string): void => {
    feedback('tap');
    view.select(day);
  };

  const items = dayItems(metaOf(index.pages.get(selected)).activities, index.routines, selected, metaOf(index.pages.get(selected)).skipped);
  const stepKey = mode === 'month' ? month : selected;

  return (
    <div className={styles.view}>
      <div className={styles.bar}>
        <Segmented
          label={t.agenda.view}
          value={mode}
          options={[
            { value: 'month', label: t.agenda.month, icon: 'calendar' },
            { value: 'day', label: t.agenda.day, icon: 'note' },
          ]}
          onChange={(m) => {
            feedback('pick');
            view.setMode(m);
          }}
        />
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.pill}
            disabled={selected === todayKey() && mode === 'day'}
            onClick={() => {
              feedback('tap');
              setDir(selected < todayKey() ? 1 : -1);
              view.today();
            }}
          >
            {t.agenda.today}
          </button>
          <button type="button" className={styles.pill} onClick={() => setRoutines(true)}>
            <Icon name="repeat" size={16} /> <span className={styles.pillLabel} data-compact>{t.agenda.routines}</span>
            {index.routines.length > 0 && <span className={styles.badge}>{index.routines.length}</span>}
          </button>
        </div>
      </div>

      <Notebook spread={spread}>
        <AnimatePresence mode="popLayout" initial={false} custom={dir}>
          <motion.div
            key={`${mode}-${stepKey}`}
            className={styles.spread}
            data-spread={spread || undefined}
            custom={dir}
            initial={{ opacity: 0, x: dir * 28 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: dir * -28 }}
            transition={spring.smooth}
          >
            {mode === 'month' ? (
              <>
                <MonthPage
                  month={month}
                  selected={selected}
                  filled={index.filled}
                  onSelect={pick}
                  onDropOn={(day, d) => moveActivity(d.from, d.item, day)}
                  onPrev={() => turn(-1)}
                  onNext={spread ? undefined : () => turn(1)}
                />
                {spread && (
                  <MonthPage
                    month={addMonths(monthStart(month), 1)}
                    selected={selected}
                    filled={index.filled}
                    onSelect={pick}
                    onDropOn={(day, d) => moveActivity(d.from, d.item, day)}
                    onNext={() => turn(1)}
                  />
                )}
              </>
            ) : (
              <>
                <DayPage day={selected} index={index} onPrev={() => turn(-1)} onNext={spread ? undefined : () => turn(1)} />
                {spread && <DayPage day={second} index={index} onNext={() => turn(1)} />}
              </>
            )}
          </motion.div>
        </AnimatePresence>

        {mode === 'month' && (
          <button
            type="button"
            className={styles.peek}
            aria-label={`${t.agenda.openDay}: ${longDate(selected)}`}
            onClick={() => {
              feedback('pick');
              view.setMode('day');
            }}
          >
            <span className={styles.peekDay}>{`${weekdayName(selected)} ${dayNumber(selected)}`}</span>
            <span className={styles.peekInfo}>
              {items.length ? `${items.filter((i) => i.state !== 'done').length}/${items.length}` : t.agenda.none}
            </span>
            <span className={styles.chev}>
              <Icon name="back" size={18} strokeWidth={2.4} />
            </span>
          </button>
        )}
      </Notebook>

      <RoutinesSheet open={routines} onClose={() => setRoutines(false)} routines={index.routines} />
    </div>
  );
}
