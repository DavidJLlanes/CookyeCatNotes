/**
 * The weather beside the greeting: places (search + reverse lookup) and the current reading.
 * Open-Meteo for forecasts and Spanish place names, Photon (OpenStreetMap) for short
 * prefixes like «Le», which Open-Meteo only matches exactly. No keys, no accounts.
 */

export interface WeatherPlace {
  name: string;
  /** Region / province, e.g. «Castilla y León». */
  region?: string;
  country?: string;
  /** ISO 3166-1 alpha-2, upper case. */
  countryCode?: string;
  lat: number;
  lon: number;
}

export interface WeatherReading {
  /** Rounded °C. */
  temp: number;
  /** WMO weather code. */
  code: number;
  isDay: boolean;
  /** When it was fetched (ms). */
  at: number;
  /** Which coordinates it belongs to (see placeKey). */
  key: string;
}

export type WeatherKind = 'clear' | 'partly' | 'cloud' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm';

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const GEOCODE = 'https://geocoding-api.open-meteo.com/v1/search';
const PHOTON = 'https://photon.komoot.io';

/** Coordinates rounded to ~1 km: readings for the same spot are reused. */
export function placeKey(p: { lat: number; lon: number }): string {
  return `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`;
}

/** Spanish wording and icon for a WMO weather code. */
export function describeWeather(code: number): { label: string; kind: WeatherKind } {
  switch (code) {
    case 0:
      return { label: 'Despejado', kind: 'clear' };
    case 1:
      return { label: 'Casi despejado', kind: 'partly' };
    case 2:
      return { label: 'Intervalos nubosos', kind: 'partly' };
    case 3:
      return { label: 'Nublado', kind: 'cloud' };
    case 45:
    case 48:
      return { label: 'Niebla', kind: 'fog' };
    case 51:
    case 53:
    case 55:
      return { label: 'Llovizna', kind: 'drizzle' };
    case 56:
    case 57:
      return { label: 'Llovizna helada', kind: 'drizzle' };
    case 61:
      return { label: 'Lluvia débil', kind: 'rain' };
    case 63:
      return { label: 'Lluvia', kind: 'rain' };
    case 65:
      return { label: 'Lluvia fuerte', kind: 'rain' };
    case 66:
    case 67:
      return { label: 'Lluvia helada', kind: 'rain' };
    case 71:
      return { label: 'Nieve débil', kind: 'snow' };
    case 73:
      return { label: 'Nieve', kind: 'snow' };
    case 75:
      return { label: 'Nieve intensa', kind: 'snow' };
    case 77:
      return { label: 'Nieve granulada', kind: 'snow' };
    case 80:
    case 81:
      return { label: 'Chubascos', kind: 'rain' };
    case 82:
      return { label: 'Chubascos fuertes', kind: 'rain' };
    case 85:
    case 86:
      return { label: 'Chubascos de nieve', kind: 'snow' };
    case 95:
      return { label: 'Tormenta', kind: 'storm' };
    case 96:
    case 99:
      return { label: 'Tormenta con granizo', kind: 'storm' };
    default:
      return { label: 'Nublado', kind: 'cloud' };
  }
}

/** A request that hangs would block every later refresh (one runs at a time): give up after this. */
const REQUEST_TIMEOUT_MS = 15_000;

/**
 * Coordinates sent to the weather services: ~1 km is plenty for a forecast or
 * a town name, and the exact spot where the device is never leaves it.
 */
const coarse = (v: number): string => v.toFixed(2);

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const timeout = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(REQUEST_TIMEOUT_MS) : undefined;
  const both = signal && timeout && typeof AbortSignal.any === 'function' ? AbortSignal.any([signal, timeout]) : (signal ?? timeout);
  const res = await fetch(url, { signal: both, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

export async function fetchWeather(p: { lat: number; lon: number }, signal?: AbortSignal): Promise<WeatherReading> {
  const q = new URLSearchParams({
    latitude: coarse(p.lat),
    longitude: coarse(p.lon),
    current: 'temperature_2m,weather_code,is_day',
    timezone: 'auto',
  });
  const data = await getJson<{ current?: { temperature_2m?: number; weather_code?: number; is_day?: number } }>(
    `${FORECAST}?${q}`,
    signal,
  );
  const c = data.current;
  if (!c || typeof c.temperature_2m !== 'number' || typeof c.weather_code !== 'number') throw new Error('sin datos');
  const temp = Math.round(c.temperature_2m);
  return {
    temp: Object.is(temp, -0) ? 0 : temp,
    code: c.weather_code,
    isDay: c.is_day !== 0,
    at: Date.now(),
    key: placeKey(p),
  };
}

/** Lower case, no accents: «Léon» and «leon» match. */
export function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

interface OpenMeteoPlace {
  name: string;
  latitude: number;
  longitude: number;
  admin1?: string;
  admin2?: string;
  country?: string;
  country_code?: string;
  population?: number;
  feature_code?: string;
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    name?: string;
    city?: string;
    county?: string;
    state?: string;
    country?: string;
    countrycode?: string;
    osm_key?: string;
    osm_value?: string;
  };
}

const PHOTON_PLACES = new Set(['city', 'town', 'village', 'municipality', 'borough', 'suburb', 'hamlet']);

async function searchOpenMeteo(query: string, signal?: AbortSignal): Promise<(WeatherPlace & { pop: number })[]> {
  const q = new URLSearchParams({ name: query, count: '20', language: 'es', format: 'json' });
  const data = await getJson<{ results?: OpenMeteoPlace[] }>(`${GEOCODE}?${q}`, signal);
  return (data.results ?? []).map((r) => ({
    name: r.name,
    region: r.admin1 ?? r.admin2,
    country: r.country,
    countryCode: r.country_code?.toUpperCase(),
    lat: r.latitude,
    lon: r.longitude,
    pop: r.population ?? 0,
  }));
}

async function searchPhoton(
  query: string,
  near: { lat: number; lon: number } | undefined,
  signal?: AbortSignal,
): Promise<(WeatherPlace & { pop: number })[]> {
  const q = new URLSearchParams({ q: query, limit: '25', osm_tag: 'place' });
  if (near) {
    q.set('lat', coarse(near.lat));
    q.set('lon', coarse(near.lon));
  }
  const data = await getJson<{ features?: PhotonFeature[] }>(`${PHOTON}/api/?${q}`, signal);
  const out: (WeatherPlace & { pop: number })[] = [];
  for (const f of data.features ?? []) {
    const p = f.properties;
    const c = f.geometry?.coordinates;
    if (!p?.name || !c || p.osm_key !== 'place' || !PHOTON_PLACES.has(p.osm_value ?? '')) continue;
    // Rank cities above towns above villages when nothing better is known.
    const rank = p.osm_value === 'city' ? 3 : p.osm_value === 'town' ? 2 : 1;
    out.push({
      name: p.name,
      region: p.state ?? p.county,
      country: p.country,
      countryCode: p.countrycode?.toUpperCase(),
      lat: c[1],
      lon: c[0],
      pop: rank,
    });
  }
  return out;
}

function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/**
 * Merges both sources: places whose name contains the text (accent-insensitive), names that
 * start with it first, then the bigger places. The same town from both sources appears once.
 */
export function mergePlaces(
  query: string,
  primary: (WeatherPlace & { pop: number })[],
  extra: (WeatherPlace & { pop: number })[],
  limit = 8,
): WeatherPlace[] {
  const needle = fold(query);
  const all: (WeatherPlace & { pop: number; source: number })[] = [];
  for (const [source, list] of [primary, extra].entries()) {
    for (const p of list) {
      if (!fold(p.name).includes(needle)) continue;
      const dup = all.some((o) => fold(o.name) === fold(p.name) && distanceKm(o, p) < 15);
      if (!dup) all.push({ ...p, source });
    }
  }
  const starts = (p: WeatherPlace): number => (fold(p.name).startsWith(needle) ? 0 : 1);
  all.sort(
    (a, b) =>
      starts(a) - starts(b) ||
      (fold(a.name) === needle ? 0 : 1) - (fold(b.name) === needle ? 0 : 1) ||
      a.source - b.source ||
      b.pop - a.pop,
  );
  return all.slice(0, limit).map(({ name, region, country, countryCode, lat, lon }) => ({
    name,
    region: region && region !== name ? region : undefined,
    country,
    countryCode,
    lat,
    lon,
  }));
}

/** Places matching what has been typed so far («Le» → León, Lérida, Lepe…). */
export async function searchPlaces(
  query: string,
  near?: { lat: number; lon: number },
  signal?: AbortSignal,
): Promise<WeatherPlace[]> {
  const text = query.trim();
  if (text.length < 2) return [];
  const [om, ph] = await Promise.allSettled([searchOpenMeteo(text, signal), searchPhoton(text, near, signal)]);
  if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
  if (om.status === 'rejected' && ph.status === 'rejected') throw om.reason;
  return mergePlaces(
    text,
    om.status === 'fulfilled' ? om.value : [],
    ph.status === 'fulfilled' ? ph.value : [],
  );
}

/** Town name for coordinates (geolocation). Falls back to null; the caller shows «Tu ubicación». */
export async function reversePlace(p: { lat: number; lon: number }, signal?: AbortSignal): Promise<WeatherPlace | null> {
  try {
    const q = new URLSearchParams({ lat: coarse(p.lat), lon: coarse(p.lon) });
    const data = await getJson<{ features?: PhotonFeature[] }>(`${PHOTON}/reverse?${q}`, signal);
    const props = data.features?.[0]?.properties;
    const name = props?.city ?? (props?.osm_key === 'place' ? props.name : undefined) ?? props?.county;
    if (!name) return null;
    return {
      name,
      region: props?.state,
      country: props?.country,
      countryCode: props?.countrycode?.toUpperCase(),
      lat: p.lat,
      lon: p.lon,
    };
  } catch {
    return null;
  }
}

/** Flag emoji from a country code («ES» → 🇪🇸). */
export function flagOf(code?: string): string {
  if (!code || !/^[A-Z]{2}$/.test(code)) return '';
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

/** The browser's position, as a promise. */
export function currentPosition(options?: PositionOptions): Promise<{ lat: number; lon: number }> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(Object.assign(new Error('unsupported'), { code: 0 }));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      (err) => reject(err),
      { enableHighAccuracy: false, maximumAge: 30 * 60_000, timeout: 12_000, ...options },
    );
  });
}

/** Has the person already allowed location? ('unknown' where the browser can't say.) */
export async function geoPermission(): Promise<PermissionState | 'unknown'> {
  try {
    const status = await navigator.permissions?.query({ name: 'geolocation' as PermissionName });
    return status?.state ?? 'unknown';
  } catch {
    return 'unknown';
  }
}
