import { fromKey, type DayKey } from '@/core/agenda';

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

const monthFmt = new Intl.DateTimeFormat('es', { month: 'long', year: 'numeric' });
const weekdayFmt = new Intl.DateTimeFormat('es', { weekday: 'long' });
const longFmt = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' });
const shortFmt = new Intl.DateTimeFormat('es', { weekday: 'short', day: 'numeric', month: 'short' });

/** «Diciembre 2026» */
export const monthTitle = (key: DayKey): string => cap(monthFmt.format(fromKey(key)).replace(' de ', ' '));
/** «Viernes» */
export const weekdayName = (key: DayKey): string => cap(weekdayFmt.format(fromKey(key)));
/** «Viernes 18 de diciembre» */
export const longDate = (key: DayKey): string => cap(longFmt.format(fromKey(key)));
/** «vie, 18 dic» */
export const shortDate = (key: DayKey): string => shortFmt.format(fromKey(key)).replace('.', '');
export const dayNumber = (key: DayKey): number => Number(key.slice(8));
