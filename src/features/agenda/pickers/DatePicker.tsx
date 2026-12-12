import { useState } from 'react';
import { addDays, addMonths, monthGrid, monthStart, todayKey, type DayKey } from '@/core/agenda';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { dayNumber, monthTitle, shortDate } from '../format';
import shared from '@/features/notebook/popover/shared.module.css';
import styles from './DatePicker.module.css';

/** A small month of the planner to pick a day, with Hoy / Mañana / En una semana. */
export function DatePicker({ value, onPick }: { value: DayKey; onPick(day: DayKey): void }) {
  const [month, setMonth] = useState(monthStart(value || todayKey()));
  const today = todayKey();
  const quick: { label: string; day: DayKey }[] = [
    { label: t.agenda.today, day: today },
    { label: t.agenda.moveTomorrow, day: addDays(today, 1) },
    { label: t.agenda.moveNextWeek, day: addDays(today, 7) },
  ];
  const pick = (day: DayKey): void => {
    feedback('pick');
    onPick(day);
  };

  return (
    <div>
      <div className={shared.head}>
        <span className={shared.kicker}>{t.agenda.day}</span>
        <span className={shared.big}>{value ? shortDate(value) : '—'}</span>
      </div>
      <div className={shared.chips}>
        {quick.map((q) => (
          <button key={q.label} type="button" className={shared.chip} data-active={value === q.day || undefined} onClick={() => pick(q.day)}>
            {q.label}
          </button>
        ))}
      </div>
      <div className={styles.nav}>
        <button type="button" className={styles.arrow} aria-label={t.agenda.prev} onClick={() => setMonth(addMonths(month, -1))}>
          <Icon name="back" size={18} strokeWidth={2.4} />
        </button>
        <span className={styles.title}>{monthTitle(month)}</span>
        <button type="button" className={styles.arrow} data-dir="next" aria-label={t.agenda.next} onClick={() => setMonth(addMonths(month, 1))}>
          <Icon name="back" size={18} strokeWidth={2.4} />
        </button>
      </div>
      <div className={styles.week} aria-hidden="true">
        {t.agenda.weekdaysShort.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className={styles.grid} role="grid">
        {monthGrid(month)
          .flat()
          .map((d, i) =>
            d ? (
              <button
                key={d}
                type="button"
                role="gridcell"
                aria-selected={d === value}
                className={styles.day}
                data-selected={d === value || undefined}
                data-today={d === today || undefined}
                onClick={() => pick(d)}
              >
                {dayNumber(d)}
              </button>
            ) : (
              <span key={`b${i}`} />
            ),
          )}
      </div>
    </div>
  );
}
