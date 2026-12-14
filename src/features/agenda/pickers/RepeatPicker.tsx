import { ALERT_OPTIONS, type RoutineRepeat } from '@/core/agenda';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import shared from '@/features/notebook/popover/shared.module.css';
import styles from './RepeatPicker.module.css';

export type Repeat = RoutineRepeat | 'none';

export const REPEATS: { value: Repeat; label: string; hint: string }[] = [
  { value: 'none', label: t.agenda.never, hint: t.agenda.neverHint },
  { value: 'daily', label: t.agenda.daily, hint: t.agenda.dailyHint },
  { value: 'weekdays', label: t.agenda.weekdays, hint: t.agenda.weekdaysHint },
  { value: 'weekly', label: t.agenda.weekly, hint: t.agenda.weeklyHint },
  { value: 'monthly', label: t.agenda.monthly, hint: t.agenda.monthlyHint },
];

/** How often an activity comes back, as a short list on the planner's paper. */
export function RepeatPicker({ value, onChange }: { value: Repeat; onChange(value: Repeat): void }) {
  return (
    <div>
      <div className={shared.head}>
        <span className={shared.kicker}>{t.agenda.repeat}</span>
      </div>
      <div className={styles.list} role="radiogroup" aria-label={t.agenda.repeat}>
        {REPEATS.map((r) => (
          <button
            key={r.value}
            type="button"
            role="radio"
            aria-checked={value === r.value}
            className={styles.option}
            data-active={value === r.value || undefined}
            onClick={() => {
              feedback('pick');
              onChange(r.value);
            }}
          >
            <span className={styles.text}>
              <span className={styles.label}>{r.label}</span>
              <span className={styles.hint}>{r.hint}</span>
            </span>
            <span className={styles.mark} aria-hidden="true">
              {value === r.value && <Icon name="check" size={14} strokeWidth={3} />}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** When to be warned before an activity: none, at the time, or some minutes before. */
export function AlertPicker({ value, onChange }: { value: number | undefined; onChange(value: number | undefined): void }) {
  const options: (number | undefined)[] = [undefined, ...ALERT_OPTIONS];
  return (
    <div>
      <div className={shared.head}>
        <span className={shared.kicker}>{t.agenda.alert}</span>
      </div>
      <div className={styles.list} role="radiogroup" aria-label={t.agenda.alert}>
        {options.map((o) => (
          <button
            key={o ?? 'none'}
            type="button"
            role="radio"
            aria-checked={value === o}
            className={styles.option}
            data-active={value === o || undefined}
            onClick={() => {
              feedback('pick');
              onChange(o);
            }}
          >
            <span className={styles.text}>
              <span className={styles.label}>{o === undefined ? t.agenda.alertNone : t.agenda.alertOptions[o]}</span>
            </span>
            <span className={styles.mark} aria-hidden="true">
              {value === o && <Icon name="check" size={14} strokeWidth={3} />}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
