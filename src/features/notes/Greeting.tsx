import { motion } from 'motion/react';
import { useMemo, type ReactNode } from 'react';
import { isReminderPending } from '@/core/reminder';
import { useSettings } from '@/features/settings/settingsStore';
import { useDaypart } from '@/features/shell/daypart';
import { fmt, t } from '@/i18n';
import { spring } from '@/ui/motion';
import { useNotes } from './notesStore';
import styles from './Greeting.module.css';

/** "Buenos días, David" plus a one-line summary of the day. */
export function Greeting({ aside }: { aside?: ReactNode }) {
  const part = useDaypart();
  const name = useSettings((s) => s.name.trim());
  const notes = useNotes((s) => s.notes);

  const summary = useMemo(() => {
    const active = Object.values(notes).filter((n) => n.trashedAt === null && !n.archived);
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    const today = Object.values(notes).filter(
      (n) => n.trashedAt === null && isReminderPending(n.reminder) && n.reminder.at <= end.getTime(),
    ).length;
    if (!active.length) return t.greeting.empty;
    const parts = [active.length === 1 ? t.greeting.oneNote : fmt(t.greeting.notes, { count: active.length })];
    if (today) parts.push(today === 1 ? t.greeting.oneReminderToday : fmt(t.greeting.remindersToday, { count: today }));
    return parts.join(' · ');
  }, [notes]);

  const words = `${t.greeting[part]}${name ? `, ${name}` : ''}`.split(' ');

  return (
    <header className={styles.greeting}>
      <h1 className={styles.title} aria-label={words.join(' ')}>
        {words.map((w, i) => (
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
      </h1>
      <div className={styles.line}>
        <motion.p
          className={styles.summary}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.35, duration: 0.5 }}
        >
          {summary}
        </motion.p>
        {aside}
      </div>
    </header>
  );
}
