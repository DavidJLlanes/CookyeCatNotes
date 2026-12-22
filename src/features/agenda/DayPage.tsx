import { Pigment } from '@/features/physical/PaperEffects';
import { DateDial } from '@/features/period/Calendar';
import { memo, useMemo, useState } from 'react';
import { dayNoteId, dayItems, todayKey, type AgendaMeta, type DayKey } from '@/core/agenda';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { Inkwell } from '@/features/notebook/Engravings';
import { AddActivity } from './AddActivity';
import { ActivityRow } from './ActivityRow';
import { DayBody } from './DayBody';
import { DayEvents } from './Events';
import { Stitch, WaxSeal } from '@/features/seals/WaxSeal';
import { AppearancePicker } from '@/features/editor/ColorPicker';
import { useNotes } from '@/features/notes/notesStore';
import { useUnlocked } from '@/features/privacy/privacyStore';
import { Sheet } from '@/ui/Sheet';
import { IconButton } from '@/ui/IconButton';
import { Flourish } from '@/features/notebook/Ornaments';
import { ensureDay, carryOver, moveActivity } from './agendaActions';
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
  const [customizing, setCustomizing] = useState<DayKey | null>(null);
  const unlocked = useUnlocked();
  const note = useNotes((s) => s.notes[dayNoteId(day)]);
  const hidden = !!note?.locked && !unlocked;
  const current = !hidden && note?.trashedAt === null ? note : undefined;
  const meta = metaOf(given);
  const items = useMemo(() => dayItems(meta.activities, routines, day, meta.skipped), [meta, routines, day]);
  const today = day === todayKey();
  const open = items.filter((i) => i.state !== 'done').length;

  return (
    <section
      className={styles.page}
      data-agenda-day={day}
      data-paper={current?.paper || undefined}
      data-note-border={current?.border || undefined}
      data-tinted={current && current.color !== 'default' || undefined}
      style={current ? { ['--day-stock' as string]: `var(--note-${current.color})` } : undefined}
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
      <Pigment color={current?.color ?? 'default'} />
      {current?.border ? <i className="note-trim" aria-hidden="true" /> : <Stitch value={current?.stitch} />}
      {!hidden && <>
        <div className={styles.appearance}>
          <WaxSeal place="day" value={current?.seal} />
          <IconButton
            icon="edit"
            label="Escribir en el diario"
            onClick={(event) => {
              const page = event.currentTarget.closest('[data-agenda-day]');
              page?.querySelector<HTMLElement>('[data-writing-scroll] [contenteditable="true"]')?.focus({ preventScroll: true });
            }}
          />
          <IconButton label="Personalizar día" icon="palette" onClick={() => setCustomizing(day)} />
        </div>
        <Sheet open={customizing === day} onClose={() => setCustomizing(null)} title="Personalizar día">
          {/* A page in the trash comes back with this change, so start from what it had (its drawing too). */}
          <AppearancePicker note={note ?? { color: 'default' }}
            save={(patch) => useNotes.getState().update(ensureDay(day).id, patch)} />
        </Sheet>
      </>}
      <header className={styles.head}>
        <Chevron dir="prev" onClick={onPrev} />
        <div className={styles.title}>
          <h2 className={styles.day}>
            <DateDial day={day}>{weekdayName(day)} <span className={styles.num}>{dayNumber(day)}</span></DateDial>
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

      <div className={styles.section} data-journal="">
        {!hidden && <DayBody key={day} day={day} note={current} />}
      </div>
    </section>
  );
});
