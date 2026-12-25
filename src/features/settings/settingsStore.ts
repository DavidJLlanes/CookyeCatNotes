import { standardBinding, type Binding } from '@/features/notebook/binding/binding';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { FontChoices } from '@/features/theme/fonts';
import type { WeatherPlace } from '@/features/weather/weather';

export type ThemePreference = 'system' | 'light' | 'dark';
export type Accent = 'orange' | 'rose' | 'green' | 'blue' | 'violet';
export const ACCENTS: readonly Accent[] = ['orange', 'rose', 'green', 'blue', 'violet'];
export type ViewMode = 'masonry' | 'grid' | 'list' | 'timeline';
export type WeatherMode = 'off' | 'city' | 'geo';
export const VIEW_MODES: readonly ViewMode[] = ['masonry', 'grid', 'list', 'timeline'];

interface SettingsState {
  binding: Binding;
  theme: ThemePreference;
  /** Brand colour the whole app is tinted with. */
  accent: Accent;
  /** Typeface of each part of the app; a missing one keeps the original design. */
  fonts: FontChoices;
  view: ViewMode;
  sounds: boolean;
  soundVolume: number;
  haptics: boolean;
  /** iPhone: tap sounds play even with the silent switch on (pauses other apps' music). */
  silentSounds: boolean;
  reducedMotion: boolean;
  liquidGlass: boolean;
  glassTilt: boolean;
  sort: 'recent' | 'manual';
  sidebarCollapsed: boolean;
  /** Optional first name for the greeting. */
  name: string;
  /** The welcome tour has been seen. */
  onboarded: boolean;
  /** Minutes away from the app before the password is asked again (0 = every time). */
  lockAfterMin: number;
  /** The weather beside the greeting: hidden, a chosen town, or where the device is. */
  weatherMode: WeatherMode;
  /** The chosen town, or the last place the device was found in ('geo'). */
  weatherPlace: WeatherPlace | null;
}

interface SettingsActions {
  set<K extends keyof SettingsState>(key: K, value: SettingsState[K]): void;
}

export const useSettings = create<SettingsState & SettingsActions>()(
  persist(
    (set) => ({
      binding: standardBinding,
      theme: 'system',
      accent: 'orange',
      fonts: {},
      view: 'masonry',
      sounds: true,
      soundVolume: 65,
      haptics: true,
      silentSounds: false,
      reducedMotion: false,
      liquidGlass: false,
      glassTilt: false,
      sort: 'recent',
      sidebarCollapsed: false,
      name: '',
      onboarded: false,
      // -1 = never: like any signed-in app, this device stays unlocked until you lock it.
      lockAfterMin: -1,
      weatherMode: 'off',
      weatherPlace: null,
      set: (key, value) => set({ [key]: value } as Partial<SettingsState>),
    }),
    {
      name: 'ccn.settings',
      version: 7,
      migrate: (old, from) => {
        let state = old as Partial<SettingsState>;
        // v2: remember the unlock on this device by default (David's choice).
        if (from < 2) state = { ...state, lockAfterMin: -1 };
        // v4: new silentSounds flag, off (respect the iPhone's silent switch).
        if (from < 4) state = { ...state, silentSounds: false };
        // v5: the gyroscope option was removed; drop its stored value.
        if (from < 5) delete (state as { tilt?: boolean }).tilt;
        // v6: choice of accent colour.
        if (from < 6) state = { ...state, accent: 'orange' };
        // v7: weather beside the greeting, off until a place is chosen.
        if (from < 7) state = { ...state, weatherMode: 'off', weatherPlace: null };
        return state as SettingsState;
      },
    },
  ),
);
