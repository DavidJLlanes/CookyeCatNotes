import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ThemePreference = 'system' | 'light' | 'dark';
export type ViewMode = 'masonry' | 'grid' | 'list' | 'timeline';
export const VIEW_MODES: readonly ViewMode[] = ['masonry', 'grid', 'list', 'timeline'];

interface SettingsState {
  theme: ThemePreference;
  view: ViewMode;
  sounds: boolean;
  haptics: boolean;
  reducedMotion: boolean;
  sidebarCollapsed: boolean;
  /** Optional first name for the greeting. */
  name: string;
  /** Cards follow the phone's tilt (gyroscope). */
  tilt: boolean;
  /** The welcome tour has been seen. */
  onboarded: boolean;
  /** Minutes away from the app before the password is asked again (0 = every time). */
  lockAfterMin: number;
}

interface SettingsActions {
  set<K extends keyof SettingsState>(key: K, value: SettingsState[K]): void;
}

export const useSettings = create<SettingsState & SettingsActions>()(
  persist(
    (set) => ({
      theme: 'system',
      view: 'masonry',
      sounds: true,
      haptics: true,
      reducedMotion: false,
      sidebarCollapsed: false,
      name: '',
      tilt: true,
      onboarded: false,
      // -1 = never: like any signed-in app, this device stays unlocked until you lock it.
      lockAfterMin: -1,
      set: (key, value) => set({ [key]: value } as Partial<SettingsState>),
    }),
    {
      name: 'ccn.settings',
      version: 2,
      // v2: remember the unlock on this device by default (David's choice).
      migrate: (old, from) => {
        const state = old as Partial<SettingsState>;
        return (from < 2 ? { ...state, lockAfterMin: -1 } : state) as SettingsState;
      },
    },
  ),
);
