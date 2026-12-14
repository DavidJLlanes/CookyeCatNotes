import { forwardRef, useState } from 'react';
import { isTime, type DayKey } from '@/core/agenda';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { addActivity, addRoutine } from './agendaActions';
import { ensureAlertPermission } from '@/features/reminders/agendaAlerts';
import { AlertField, RepeatField, TimeField } from './pickers/Fields';
import type { Repeat } from './pickers/RepeatPicker';
import styles from './AddActivity.module.css';

interface AddActivityProps {
  day: DayKey;
  autoFocus?: boolean;
  onAdded?(): void;
}

/** One line to plan something: text, optional time (and a notification before it), optional repetition. */
export const AddActivity = forwardRef<HTMLInputElement, AddActivityProps>(function AddActivity(
  { day, autoFocus, onAdded },
  ref,
) {
  const [text, setText] = useState('');
  const [time, setTime] = useState('');
  const [repeat, setRepeat] = useState<Repeat>('none');
  const [alert, setAlert] = useState<number | undefined>(undefined);

  const submit = (): void => {
    const clean = text.trim();
    if (!clean) return;
    const at = isTime(time) ? time : undefined;
    feedback('pop');
    const warn = at && alert !== undefined ? { alert } : {};
    if (repeat === 'none') addActivity(day, clean, at, warn);
    else addRoutine({ text: clean, repeat, from: day, ...(at && { time: at }), ...warn });
    setText('');
    setTime('');
    setRepeat('none');
    setAlert(undefined);
    onAdded?.();
  };

  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className={styles.line}>
        <span className={styles.bullet} aria-hidden="true" />
        <input
          ref={ref}
          className={styles.text}
          value={text}
          autoFocus={autoFocus}
          placeholder={t.agenda.addPlaceholder}
          enterKeyHint="done"
          aria-label={t.agenda.addPlaceholder}
          onChange={(e) => setText(e.target.value)}
        />
        <TimeField className={styles.chip} value={time} onChange={setTime} />
        {isTime(time) && (
          <AlertField
            className={styles.chip}
            value={alert}
            onChange={(v) => {
              setAlert(v);
              // Asked right on the tap: iPhone only shows the permission prompt from a gesture.
              if (v !== undefined) void ensureAlertPermission();
            }}
          />
        )}
        <RepeatField className={styles.chip} value={repeat} onChange={setRepeat} />
        <button type="submit" className={styles.add} aria-label={t.agenda.add} data-ready={text.trim() ? '' : undefined}>
          <Icon name="arrowRight" size={18} strokeWidth={2.6} />
        </button>
      </div>
    </form>
  );
});
