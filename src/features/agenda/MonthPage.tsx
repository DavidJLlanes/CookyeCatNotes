import { memo } from 'react';
import { monthGrid, todayKey, type DayKey } from '@/core/agenda';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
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

/** Laurel wreath, as printed above a title. */
export function Laurel({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 36" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
        <path d="M32 33C20 31 12 22 11 8M32 33c12-2 20-11 21-25" />
      </g>
      <g fill="currentColor">
        {[0, 1, 2, 3, 4].map((i) => {
          const t = 0.18 + i * 0.17;
          const x = 11 + (32 - 11) * t * t;
          const y = 8 + 25 * t;
          const r = -60 + i * 14;
          return (
            <g key={i}>
              <ellipse cx={x - 3} cy={y} rx="4.2" ry="1.7" transform={`rotate(${r} ${x - 3} ${y})`} />
              <ellipse cx={x + 2.5} cy={y - 2.5} rx="4" ry="1.6" transform={`rotate(${r + 70} ${x + 2.5} ${y - 2.5})`} />
              <ellipse cx={64 - x + 3} cy={y} rx="4.2" ry="1.7" transform={`rotate(${-r} ${64 - x + 3} ${y})`} />
              <ellipse cx={64 - x - 2.5} cy={y - 2.5} rx="4" ry="1.6" transform={`rotate(${-r - 70} ${64 - x - 2.5} ${y - 2.5})`} />
            </g>
          );
        })}
      </g>
    </svg>
  );
}

/** A printer's rule with a small flourish in the middle. */
export function Flourish({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 160 12" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="0.9" strokeLinecap="round">
        <path d="M4 6h56M100 6h56" />
        <path d="M80 6c-4-5-10-5-12 0 2 4 6 3 7 0M80 6c4-5 10-5 12 0-2 4-6 3-7 0M80 6c-3 3-8 3-14 0M80 6c3 3 8 3 14 0" />
      </g>
      <circle cx="80" cy="6" r="1.4" fill="currentColor" />
      <circle cx="62" cy="6" r="0.9" fill="currentColor" />
      <circle cx="98" cy="6" r="0.9" fill="currentColor" />
    </svg>
  );
}

export const MonthPage = memo(function MonthPage({ month, selected, filled, onSelect, onDropOn, onPrev, onNext }: MonthPageProps) {
  const today = todayKey();
  return (
    <section className={styles.page} aria-label={monthTitle(month)}>
      <Laurel className={styles.laurel} />
      <header className={styles.head}>
        <Chevron dir="prev" onClick={onPrev} />
        <h2 className={styles.title}>{monthTitle(month)}</h2>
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
                  <span className={styles.num}>{dayNumber(day)}</span>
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
