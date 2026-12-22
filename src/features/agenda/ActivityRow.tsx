import { memo, useRef, useState } from 'react';
import { completeAt } from '@/ui/burst';
import { addDays, nextState, type DayItem, type DayKey } from '@/core/agenda';
import { useUi } from '@/features/shell/uiStore';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { Sheet } from '@/ui/Sheet';
import { ensureAlertPermission } from '@/features/reminders/agendaAlerts';
import { activityToNote, cycleState, editActivity, moveActivity, removeActivity, setAlert, setState } from './agendaActions';
import { startDrag } from './drag';
import { AlertField, DateField, TimeField } from './pickers/Fields';
import { STATE_LABEL } from './states';
import styles from './ActivityRow.module.css';

interface ActivityRowProps {
  day: DayKey;
  item: DayItem;
}

export const ActivityRow = memo(function ActivityRow({ day, item }: ActivityRowProps) {
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.text);
  const [draftTime, setDraftTime] = useState(item.time ?? '');
  const rowRef = useRef<HTMLLIElement>(null);
  const textRef = useRef<HTMLInputElement>(null);

  const commit = (): void => {
    setEditing(false);
    if (draft.trim() !== item.text || draftTime !== (item.time ?? '')) editActivity(day, item, draft, draftTime);
  };

  const pickAlert = (v: number | undefined): void => {
    setAlert(day, item, v);
    if (v !== undefined) void ensureAlertPermission();
  };

  const openNote = (): void => {
    const r = rowRef.current?.getBoundingClientRect();
    useUi.getState().openEditor(item.noteId!, r ? { x: r.x, y: r.y, width: r.width, height: r.height, radius: 12 } : null);
  };

  return (
    <li
      ref={rowRef}
      className={styles.row}
      data-state={item.state}
      data-virtual={item.virtual || undefined}
      draggable={!editing}
      onDragStart={(e) => {
        startDrag(e.dataTransfer, { from: day, item });
        e.currentTarget.dataset.dragging = '';
      }}
      onDragEnd={(e) => delete e.currentTarget.dataset.dragging}
    >
      <button
        type="button"
        className={styles.state}
        data-state={item.state}
        aria-label={`${t.agenda.setState}: ${STATE_LABEL[item.state]}`}
        title={STATE_LABEL[item.state]}
        onClick={(event) => {
          if (nextState(item.state) === 'done') completeAt(event.currentTarget);
          cycleState(day, item);
        }}
      >
        {item.state === 'done' && <Icon name="check" size={14} strokeWidth={3} />}
      </button>

      {editing ? (
        <form
          className={styles.edit}
          onSubmit={(e) => {
            e.preventDefault();
            commit();
          }}
        >
          <TimeField
            className={styles.time}
            value={draftTime}
            showLabel={false}
            onChange={(v) => {
              setDraftTime(v);
              // The time is saved as soon as it is picked; the text stays open to finish.
              editActivity(day, item, draft || item.text, v);
              window.setTimeout(() => textRef.current?.focus({ preventScroll: true }), 0);
            }}
          />
          {draftTime && (
            <AlertField
              className={styles.time}
              value={item.alert}
              onChange={(v) => {
                pickAlert(v);
                window.setTimeout(() => textRef.current?.focus({ preventScroll: true }), 0);
              }}
            />
          )}
          <input
            ref={textRef}
            className={styles.input}
            value={draft}
            autoFocus
            onChange={(e) => setDraft(e.target.value)}
            onBlur={(e) => {
              const to = e.relatedTarget as Element | null;
              // Moving into the form or one of its pickers is not leaving the row.
              if (e.currentTarget.form?.contains(to) || to?.closest('[data-notebook-popover]')) return;
              commit();
            }}
            onKeyDown={(e) => e.key === 'Escape' && setEditing(false)}
          />
        </form>
      ) : (
        <button
          type="button"
          className={styles.body}
          onClick={() => {
            setDraft(item.text);
            setDraftTime(item.time ?? '');
            setEditing(true);
          }}
        >
          {item.time && <span className={styles.at}>{item.time}</span>}
          <span className={styles.text}>{item.text}</span>
          {item.time && item.alert !== undefined && (
            <span className={styles.bell} title={`${t.agenda.alert}: ${t.agenda.alertOptions[item.alert] ?? ''}`}>
              <Icon name="bell" size={13} strokeWidth={2.2} />
              <span className="visually-hidden">{`${t.agenda.alert}: ${t.agenda.alertOptions[item.alert] ?? ''}`}</span>
            </span>
          )}
          {item.routineId && <Icon name="repeat" size={13} strokeWidth={2.2} />}
        </button>
      )}

      {item.noteId && !editing && (
        <button type="button" className={styles.icon} aria-label={t.agenda.openNote} title={t.agenda.openNote} onClick={openNote}>
          <Icon name="note" size={17} />
        </button>
      )}
      <button type="button" className={styles.icon} aria-label={t.agenda.setState} onClick={() => setMenu(true)}>
        <Icon name="more" size={18} />
      </button>

      <Sheet open={menu} onClose={() => setMenu(false)} title={item.text} width={360}>
        <div className={styles.menu}>
          <div className={styles.states} role="radiogroup" aria-label={t.agenda.setState}>
            {(['todo', 'doing', 'done'] as const).map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={item.state === s}
                className={styles.stateOption}
                data-state={s}
                data-active={item.state === s || undefined}
                onClick={(e) => {
                  if (s === 'done' && item.state !== 'done') completeAt(e.currentTarget);
                  setState(day, item, s);
                  setMenu(false);
                }}
              >
                {STATE_LABEL[s]}
              </button>
            ))}
          </div>
          <p className={styles.group}>{t.agenda.alert}</p>
          {item.time ? (
            <AlertField className={styles.option} long value={item.alert} onChange={pickAlert} />
          ) : (
            <p className={styles.hint}>{t.agenda.alertNeedsTime}</p>
          )}
          <p className={styles.group}>{t.agenda.move}</p>
          <div className={styles.moves}>
            <button
              type="button"
              className={styles.option}
              onClick={() => {
                setMenu(false);
                moveActivity(day, item, addDays(day, 1));
              }}
            >
              {t.agenda.moveTomorrow}
            </button>
            <button
              type="button"
              className={styles.option}
              onClick={() => {
                setMenu(false);
                moveActivity(day, item, addDays(day, 7));
              }}
            >
              {t.agenda.moveNextWeek}
            </button>
            <DateField
              className={styles.option}
              value={day}
              text={t.agenda.moveTo}
              onChange={(to) => {
                setMenu(false);
                moveActivity(day, item, to);
              }}
            />
          </div>
          {item.noteId ? (
            <button type="button" className={styles.option} onClick={() => (setMenu(false), openNote())}>
              <Icon name="note" size={18} /> {t.agenda.openNote}
            </button>
          ) : (
            <button
              type="button"
              className={styles.option}
              onClick={() => {
                setMenu(false);
                activityToNote(day, item, rowRef.current);
              }}
            >
              <Icon name="note" size={18} /> {t.agenda.toNote}
            </button>
          )}
          <button
            type="button"
            className={styles.option}
            data-danger
            onClick={() => {
              setMenu(false);
              removeActivity(day, item);
            }}
          >
            <Icon name="trash" size={18} /> {item.virtual ? t.agenda.skipToday : t.agenda.remove}
          </button>
        </div>
      </Sheet>
    </li>
  );
});
