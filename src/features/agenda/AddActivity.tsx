import { forwardRef, useState } from 'react';
import { isTime, type DayKey, type RoutineRepeat } from '@/core/agenda';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { addActivity, addRoutine } from './agendaActions';
import styles from './AddActivity.module.css';

type Repeat = RoutineRepeat | 'none';

const REPEATS: { value: Repeat; label: string }[] = [
  { value: 'none', label: t.agenda.never },
  { value: 'daily', label: t.agenda.daily },
  { value: 'weekdays', label: t.agenda.weekdays },
  { value: 'weekly', label: t.agenda.weekly },
  { value: 'monthly', label: t.agenda.monthly },
];

/** Opens the browser's own picker for a hidden time input, where it can. */
const showPicker = (el: HTMLInputElement): void => {
  try {
    el.showPicker?.();
  } catch {
    /* not allowed here: the input still takes typing */
  }
};

interface AddActivityProps {
  day: DayKey;
  autoFocus?: boolean;
  onAdded?(): void;
}

/** One line to plan something: text, optional time, optional repetition. */
export const AddActivity = forwardRef<HTMLInputElement, AddActivityProps>(function AddActivity(
  { day, autoFocus, onAdded },
  ref,
) {
  const [text, setText] = useState('');
  const [time, setTime] = useState('');
  const [repeat, setRepeat] = useState<Repeat>('none');

  const submit = (): void => {
    const clean = text.trim();
    if (!clean) return;
    const at = isTime(time) ? time : undefined;
    feedback('pop');
    if (repeat === 'none') addActivity(day, clean, at);
    else addRoutine({ text: clean, repeat, from: day, ...(at && { time: at }) });
    setText('');
    setTime('');
    setRepeat('none');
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
        <label className={styles.chip} data-set={time ? '' : undefined} title={t.agenda.time}>
          <Icon name="clock" size={15} strokeWidth={2.1} />
          <span>{time || t.agenda.time}</span>
          <input
            type="time"
            value={time}
            aria-label={t.agenda.time}
            onClick={(e) => showPicker(e.currentTarget)}
            onChange={(e) => setTime(e.target.value)}
          />
        </label>
        <label className={styles.chip} data-set={repeat !== 'none' ? '' : undefined} title={t.agenda.repeat}>
          <Icon name="repeat" size={15} strokeWidth={2.1} />
          <span className={styles.repeatLabel}>{repeat === 'none' ? '' : REPEATS.find((r) => r.value === repeat)!.label}</span>
          <select value={repeat} aria-label={t.agenda.repeat} onChange={(e) => setRepeat(e.target.value as Repeat)}>
            {REPEATS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={styles.add} aria-label={t.agenda.add} data-ready={text.trim() ? '' : undefined}>
          <Icon name="arrowRight" size={18} strokeWidth={2.6} />
        </button>
      </div>
    </form>
  );
});
