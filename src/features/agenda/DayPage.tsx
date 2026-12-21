import { memo, useMemo } from 'react';
import { dayItems, todayKey, type AgendaMeta, type DayKey } from '@/core/agenda';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { Inkwell } from '@/features/notebook/Engravings';
import { AddActivity } from './AddActivity';
import { ActivityRow } from './ActivityRow';
import { DayBody } from './DayBody';
import { DayEvents } from './Events';
import { DaySeal } from '@/features/seals/WaxSeal';
import { Flourish } from '@/features/notebook/Ornaments';
import { carryOver, moveActivity } from './agendaActions';
import { readDrop, hasDrop } from './drag';
import { dayNumber, longDate, weekdayName } from './format';
import type { AgendaIndex } from './useAgenda';
import { metaOf } from './useAgenda';
import styles from './DayPage.module.css';

interface DayPageProps {
  day: DayKey;
  meta: AgendaMeta | undefined;
  routines: AgendaIndex['routines'];
  onPrev?(): void;
  onNext?(): void;
}

function Chevron({ dir, onClick }: { dir: 'prev' | 'next'; onClick?(): void }) {
  if (!onClick) return <span className={styles.gap} />;
  return (
    <button type="button" className={styles.chevron} aria-label={dir === 'prev' ? t.agenda.prev : t.agenda.next} onClick={onClick}>
      <span className={styles.arrow} data-dir={dir}>
        <Icon name="back" size={20} strokeWidth={2.4} />
      </span>
    </button>
  );
}

/** One sheet: the day's activities (schedule, states, routines) and its written page. */
export const DayPage = memo(function DayPage({ day, meta: given, routines, onPrev, onNext }: DayPageProps) {
  const meta = metaOf(given);
  const items = useMemo(() => dayItems(meta.activities, routines, day, meta.skipped), [meta, routines, day]);
  const today = day === todayKey();
  const open = items.filter((i) => i.state !== 'done').length;

  return (
    <section
      className={styles.page}
      aria-label={longDate(day)}
      onDragOver={(e) => {
        if (hasDrop(e.dataTransfer)) {
          e.preventDefault();
          e.currentTarget.dataset.over = '';
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) delete e.currentTarget.dataset.over;
      }}
      onDrop={(e) => {
        delete e.currentTarget.dataset.over;
        const drop = readDrop(e.dataTransfer);
        if (drop) {
          e.preventDefault();
          moveActivity(drop.from, drop.item, day);
        }
      }}
    >
      <DaySeal day={day} />
      <header className={styles.head}>
        <Chevron dir="prev" onClick={onPrev} />
        <div className={styles.title}>
          <h2 className={styles.day}>
            {weekdayName(day)} <span className={styles.num}>{dayNumber(day)}</span>
          </h2>
          <Flourish className={styles.flourish} />
          <p className={styles.date}>
            {longDate(day).split(' ').slice(2).join(' ')}
            {today && <span className={styles.today}>{t.agenda.today}</span>}
          </p>
        </div>
        <Chevron dir="next" onClick={onNext} />
      </header>
      <DayEvents day={day} />

      <div className={styles.section}>
        <h3 className={styles.label}>
          {t.agenda.activities}
          {open > 0 && <span className={styles.count}>{open}</span>}
          {items.length > 0 && (
            <button type="button" className={styles.carry} onClick={() => carryOver(day, items)} title={t.agenda.carry}>
              <Icon name="arrowRight" size={14} strokeWidth={2.4} /> {t.agenda.carryShort}
            </button>
          )}
        </h3>
        {items.length > 0 ? (
          <ul className={styles.list}>
            {items.map((item) => (
              <ActivityRow key={item.id} day={day} item={item} />
            ))}
          </ul>
        ) : (
          <div className={styles.none}>
            <Inkwell className={styles.engraving} />
            <p>{t.agenda.emptyDayHint}</p>
          </div>
        )}
        <AddActivity day={day} />
      </div>

      <div className={styles.section}>
        <DayBody key={day} day={day} />
      </div>
    </section>
  );
});
