import { useEffect } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useSettings } from '@/features/settings/settingsStore';
import {
  currentPosition,
  fetchWeather,
  geoPermission,
  placeKey,
  reversePlace,
  type WeatherPlace,
  type WeatherReading,
} from './weather';

/** A reading younger than this is shown without asking again. */
const FRESH_MS = 20 * 60_000;
/** An older reading is still better than nothing while offline… up to this age. */
const STALE_MS = 3 * 60 * 60_000;
/** Moving further than this (geolocation) renames the place. */
const MOVED_DEG = 0.05;

interface WeatherState {
  reading: WeatherReading | null;
}

export const useWeatherStore = create<WeatherState>()(
  persist(() => ({ reading: null as WeatherReading | null }), { name: 'ccn.weather', version: 1 }),
);

let inflight: Promise<void> | null = null;

/** Where to read the weather for right now (geolocation refreshes quietly when already allowed). */
async function resolvePlace(): Promise<WeatherPlace | null> {
  const { weatherMode, weatherPlace } = useSettings.getState();
  if (weatherMode === 'off') return null;
  if (weatherMode === 'city') return weatherPlace;
  // 'geo': never prompt on load; only refresh the position if it's already allowed.
  if ((await geoPermission()) !== 'granted') return weatherPlace;
  try {
    const pos = await currentPosition();
    const last = useSettings.getState().weatherPlace;
    if (last && Math.abs(last.lat - pos.lat) < MOVED_DEG && Math.abs(last.lon - pos.lon) < MOVED_DEG) return last;
    const named = (await reversePlace(pos)) ?? { name: '', ...pos };
    if (useSettings.getState().weatherMode === 'geo') useSettings.getState().set('weatherPlace', named);
    return named;
  } catch {
    return weatherPlace;
  }
}

/** Fetches a new reading when the current one is old or belongs to another place. */
export function refreshWeather(force = false): Promise<void> {
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const place = await resolvePlace();
      if (!place) return;
      const { reading } = useWeatherStore.getState();
      if (!force && reading && reading.key === placeKey(place) && Date.now() - reading.at < FRESH_MS) return;
      const next = await fetchWeather(place);
      // The place may have changed while fetching.
      const now = useSettings.getState();
      if (now.weatherMode === 'off' || !now.weatherPlace || placeKey(now.weatherPlace) !== next.key) return;
      useWeatherStore.setState({ reading: next });
    } catch {
      // Offline or the service is down: keep what we had.
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** The reading to show for the chosen place, or null. Keeps itself fresh while the app is open. */
export function useWeather(): { reading: WeatherReading; place: WeatherPlace } | null {
  const mode = useSettings((s) => s.weatherMode);
  const place = useSettings((s) => s.weatherPlace);
  const reading = useWeatherStore((s) => s.reading);
  const key = place ? placeKey(place) : '';

  useEffect(() => {
    if (mode === 'off') return;
    void refreshWeather();
    const tick = (): void => {
      if (document.visibilityState === 'visible') void refreshWeather();
    };
    const id = window.setInterval(tick, 10 * 60_000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('online', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('online', tick);
    };
  }, [mode, key]);

  if (mode === 'off' || !place || !reading || reading.key !== key) return null;
  if (Date.now() - reading.at > STALE_MS) return null;
  return { reading, place };
}
