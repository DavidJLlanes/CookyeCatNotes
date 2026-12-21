import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const rewards = [
  { days: 0, name: 'Sin accesorio' },
  { days: 3, name: 'Pajarita' },
  { days: 7, name: 'Medallón' },
  { days: 14, name: 'Corona' },
] as const;

export const costumes = ['Automático', 'Sin disfraz', 'Navidad', 'Halloween', 'Verano'] as const;
type Costume = typeof costumes[number];
export function seasonal(month: number, choice: Costume) {
  if (choice !== 'Automático') return choice;
  if (month === 12) return 'Navidad';
  if (month === 10) return 'Halloween';
  return month >= 6 && month <= 8 ? 'Verano' : 'Sin disfraz';
}

interface Pet {
  quiet: boolean;
  costume: Costume;
  accessory: number;
  days: number;
  last: string;
  celebrated: string;
  visit(day: string): void;
}
export const usePet = create<Pet>()(persist((set, get) => ({
  quiet: false, costume: 'Automático', accessory: 0, days: 0, last: '', celebrated: '',
  visit(day) {
    const { last, days, quiet } = get();
    if (!quiet && day > last) set({ last: day, days: days + 1 });
  },
}), { name: 'ccn.pet' }));

export interface Progress { day: string; done: number; total: number }
export function finished(prev: Progress, next: Progress, celebrated: string) {
  return prev.day === next.day && prev.done < prev.total && next.done > prev.done &&
    next.done === next.total && celebrated !== next.day;
}

export function moodFor(hour: number, done: number, total: number) {
  if (done > 0 && done === total) return 'Orgulloso';
  if (hour < 7 || hour >= 22) return 'Soñoliento';
  if (done) return 'Contento';
  return hour < 12 ? 'Curioso' : 'Juguetón';
}
