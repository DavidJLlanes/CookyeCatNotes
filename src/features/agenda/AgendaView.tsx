import { AnimatePresence, motion, type Variants } from 'motion/react';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { addDays, addMonths, dayItems, monthStart, todayKey, type DayKey } from '@/core/agenda';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { Segmented } from '@/ui/Controls';
import { spring } from '@/ui/motion';
import { useMediaQuery } from '@/ui/useMediaQuery';
import { DayPage } from './DayPage';
import { MonthPage } from './MonthPage';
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
import { dayNoteId } from '@/core/agenda';
import styles from './AgendaView.module.css';

/** Two pages side by side from here up; one below. */
export const SPREAD_QUERY = '(min-width: 1080px)';

/** How the sheets change: sideways when turning pages, a soft zoom when switching month ↔ day. */
type Change = { kind: 'turn'; dir: 1 | -1; flip?: boolean } | { kind: 'zoom'; dir: 1 | -1; origin?: string };

/** A page turning over the rings: lifts from its outer edge and swings on the binding (single page). */
const FLIP = { duration: 0.56, ease: [0.45, 0.05, 0.3, 1] } as const;

const pageVariants: Variants = {
  enter: (c: Change) =>
    c.kind === 'turn'
      ? c.flip
        ? // Turning back: the previous page swings in on top. Turning forward: the next one waits underneath.
          c.dir < 0
          ? { opacity: 1, rotateY: -90, x: 0, zIndex: 3 }
          : { opacity: 1, rotateY: 0, x: 0, zIndex: 1 }
        : { opacity: 0, x: c.dir * 36 }
      : { opacity: 0, scale: c.origin ? 0.72 : c.dir > 0 ? 0.965 : 1.03 },
  center: (c: Change) =>
    c.kind === 'turn' && c.flip
      ? { opacity: 1, rotateY: 0, x: 0, scale: 1, transition: FLIP }
      : { opacity: 1, x: 0, rotateY: 0, scale: 1 },
  exit: (c: Change) =>
    c.kind === 'turn'
      ? c.flip
        ? c.dir > 0
          ? { rotateY: -90, zIndex: 3, transition: FLIP }
          : { opacity: 0, zIndex: 1, transition: { duration: 0.2, delay: 0.36 } }
        : { opacity: 0, x: c.dir * -36 }
      : { opacity: 0, scale: c.dir > 0 ? 1.03 : 0.965 },
};

/** The paper behind a page while it turns, so what swings is a sheet and not floating ink. */
const backingVariants: Variants = {
  enter: (c: Change) => ({ opacity: c.kind === 'turn' && c.flip && c.dir < 0 ? 1 : 0 }),
  center: { opacity: 0, transition: { delay: 0.5, duration: 0.12 } },
  exit: (c: Change) => ({ opacity: c.kind === 'turn' && c.flip && c.dir > 0 ? 1 : 0, transition: { duration: 0 } }),
};

const onDropOn = (day: DayKey, d: DragItem): void => moveActivity(d.from, d.item, day);

/** First written line of a day's sheet; re-renders only when that line changes. */
function PeekText({ day, className }: { day: DayKey; className?: string }) {
  const line = useNotes((s) => {
    const n = s.notes[dayNoteId(day)];
    return n && n.trashedAt === null ? (n.text.trim().split('\n')[0] ?? '') : '';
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
  const [change, setChange] = useState<Change>({ kind: 'turn', dir: 1 });
  const swipe = useRef<{ x: number; y: number } | null>(null);

  const turn = useCallback(
    (step: 1 | -1): void => {
      feedback('page');
      setChange({ kind: 'turn', dir: step, flip: pages === 1 });
      const v = useAgendaView.getState();
      if (v.mode === 'month') v.setMonth(addMonths(v.month, step * pages));
      else v.select(addDays(v.selected, step * pages));
    },
    [pages],
  );
  const prev = useCallback(() => turn(-1), [turn]);
  const next = useCallback(() => turn(1), [turn]);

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
    setChange({ kind: 'zoom', dir: 1, origin });
    useAgendaView.getState().openDay(day);
  }, []);

  const setMode = useCallback((m: AgendaMode): void => {
    feedback('page');
    setChange({ kind: 'zoom', dir: m === 'day' ? 1 : -1 });
    useAgendaView.getState().setMode(m);
  }, []);

  const selectedMeta = index.pages.get(selected);
  const preview = useMemo(() => {
    const meta = metaOf(selectedMeta);
    return dayItems(meta.activities, index.routines, selected, meta.skipped);
  }, [selectedMeta, index.routines, selected]);

  const stepKey = mode === 'month' ? month : selected;
  const second = addDays(selected, 1);
  const isToday = selected === todayKey();

  return (
    <div className={styles.view}>
      <div className={styles.bar}>
        <ModeSwitch mode={mode} onChange={setMode} />
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.pill}
            disabled={isToday && (mode === 'day' || month === monthStart(selected))}
            onClick={() => {
              feedback('tap');
              setChange({ kind: 'turn', dir: selected < todayKey() ? 1 : -1 });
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

      <div
        className={styles.stage}
        onPointerDown={(e) => {
          swipe.current = mode === 'month' && e.pointerType === 'touch' ? { x: e.clientX, y: e.clientY } : null;
        }}
        onPointerUp={(e) => {
          const s = swipe.current;
          swipe.current = null;
          if (!s) return;
          const dx = e.clientX - s.x;
          const dy = e.clientY - s.y;
          if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.8) turn(dx < 0 ? 1 : -1);
        }}
        onPointerCancel={() => (swipe.current = null)}
      >
        <Notebook spread={spread} sideTabs={<SectionTabs />}>
          <div ref={deck} className={styles.deck}>
          <AnimatePresence initial={false} custom={change}>
            <motion.div
              key={`${mode}-${stepKey}`}
              className={styles.spread}
              data-spread={spread || undefined}
              data-mode={mode}
              custom={change}
              style={
                change.kind === 'zoom' && change.origin
                  ? { transformOrigin: change.origin }
                  : // A single page always hinges on the rings at its left: the page leaving keeps
                    // the style it was last drawn with, so it must already be set before any turn.
                    !spread
                    ? { transformOrigin: '0% 50%' }
                    : undefined
              }
              variants={pageVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={spring.smooth}
            >
              {!spread && <motion.span className={styles.backing} variants={backingVariants} custom={change} aria-hidden="true" />}
              {mode === 'month' ? (
                <>
                  <MonthPage
                    month={month}
                    selected={selected}
                    filled={index.filled}
                    onSelect={openDay}
                    onDropOn={onDropOn}
                    onPrev={prev}
                    onNext={spread ? undefined : next}
                  />
                  {spread && (
                    <MonthPage
                      month={addMonths(month, 1)}
                      selected={selected}
                      filled={index.filled}
                      onSelect={openDay}
                      onDropOn={onDropOn}
                      onNext={next}
                    />
                  )}
                </>
              ) : (
                <>
                  <DayPage
                    day={selected}
                    meta={selectedMeta}
                    routines={index.routines}
                    onPrev={prev}
                    onNext={spread ? undefined : next}
                  />
                  {spread && <DayPage day={second} meta={index.pages.get(second)} routines={index.routines} onNext={next} />}
                </>
              )}

              {mode === 'month' && (
                <button
                  type="button"
                  className={styles.peek}
                  title={`${t.agenda.openDay}: ${longDate(selected)}`}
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
            </motion.div>
          </AnimatePresence>
          </div>
        </Notebook>
      </div>

      <RoutinesSheet open={routines} onClose={() => setRoutines(false)} routines={index.routines} />
      <QuickAdd />
    </div>
  );
}
