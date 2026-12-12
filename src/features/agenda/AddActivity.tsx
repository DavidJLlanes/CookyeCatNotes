import { useState } from 'react';
import { isTime, type DayKey, type RoutineRepeat } from '@/core/agenda';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { addActivity, addRoutine } from './agendaActions';
import styles from './AddActivity.module.css';

const REPEATS: { value: RoutineRepeat | 'none'; label: string }[] = [
  { value: 'none', label: t.agenda.never },
  { value: 'daily', label: t.agenda.daily },
  { value: 'weekdays', label: t.agenda.weekdays },
  { value: 'weekly', label: t.agenda.weekly },
  { value: 'monthly', label: t.agenda.monthly },
];

/** One line to plan something: text, optional time, optional repetition. */
export function AddActivity({ day }: { day: DayKey }) {
  const [text, setText] = useState('');
  const [time, setTime] = useState('');
  const [repeat, setRepeat] = useState<RoutineRepeat | 'none'>('none');

  const submit = (): void => {
    const clean = text.trim();
    if (!clean) return;
    const at = isTime(time) ? time : undefined;
    feedback('pop');
    if (repeat === 'none') addActivity(day, clean, at);
    else addRoutine({ text: clean, repeat, from: day, ...(at && { time: at }) });
    setText('');
    setRepeat('none');
    setTime('');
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
        <input
          className={styles.text}
          value={text}
          placeholder={t.agenda.addPlaceholder}
          enterKeyHint="done"
          aria-label={t.agenda.addPlaceholder}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className={styles.add} aria-label={t.agenda.add} disabled={!text.trim()}>
          <Icon name="plus" size={20} strokeWidth={2.4} />
        </button>
      </div>
      <div className={styles.options}>
        <label className={styles.chip} data-set={time ? '' : undefined}>
          <Icon name="clock" size={15} />
          <input type="time" value={time} aria-label={t.agenda.time} onChange={(e) => setTime(e.target.value)} />
        </label>
        <label className={styles.chip} data-set={repeat !== 'none' ? '' : undefined}>
          <Icon name="repeat" size={15} />
          <select value={repeat} aria-label={t.agenda.repeat} onChange={(e) => setRepeat(e.target.value as RoutineRepeat | 'none')}>
            {REPEATS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </form>
  );
}
