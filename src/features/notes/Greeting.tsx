import { motion } from 'motion/react';
import { useMemo, type ReactNode } from 'react';
import { isListedNote } from '@/core/note';
import { isReminderPending } from '@/core/reminder';
import { useSettings } from '@/features/settings/settingsStore';
import { useDaypart } from '@/features/shell/daypart';
import { useUi } from '@/features/shell/uiStore';
import { feedback } from '@/features/sound/feedback';
import { fmt, t } from '@/i18n';
import { WeatherBadge } from '@/features/weather/WeatherBadge';
import { Icon } from '@/ui/icons/Icon';
import { spring } from '@/ui/motion';
import { useWallNotes } from './useWallNotes';
import styles from './Greeting.module.css';

/** "Buenos días, David" plus a one-line summary of the day. */
export function Greeting({ aside }: { aside?: ReactNode }) {
  const part = useDaypart();
  const name = useSettings((s) => s.name.trim());
  const notes = useWallNotes();

  const { countText, todayText, todayCount } = useMemo(() => {
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    const endAt = end.getTime();
    let activeCount = 0;
    let today = 0;
    for (const n of Object.values(notes)) {
      if (n.trashedAt !== null || !isListedNote(n)) continue;
      if (!n.archived) activeCount++;
      if (isReminderPending(n.reminder) && n.reminder.at <= endAt) today++;
    }
    const active = { length: activeCount };
    if (!active.length) {
      return {
        countText: t.greeting.empty,
        todayText: today
          ? today === 1
            ? t.greeting.oneReminderToday
            : fmt(t.greeting.remindersToday, { count: today })
          : '',
        todayCount: today,
      };
    }
    return {
      countText: active.length === 1 ? t.greeting.oneNote : fmt(t.greeting.notes, { count: active.length }),
      todayText: today
        ? today === 1
          ? t.greeting.oneReminderToday
          : fmt(t.greeting.remindersToday, { count: today })
        : '',
      todayCount: today,
    };
  }, [notes]);

  const salutationWords = `${t.greeting[part]}${name ? ',' : ''}`.split(' ');
  const fullLabel = `${t.greeting[part]}${name ? `, ${name}` : ''}`;

  return (
    <header className={styles.greeting}>
      <div className={styles.top}>
        <h1 className={styles.title} aria-label={fullLabel}>
          {salutationWords.map((w, i) => (
            <motion.span
              key={`${w}-${i}`}
              className={styles.word}
              initial={{ opacity: 0, y: 18, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ ...spring.smooth, delay: 0.08 + i * 0.07 }}
            >
              {w}
            </motion.span>
          ))}
          {name && (
            <motion.em
              className={`${styles.word} ${styles.name}`}
              initial={{ opacity: 0, y: 18, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'none' }}
              transition={{ ...spring.smooth, delay: 0.08 + salutationWords.length * 0.07 }}
            >
              {name}
            </motion.em>
          )}
        </h1>
        <div className={styles.weather}>
          <WeatherBadge />
        </div>
      </div>
      <div className={styles.line}>
        <motion.div
          className={styles.metaRow}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.35, duration: 0.5 }}
        >
          <p className={styles.summary}>{countText}</p>
          {todayCount > 0 && (
            <button
              type="button"
              className={styles.todayPill}
              onClick={() => {
                feedback('pick');
                useUi.getState().setSection({ kind: 'reminders' });
              }}
            >
              <span className={styles.todayDot} aria-hidden="true" />
              <Icon name="bell" size={13} strokeWidth={2.2} />
              <span>{todayText}</span>
            </button>
          )}
        </motion.div>
        {aside}
      </div>
    </header>
  );
}
