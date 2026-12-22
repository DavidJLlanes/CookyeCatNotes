import type { DayKey } from '@/core/agenda';

export const leathers = {
  cognac: ['Coñac', '#803f21'],
  burgundy: ['Burdeos', '#661c2d'],
  forest: ['Verde inglés', '#153f35'],
  navy: ['Azul marino', '#182f50'],
  black: ['Negro', '#191819'],
} as const;

// Recolour the hardware alone, retaining the original highlights and relief.
export const metals = {
  brass: ['Latón antiguo', '#c59a54', 'brightness(1)'],
  copper: ['Cobre', '#c17a56', 'hue-rotate(-22deg) saturate(1.18)'],
  silver: ['Plata envejecida', '#b9b8b2', 'grayscale(.94) contrast(1.12)'],
  bronze: ['Bronce', '#8e693e', 'saturate(.74) brightness(.77) contrast(1.12)'],
} as const;

export const dividers = ['agenda','shopping','reminders','notes'] as const;
export type Divider = typeof dividers[number];
export function dividerOrder(order?: Divider[]) {
  return Array.from(new Set([...(Array.isArray(order) ? order : []), ...dividers]))
    .filter((id): id is Divider => dividers.includes(id));
}

export interface Binding {
  tilt?: boolean;
  order?: Divider[];
  leather: keyof typeof leathers;
  metal: keyof typeof metals;
  initials: string | null;
  startClosed: boolean;
  bookmark: DayKey | null;
  ribbon: boolean;
}

export const standardBinding: Binding = {
  leather: 'cognac', metal: 'brass', initials: null, startClosed: false, bookmark: null, ribbon: true,
};

export function monogram(name: string, custom: string | null) {
  const letters = custom ?? name.trim().split(/\s+/).map(word => word[0]).join('');
  return Array.from(letters.toLocaleUpperCase('es').replace(/[^\p{L}\p{N}]/gu, '')).slice(0, 4).join('');
}

// UTC day indices keep the two blocks complementary across DST and leap years.
export function pageDepth(day: DayKey) {
  const year = Number(day.slice(0, 4));
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year, 11, 31);
  const progress = (Date.parse(day) - start) / (end - start);
  const left = 1.5 + 6 * progress;
  return { left, right: 9 - left };
}
