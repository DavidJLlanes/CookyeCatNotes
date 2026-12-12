import { create } from 'zustand';
import { monthStart, todayKey, type DayKey } from '@/core/agenda';

export type AgendaMode = 'month' | 'day';

interface AgendaViewState {
  mode: AgendaMode;
  /** The day being looked at; the first sheet in day mode. */
  selected: DayKey;
  /** First month shown in month mode. */
  month: DayKey;
  select(day: DayKey): void;
  setMode(mode: AgendaMode): void;
  setMonth(month: DayKey): void;
  /** Back to today, on a fresh page. */
  today(): void;
}

const start = todayKey();

/** Where the agenda was left, so leaving for a note and coming back finds the same page. */
export const useAgendaView = create<AgendaViewState>()((set) => ({
  mode: 'month',
  selected: start,
  month: monthStart(start),
  select: (selected) => set({ selected }),
  setMode: (mode) => set((s) => ({ mode, month: mode === 'month' ? monthStart(s.selected) : s.month })),
  setMonth: (month) => set({ month: monthStart(month) }),
  today: () => {
    const now = todayKey();
    set({ selected: now, month: monthStart(now) });
  },
}));
