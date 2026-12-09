import { motion } from 'motion/react';
import { useState } from 'react';
import { REPEAT_RULES, type Reminder, type RepeatRule } from '@/core/note';
import { reminderPresets } from '@/core/reminder';
import { feedback } from '@/features/sound/feedback';
import { formatWhen, t } from '@/i18n';
import { Button } from '@/ui/Controls';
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

  const at = new Date(`${date}T${time}`).getTime();
  const valid = Number.isFinite(at) && at > Date.now();
  const presets = reminderPresets(new Date());

  const save = (when: number): void => {
    feedback('chime');
    onSave({ at: when, repeat, firedAt: null });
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
        <label className={styles.field}>
          <Icon name="repeat" size={18} />
          <span className="visually-hidden">{t.reminder.repeat}</span>
          <select value={repeat} onChange={(e) => setRepeat(e.target.value as RepeatRule)}>
            {REPEAT_RULES.map((r) => (
              <option key={r} value={r}>
                {t.reminder.repeatRules[r]}
              </option>
            ))}
          </select>
        </label>
        {!valid && <p className={styles.error}>{t.reminder.past}</p>}
      </div>

      <div className={styles.footer}>
        {value && (
          <Button variant="ghost" icon="trash" onClick={() => onSave(null)}>
            {t.reminder.remove}
          </Button>
        )}
        <span className={styles.spacer} />
        <Button variant="primary" icon="bell" disabled={!valid} onClick={() => save(at)}>
          {t.reminder.save}
        </Button>
      </div>
    </div>
  );
}
