import { AnimatePresence, motion, type Variants } from 'motion/react';
import { memo, useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { addDays, addMonths, dayItems, monthStart, todayKey, type DayKey } from '@/core/agenda';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { Segmented } from '@/ui/Controls';
import { spring } from '@/ui/motion';
import { useMediaQuery } from '@/ui/useMediaQuery';
import { useReducedEffects } from '@/ui/useReducedEffects';
import { useAgendaWriting } from './useAgendaWriting';
import { DayPage } from './DayPage';
import { EventProvider, EventLauncher } from './Events';
import { MonthPage } from './MonthPage';
import { PageCurl, type PageRender } from './PageCurl';
import { BindingPicker } from '@/features/notebook/binding/BindingPicker';
import { useSettings } from '@/features/settings/settingsStore';
import { Notebook } from '@/features/notebook/Notebook';
import { SectionTabs } from '@/features/notebook/SectionTabs';
import { QuickAdd } from './QuickAdd';
import { RoutinesSheet } from './RoutinesSheet';
import { moveActivity } from './agendaActions';
import type { DragItem } from './drag';
import { dayNumber, longDate, weekdayName } from './format';
import { STATE_LABEL } from './states';
import { metaOf, useAgenda } from './useAgenda';
import { useAgendaView, type AgendaMode } from './viewStore';
import { useNotes } from '@/features/notes/notesStore';
import { useUnlocked } from '@/features/privacy/privacyStore';
import { dayNoteId } from '@/core/agenda';
import styles from './AgendaView.module.css';

/** Two pages side by side from here up; one below. */
export const SPREAD_QUERY = '(min-width: 1080px)';

/** Month ⇄ day: a soft zoom, out of the day that was tapped when there is one. (Pages turn in <PageCurl/>.) */
type Change = { dir: 1 | -1; origin?: string };

const zoomVariants: Variants = {
  enter: (c: Change) => ({ opacity: 0, scale: c.origin ? 0.72 : c.dir > 0 ? 0.965 : 1.03 }),
  center: { opacity: 1, scale: 1 },
  exit: (c: Change) => ({ opacity: 0, scale: c.dir > 0 ? 1.03 : 0.965 }),
};

const onDropOn = (day: DayKey, d: DragItem): void => moveActivity(d.from, d.item, day);

/** First written line of a day's sheet; re-renders only when that line changes. */
function PeekText({ day, className }: { day: DayKey; className?: string }) {
  const unlocked = useUnlocked();
  const line = useNotes((s) => {
    const n = s.notes[dayNoteId(day)];
    if (!n || n.trashedAt !== null) return '';
    if (n.locked && !unlocked) return t.privacy.locked;
    return n.text.trim().split('\n')[0] || (n.handwriting?.length ? 'Página manuscrita' : '');
  });
  return <span className={className}>{line || t.agenda.none}</span>;
}

const MODE_OPTIONS = [
  { value: 'month' as const, label: t.agenda.month, icon: 'calendar' as const },
  { value: 'day' as const, label: t.agenda.day, icon: 'note' as const },
];

/**
 * Its sliding pill is a shared-layout animation; re-rendering it makes Motion
 * measure the whole page. Memoised, it only renders when the mode changes, so
 * turning pages costs no layout reads at all.
 */
const ModeSwitch = memo(function ModeSwitch({ mode, onChange }: { mode: AgendaMode; onChange(m: AgendaMode): void }) {
  return <Segmented label={t.agenda.view} value={mode} options={MODE_OPTIONS} onChange={onChange} />;
});

export function AgendaView() {
  const spread = useMediaQuery(SPREAD_QUERY);
  const pages = spread ? 2 : 1;
  const mode = useAgendaView((s) => s.mode);
  const selected = useAgendaView((s) => s.selected);
  const month = useAgendaView((s) => s.month);
  const index = useAgenda();
  const [routines, setRoutines] = useState(false);
  const [change, setChange] = useState<Change>({ dir: 1 });
  const reduced = useReducedEffects();

  const turn = useCallback(
    (step: 1 | -1): void => {
      feedback('page');
      const v = useAgendaView.getState();
      if (v.mode === 'month') v.setMonth(addMonths(v.month, step * pages));
      else v.select(addDays(v.selected, step * pages));
    },
    [pages],
  );
  const prev = useCallback(() => turn(-1), [turn]);
  const next = useCallback(() => turn(1), [turn]);

  const stage = useRef<HTMLDivElement>(null);
  useAgendaWriting(stage, mode === 'day', reduced);
  const deck = useRef<HTMLDivElement>(null);
  /** Tapping a day opens it, ready to write in: the sheet grows out of the day that was tapped. */
  const openDay = useCallback((day: DayKey, from?: Element | null): void => {
    feedback('page');
    const box = deck.current?.getBoundingClientRect();
    const cell = from?.getBoundingClientRect();
    const origin =
      box && cell && box.width && box.height
        ? `${(((cell.left + cell.width / 2 - box.left) / box.width) * 100).toFixed(1)}% ${(((cell.top + cell.height / 2 - box.top) / box.height) * 100).toFixed(1)}%`
        : '50% 40%';
    setChange({ dir: 1, origin });
    useAgendaView.getState().openDay(day);
  }, []);

  const setMode = useCallback((m: AgendaMode): void => {
    feedback('page');
    setChange({ dir: m === 'day' ? 1 : -1 });
    useAgendaView.getState().setMode(m);
  }, []);

  const selectedMeta = index.pages.get(selected);
  const preview = useMemo(() => {
    const meta = metaOf(selectedMeta);
    return dayItems(meta.activities, index.routines, selected, meta.skipped);
  }, [selectedMeta, index.routines, selected]);

  const stepKey = mode === 'month' ? month : selected;
  const binding = useSettings(s => s.binding);
  const bookmark = binding.bookmark ?? todayKey();
  const bindingDay = mode === 'month' && monthStart(selected) !== month ? month : selected;
  const isToday = selected === todayKey();

  const neighbor = useCallback(
    (key: DayKey, dir: 1 | -1): DayKey => (mode === 'month' ? addMonths(key, dir * pages) : addDays(key, dir * pages)),
    [mode, pages],
  );

  /** One sheet of the agenda (two pages on a spread) for a month or a day; only the live one can be used. */
  const renderSpread = (key: DayKey, { live, first }: PageRender): ReactNode => {
    const second = spread && !first;
    return (
      <div className={styles.spread} data-spread={spread || undefined} data-mode={mode}>
        {mode === 'month' ? (
          <>
            <MonthPage
              month={key}
              selected={selected}
              filled={index.filled}
              onSelect={openDay}
              onDropOn={onDropOn}
              onPrev={prev}
              onNext={spread ? undefined : next}
            />
            {second && (
              <MonthPage month={addMonths(key, 1)} selected={selected} filled={index.filled} onSelect={openDay} onDropOn={onDropOn} onNext={next} />
            )}
          </>
        ) : (
          <>
            <DayPage day={key} meta={index.pages.get(key)} routines={index.routines} onPrev={prev} onNext={spread ? undefined : next} />
            {second && (
              <DayPage day={addDays(key, 1)} meta={index.pages.get(addDays(key, 1))} routines={index.routines} onNext={next} />
            )}
          </>
        )}

        {mode === 'month' && (
          <button
            type="button"
            className={styles.peek}
            title={`${t.agenda.openDay}: ${longDate(selected)}`}
            tabIndex={live ? undefined : -1}
            onClick={(e) => openDay(selected, e.currentTarget)}
          >
            {/* The name starts with what it does and keeps the visible words (WCAG 2.5.3). */}
            <span className="visually-hidden">{t.agenda.openDay}: </span>
            <span className={styles.peekHead}>
              <span className={styles.peekDay}>
                {weekdayName(selected)} <em>{dayNumber(selected)}</em>
              </span>
              <span className={styles.chev}>
                <Icon name="back" size={18} strokeWidth={2.4} />
              </span>
            </span>
            {preview.length > 0 ? (
              <span className={styles.peekList}>
                {preview.slice(0, 3).map((i) => (
                  <span key={i.id} className={styles.peekItem} data-state={i.state} title={STATE_LABEL[i.state]}>
                    <span className={styles.peekDot} />
                    {i.time && <span className={styles.peekTime}>{i.time}</span>}
                    <span className={styles.peekText}>{i.text}</span>
                  </span>
                ))}
                {preview.length > 3 && <span className={styles.peekMore}>+{preview.length - 3}</span>}
              </span>
            ) : (
              <PeekText day={selected} className={styles.peekEmpty} />
            )}
          </button>
        )}
      </div>
    );
  };

  return (
    <EventProvider events={index.events} day={bindingDay}>
    <div className={styles.view}>
      <div className={styles.bar}>
        <ModeSwitch mode={mode} onChange={setMode} />
        <div className={styles.actions}>
          <BindingPicker className={styles.pill} day={bindingDay} />
          <EventLauncher className={styles.pill} labelClass={styles.pillLabel} />
          <button
            type="button"
            className={styles.pill}
            disabled={isToday && (mode === 'day' || month === monthStart(selected))}
            onClick={() => {
              feedback('tap');
              useAgendaView.getState().today();
            }}
          >
            {t.agenda.today}
          </button>
          <button type="button" className={styles.pill} onClick={() => setRoutines(true)} aria-label={t.agenda.routines}>
            <Icon name="repeat" size={16} />
            <span className={styles.pillLabel} data-compact>
              {t.agenda.routines}
            </span>
            {index.routines.length > 0 && <span className={styles.badge}>{index.routines.length}</span>}
          </button>
        </div>
      </div>

      <div ref={stage} className={styles.stage}>
        <Notebook spread={spread} sideTabs={<SectionTabs />} planner={{
          day: bindingDay,
          ribbonLeft: spread && (mode === 'month' ? monthStart(bookmark) === month : bookmark === selected),
          bookmarkLabel: 'Ir al marcapáginas · ' + longDate(bookmark),
          jump: () => openDay(bookmark),
        }}>
          <div ref={deck} className={styles.deck}>
            <AnimatePresence initial={false} custom={change}>
              <motion.div
                key={mode}
                className={styles.zoom}
                custom={change}
                style={change.origin ? { transformOrigin: change.origin } : undefined}
                variants={zoomVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={spring.smooth}
              >
                <PageCurl
                  pageKey={stepKey}
                  spread={spread}
                  reduced={reduced}
                  swipeAnywhere
                  neighbor={neighbor}
                  onTurn={turn}
                  render={renderSpread}
                />
              </motion.div>
            </AnimatePresence>
          </div>
        </Notebook>
      </div>

      <RoutinesSheet open={routines} onClose={() => setRoutines(false)} routines={index.routines} />
      <QuickAdd />
    </div>
    </EventProvider>
  );
}
