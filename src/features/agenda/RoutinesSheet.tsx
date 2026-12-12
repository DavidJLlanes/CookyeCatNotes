import type { Routine } from '@/core/agenda';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { Sheet } from '@/ui/Sheet';
import { removeRoutine } from './agendaActions';
import { shortDate } from './format';
import type { AgendaIndex } from './useAgenda';
import styles from './RoutinesSheet.module.css';

const REPEAT_LABEL: Record<Routine['repeat'], string> = {
  daily: t.agenda.daily,
  weekdays: t.agenda.weekdays,
  weekly: t.agenda.weekly,
  monthly: t.agenda.monthly,
};

export function RoutinesSheet({ open, onClose, routines }: { open: boolean; onClose(): void; routines: AgendaIndex['routines'] }) {
  return (
    <Sheet open={open} onClose={onClose} title={t.agenda.routines} width={420}>
      <ul className={styles.list}>
        {routines.length === 0 && <li className={styles.empty}>{t.agenda.routinesEmpty}</li>}
        {routines.map(({ id, routine }) => (
          <li key={id} className={styles.item}>
            <span className={styles.icon}>
              <Icon name="repeat" size={18} />
            </span>
            <span className={styles.text}>
              <strong>{routine.text}</strong>
              <small>
                {REPEAT_LABEL[routine.repeat]}
                {routine.time ? ` · ${routine.time}` : ''} · {shortDate(routine.from)}
              </small>
            </span>
            <button type="button" className={styles.remove} aria-label={t.agenda.remove} onClick={() => removeRoutine(id)}>
              <Icon name="trash" size={18} />
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
