import { es, type Messages } from './es';

export const locale = 'es-ES';
export const t: Messages = es;

/** Replaces `{key}` placeholders. */
export function fmt(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ''));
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
