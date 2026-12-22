import { isDayKey, todayKey } from '@/core/agenda';

export const months = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
export const pad = (n: number) => String(n).padStart(2, '0');

export function parts(value: string) {
  const valid = isDayKey(value) ? value : todayKey();
  return { year: Number(valid.slice(0,4)), month: Number(valid.slice(5,7)), day: Number(valid.slice(8)) };
}

export function changeDate(value: string, field: 'day' | 'month' | 'year', next: number) {
  const date = parts(value);
  date[field] = next;
  const { year, month, day } = date;
  const last = new Date(year, month, 0).getDate();
  return [year, pad(month), pad(Math.min(day, last))].join('-');
}
