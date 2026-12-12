import { useState } from 'react';
import { todayKey } from '@/core/agenda';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { Sheet } from '@/ui/Sheet';
import { noteIntoPage, noteToActivity } from './agendaActions';
import { DateField, TimeField } from './pickers/Fields';
import styles from './SendToAgenda.module.css';

/** Notes → agenda: pick a day, then plan the note as an activity or write it into that day's sheet. */
export function SendToAgenda({ noteId, open, onClose, tint }: { noteId: string; open: boolean; onClose(): void; tint?: string }) {
  const [day, setDay] = useState(todayKey());
  const [time, setTime] = useState('');
  return (
    <Sheet open={open} onClose={onClose} title={t.agenda.sendTitle} width={380} tint={tint}>
      <div className={styles.body}>
        <div className={styles.field}>
          <span>{t.agenda.day}</span>
          <DateField className={styles.pick} value={day} onChange={setDay} />
        </div>
        <div className={styles.field}>
          <span>{t.agenda.time}</span>
          <TimeField className={styles.pick} value={time} onChange={setTime} />
        </div>
        <button
          type="button"
          className={styles.option}
          onClick={() => {
            feedback('pop');
            noteToActivity(noteId, day, time || undefined);
            onClose();
          }}
        >
          <Icon name="taskList" size={20} /> {t.agenda.sendActivity}
        </button>
        <button
          type="button"
          className={styles.option}
          onClick={() => {
            feedback('pop');
            noteIntoPage(noteId, day);
            onClose();
          }}
        >
          <Icon name="calendar" size={20} /> {t.agenda.sendIntoPage}
        </button>
      </div>
    </Sheet>
  );
}
