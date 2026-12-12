import { useEffect, useState } from 'react';
import { addDays, todayKey, type DayKey } from '@/core/agenda';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { Sheet } from '@/ui/Sheet';
import { AddActivity } from './AddActivity';
import { DateField } from './pickers/Fields';
import { shortDate } from './format';
import { useAgendaView } from './viewStore';
import styles from './QuickAdd.module.css';

/** What the + of the bottom bar opens in the agenda: plan something for a day without leaving the month. */
export function QuickAdd() {
  const open = useAgendaView((s) => s.adding);
  const selected = useAgendaView((s) => s.selected);
  const [day, setDay] = useState<DayKey>(selected);
  useEffect(() => {
    if (open) setDay(selected);
  }, [open, selected]);

  const today = todayKey();
  const tomorrow = addDays(today, 1);
  const close = (): void => useAgendaView.getState().setAdding(false);
  const choices: { key: DayKey; label: string }[] = [
    { key: today, label: t.agenda.today },
    { key: tomorrow, label: t.agenda.moveTomorrow },
    ...(selected !== today && selected !== tomorrow ? [{ key: selected, label: shortDate(selected) }] : []),
  ];
  const custom = !choices.some((c) => c.key === day);

  return (
    <Sheet open={open} onClose={close} title={t.agenda.sendTitle} width={440}>
      <div className={styles.body}>
        <div className={styles.days} role="radiogroup" aria-label={t.agenda.day}>
          {choices.map((c) => (
            <button
              key={c.key}
              type="button"
              role="radio"
              aria-checked={day === c.key}
              className={styles.day}
              data-active={day === c.key || undefined}
              onClick={() => {
                feedback('tap');
                setDay(c.key);
              }}
            >
              {c.label}
            </button>
          ))}
          <DateField
            className={custom ? `${styles.day} ${styles.custom}` : styles.day}
            value={day}
            text={custom ? shortDate(day) : t.agenda.moveTo}
            onChange={(d) => {
              feedback('tap');
              setDay(d);
            }}
          />
        </div>
        <AddActivity day={day} autoFocus onAdded={close} />
        <button
          type="button"
          className={styles.open}
          onClick={() => {
            close();
            useAgendaView.getState().openDay(day);
          }}
        >
          <Icon name="edit" size={17} /> {t.agenda.openDay}
        </button>
      </div>
    </Sheet>
  );
}
