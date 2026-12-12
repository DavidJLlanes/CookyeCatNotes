import { es, type Messages } from './es';

export const locale = 'es-ES';
export const t: Messages = es;

/** Replaces `{key}` placeholders. */
export function fmt(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ''));
}

/** "Cada día", "Cada 3 semanas", "Cada 2 años"; '' when it doesn't repeat. */
export function describeRepeat(repeat: keyof typeof es.reminder.repeatRules, every = 1): string {
  if (repeat === 'none') return '';
  const n = Number.isInteger(every) && every > 1 ? every : 1;
  return n === 1 ? es.reminder.repeatRules[repeat] : `${es.reminder.every} ${n} ${es.reminder.unitMany[repeat]}`;
}

const timeFmt = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' });
const fullFmt = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });

/** Human, relative-when-close formatting for reminder chips: "Hoy, 18:00", "Mañana, 9:00", "lun, 15 dic, 9:00". */
export function formatWhen(at: number, now = Date.now()): string {
  const d = new Date(at);
  const today = new Date(now);
  const dayDiff = Math.round(
    (new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() -
      new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) /
      86_400_000,
  );
  const time = timeFmt.format(d);
  if (dayDiff === 0) return `Hoy, ${time}`;
  if (dayDiff === 1) return `Mañana, ${time}`;
  if (dayDiff === -1) return `Ayer, ${time}`;
  return `${dayFmt.format(d)}, ${time}`;
}

export const formatFull = (at: number): string => fullFmt.format(at);

const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
const shortDate = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' });

/** "ahora", "hace 5 min", "hace 3 h", "ayer", "hace 4 días", "12 dic". */
export function formatRelative(at: number, now = Date.now()): string {
  const s = Math.round((at - now) / 1000);
  const a = Math.abs(s);
  if (a < 45) return 'ahora';
  if (a < 3600) return rtf.format(Math.round(s / 60), 'minute');
  if (a < 86_400) return rtf.format(Math.round(s / 3600), 'hour');
  if (a < 7 * 86_400) return rtf.format(Math.round(s / 86_400), 'day');
  return shortDate.format(at);
}
