import { PocketWatch } from '@/features/period/PocketWatch';
import { Wheels } from '@/features/period/Calendar';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { MAX_EVERY, REPEAT_RULES, type Reminder, type RepeatRule } from '@/core/note';
import { nextOccurrence, normalizeEvery, reminderPresets } from '@/core/reminder';
import { feedback } from '@/features/sound/feedback';
import { fmt, formatWhen, t } from '@/i18n';
import { Button, Segmented } from '@/ui/Controls';
import { SheetActions } from '@/ui/Sheet';
import { Icon } from '@/ui/icons/Icon';
import { spring } from '@/ui/motion';
import { NotificationGate } from './NotificationGate';
import styles from './ReminderPicker.module.css';

interface ReminderPickerProps {
  value: Reminder | null;
  onSave(reminder: Reminder | null): void;
}

const pad = (n: number): string => String(n).padStart(2, '0');
const toDateInput = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTimeInput = (d: Date): string => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

export function ReminderPicker({ value, onSave }: ReminderPickerProps) {
  const initial = new Date(value?.at ?? Date.now() + 60 * 60 * 1000);
  if (!value) initial.setMinutes(0, 0, 0);
  const [date, setDate] = useState(toDateInput(initial));
  const [time, setTime] = useState(toTimeInput(initial));
  const [repeat, setRepeat] = useState<RepeatRule>(value?.repeat ?? 'none');
  const [every, setEvery] = useState(normalizeEvery(value?.every));

  const at = new Date(`${date}T${time}`).getTime();
  const valid = Number.isFinite(at) && at > Date.now();
  const presets = reminderPresets(new Date());

  const save = (when: number): void => {
    feedback('chime');
    // `every` is only stored when it says something: 1 is what older devices assume.
    onSave({ at: when, repeat, ...(repeat !== 'none' && every > 1 ? { every } : {}), firedAt: null });
  };

  return (
    <div className={styles.picker}>
      <NotificationGate />

      <div className={styles.presets}>
        {presets.map((p, i) => (
          <motion.button
            key={p.key}
            type="button"
            className={styles.preset}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...spring.bouncy, delay: 0.04 * i }}
            whileTap={{ scale: 0.96 }}
            onClick={() => save(p.at)}
          >
            <span className={styles.presetLabel}>{t.reminder[p.key as 'tomorrow']}</span>
            <span className={styles.presetWhen}>{formatWhen(p.at)}</span>
          </motion.button>
        ))}
      </div>

      <PocketWatch time={time} />
      <details>
        <summary style={{ cursor: 'pointer', paddingBlock: 8 }}>Calendario perpetuo</summary>
        <Wheels value={date} change={setDate} />
      </details>
      <div className={styles.custom}>
        <label className={styles.field}>
          <Icon name="calendar" size={18} />
          <span className="visually-hidden">{t.reminder.date}</span>
          <input type="date" value={date} min={toDateInput(new Date())} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className={styles.field}>
          <Icon name="clock" size={18} />
          <span className="visually-hidden">{t.reminder.time}</span>
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
        <RepeatField repeat={repeat} every={every} from={valid ? at : null} onRepeat={setRepeat} onEvery={setEvery} />
        {!valid && <p className={styles.error}>{t.reminder.past}</p>}
      </div>

      <SheetActions>
        {value && (
          <Button variant="ghost" icon="trash" onClick={() => onSave(null)}>
            {t.reminder.remove}
          </Button>
        )}
        <Button variant="primary" icon="bell" disabled={!valid} onClick={() => save(at)}>
          {t.reminder.save}
        </Button>
      </SheetActions>
    </div>
  );
}

/**
 * "Repetir": a unit (no, days, weeks, months, years) and, once one is chosen,
 * "Cada [−] N [+] semanas" with the next time it will ring after the first.
 */
function RepeatField({
  repeat,
  every,
  from,
  onRepeat,
  onEvery,
}: {
  repeat: RepeatRule;
  every: number;
  from: number | null;
  onRepeat(repeat: RepeatRule): void;
  onEvery(every: number): void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const step = (delta: number): void => {
    const next = Math.min(MAX_EVERY, Math.max(1, every + delta));
    if (next === every) return;
    feedback('pick');
    setDraft(null);
    onEvery(next);
  };
  const unit = every === 1 ? t.reminder.unitOne[repeat] : t.reminder.unitMany[repeat];
  const then = from !== null && repeat !== 'none' ? nextOccurrence(from, repeat, every) : null;

  return (
    <div className={styles.repeat}>
      <div className={styles.repeatHead}>
        <Icon name="repeat" size={18} />
        <span>{t.reminder.repeat}</span>
      </div>
      <div className={styles.units}>
        <Segmented
          label={t.reminder.repeat}
          value={repeat}
          onChange={(r) => onRepeat(r)}
          options={REPEAT_RULES.map((r) => ({ value: r, label: t.reminder.repeatUnits[r] }))}
        />
      </div>
      <AnimatePresence initial={false}>
        {repeat !== 'none' && (
          <motion.div
            key="every"
            className={styles.everyWrap}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={spring.smooth}
          >
            <div className={styles.every}>
              <span className={styles.everyWord}>{t.reminder.every}</span>
              <div className={styles.stepper}>
                <motion.button
                  type="button"
                  className={styles.stepBtn}
                  aria-label={t.reminder.fewer}
                  disabled={every <= 1}
                  whileTap={{ scale: 0.88 }}
                  transition={spring.snappy}
                  onClick={() => step(-1)}
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                    <path d="M6 12h12" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                  </svg>
                </motion.button>
                <input
                  className={styles.count}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={3}
                  aria-label={fmt(t.reminder.everyLabel, { unit: t.reminder.unitMany[repeat] })}
                  value={draft ?? String(every)}
                  onChange={(e) => {
                    const text = e.target.value.replace(/\D/g, '').slice(0, 3);
                    setDraft(text);
                    const n = Number(text);
                    if (n >= 1) onEvery(Math.min(MAX_EVERY, n));
                  }}
                  onBlur={() => setDraft(null)}
                  onFocus={(e) => e.currentTarget.select()}
                />
                <motion.button
                  type="button"
                  className={styles.stepBtn}
                  aria-label={t.reminder.more}
                  disabled={every >= MAX_EVERY}
                  whileTap={{ scale: 0.88 }}
                  transition={spring.snappy}
                  onClick={() => step(1)}
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                    <path d="M6 12h12M12 6v12" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                  </svg>
                </motion.button>
              </div>
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={unit}
                  className={styles.unit}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={spring.snappy}
                >
                  {unit}
                </motion.span>
              </AnimatePresence>
            </div>
            {then !== null && <p className={styles.then}>{fmt(t.reminder.thenAt, { when: formatWhen(then) })}</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
