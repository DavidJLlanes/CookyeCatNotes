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
  /** iPhone: tap sounds play even with the silent switch on (pauses other apps' music). */
  silentSounds: boolean;
  reducedMotion: boolean;
  sort: 'recent' | 'manual';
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
      silentSounds: false,
      reducedMotion: false,
      sort: 'recent',
      sidebarCollapsed: false,
      name: '',
      // Off by default: re-lighting every card on each gyroscope tick costs
      // frames on phones, and smoothness comes first.
      tilt: false,
      onboarded: false,
      // -1 = never: like any signed-in app, this device stays unlocked until you lock it.
      lockAfterMin: -1,
      set: (key, value) => set({ [key]: value } as Partial<SettingsState>),
    }),
    {
      name: 'ccn.settings',
      version: 4,
      migrate: (old, from) => {
        let state = old as Partial<SettingsState>;
        // v2: remember the unlock on this device by default (David's choice).
        if (from < 2) state = { ...state, lockAfterMin: -1 };
        // v3: gyroscope parallax off; it made the whole UI lag on iPhone.
        if (from < 3) state = { ...state, tilt: false };
        // v4: new silentSounds flag, off (respect the iPhone's silent switch).
        if (from < 4) state = { ...state, silentSounds: false };
        return state as SettingsState;
      },
    },
  ),
);
