import type { ActivityState } from '@/core/agenda';
import { t } from '@/i18n';

export const STATE_LABEL: Record<ActivityState, string> = {
  todo: t.agenda.todo,
  doing: t.agenda.doing,
  done: t.agenda.done,
};
