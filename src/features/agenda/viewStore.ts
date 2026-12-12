import { create } from 'zustand';
import { monthStart, todayKey, type DayKey } from '@/core/agenda';

export type AgendaMode = 'month' | 'day';

interface AgendaViewState {
  mode: AgendaMode;
  /** The day being looked at; the first sheet in day mode. */
  selected: DayKey;
  /** First month shown in month mode. */
  month: DayKey;
  /** The quick-add sheet opened from the + of the bottom bar. */
  adding: boolean;
  select(day: DayKey): void;
  /** Opens a day's sheet to write in it. */
  openDay(day: DayKey): void;
  setMode(mode: AgendaMode): void;
  setMonth(month: DayKey): void;
  setAdding(adding: boolean): void;
  /** Back to today. */
  today(): void;
}

const start = todayKey();

/** Where the agenda was left, so leaving for a note and coming back finds the same page. */
export const useAgendaView = create<AgendaViewState>()((set) => ({
  mode: 'month',
  selected: start,
  month: monthStart(start),
  adding: false,
  select: (selected) => set({ selected }),
  openDay: (selected) => set({ selected, mode: 'day' }),
  setMode: (mode) => set((s) => ({ mode, month: mode === 'month' ? monthStart(s.selected) : s.month })),
  setMonth: (month) => set({ month: monthStart(month) }),
  setAdding: (adding) => set({ adding }),
  today: () => {
    const now = todayKey();
    set({ selected: now, month: monthStart(now) });
  },
}));
