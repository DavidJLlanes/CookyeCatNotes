import { DateDial } from '@/features/period/Calendar';
import { EventBands } from './Events';
import { MonthSeal } from '@/features/seals/WaxSeal';
import { memo, useId } from 'react';
import { monthGrid, todayKey, type DayKey } from '@/core/agenda';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { Flourish, Laurel } from '@/features/notebook/Ornaments';
import { dayNumber, longDate, monthTitle } from './format';
import { readDrop, hasDrop, type DragItem } from './drag';
import styles from './MonthPage.module.css';

interface MonthPageProps {
  /** Any day of the month to show. */
  month: DayKey;
  selected: DayKey;
  filled: ReadonlySet<DayKey>;
  /** The day tapped, and its cell (the day's sheet grows out of it). */
  onSelect(day: DayKey, cell: Element): void;
  onDropOn(day: DayKey, item: DragItem): void;
  onPrev?(): void;
  onNext?(): void;
}

function Chevron({ dir, onClick }: { dir: 'prev' | 'next'; onClick?(): void }) {
  if (!onClick) return <span className={styles.chevronGap} />;
  return (
    <button type="button" className={styles.chevron} aria-label={dir === 'prev' ? t.agenda.prev : t.agenda.next} onClick={onClick}>
      <span className={styles.arrow} data-dir={dir}>
        <Icon name="back" size={20} strokeWidth={2.4} />
      </span>
    </button>
  );
}

export const MonthPage = memo(function MonthPage({ month, selected, filled, onSelect, onDropOn, onPrev, onNext }: MonthPageProps) {
  const today = todayKey();
  const prefix = useId();
  return (
    <section className={styles.page} aria-label={monthTitle(month)}>
      <Laurel className={styles.laurel} />
      <header className={styles.head}>
        <Chevron dir="prev" onClick={onPrev} />
        <h2 className={styles.title}><DateDial day={month}>{monthTitle(month)}</DateDial></h2>
        <Chevron dir="next" onClick={onNext} />
      </header>
      <Flourish className={styles.flourish} />
      <div className={styles.week} aria-hidden="true">
        {t.agenda.weekdaysShort.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className={styles.grid} role="grid">
        {monthGrid(month).map((week, w) => (
          <div key={w} className={styles.row} role="row">
            {week.map((day, i) =>
              day ? (
                <button
                  key={day}
                  type="button"
                  role="gridcell"
                  className={styles.cell}
                  data-selected={day === selected || undefined}
                  data-today={day === today || undefined}
                  data-filled={filled.has(day) || undefined}
                  aria-label={longDate(day) + (filled.has(day) ? `. ${t.agenda.hasPage}` : '')}
                  aria-describedby={prefix + day + ' ' + prefix + 'events-' + day}
                  aria-selected={day === selected}
                  onClick={(e) => onSelect(day, e.currentTarget)}
                  onDragOver={(e) => {
                    if (hasDrop(e.dataTransfer)) {
                      e.preventDefault();
                      e.currentTarget.dataset.over = '';
                    }
                  }}
                  onDragLeave={(e) => delete e.currentTarget.dataset.over}
                  onDrop={(e) => {
                    delete e.currentTarget.dataset.over;
                    const item = readDrop(e.dataTransfer);
                    if (item) {
                      e.preventDefault();
                      onDropOn(day, item);
                    }
                  }}
                >
                  <EventBands id={prefix + 'events-' + day} day={day} />
                  <span className={styles.num}>{dayNumber(day)}</span>
                  <MonthSeal day={day} prefix={prefix} />
                  <span className={styles.dot} aria-hidden="true" />
                </button>
              ) : (
                <span key={`b${w}-${i}`} className={styles.cell} data-blank aria-hidden="true" />
              ),
            )}
          </div>
        ))}
      </div>
    </section>
  );
});
