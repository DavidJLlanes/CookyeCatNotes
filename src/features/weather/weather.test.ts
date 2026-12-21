import { afterEach, describe, expect, it, vi } from 'vitest';
import { describeWeather, fetchWeather, flagOf, mergePlaces, searchPlaces } from './weather';

afterEach(() => vi.unstubAllGlobals());

const p = (name: string, lat: number, lon: number, pop = 0, region?: string) => ({ name, lat, lon, pop, region });

describe('weather', () => {
  it('maps WMO codes to Spanish words and icons', () => {
    expect(describeWeather(0)).toEqual({ label: 'Despejado', kind: 'clear' });
    expect(describeWeather(3).label).toBe('Nublado');
    expect(describeWeather(63).kind).toBe('rain');
    expect(describeWeather(95).kind).toBe('storm');
  });

  it('lists places containing the text, prefix matches first, without duplicates', () => {
    const list = mergePlaces(
      'le',
      [p('León', 42.6, -5.57, 120000, 'Castilla y León'), p('Valle', 40, -3, 100)],
      [p('León', 42.61, -5.56, 3), p('Lepe', 37.25, -7.2, 2), p('Lérida', 41.6, 0.62, 3), p('Madrid', 40.4, -3.7, 3)],
    );
    expect(list.map((x) => x.name)).toEqual(['León', 'Lérida', 'Lepe', 'Valle']);
    expect(list[0]?.region).toBe('Castilla y León');
  });

  it('searches both sources and survives one failing', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('open-meteo')) return new Response('down', { status: 500 });
      return Response.json({
        features: [
          { geometry: { coordinates: [-5.57, 42.6] }, properties: { name: 'León', state: 'Castilla y León', country: 'España', countrycode: 'ES', osm_key: 'place', osm_value: 'city' } },
          { geometry: { coordinates: [-3, 40] }, properties: { name: 'Calle Lemos', osm_key: 'highway', osm_value: 'residential' } },
        ],
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const list = await searchPlaces('Le');
    expect(list).toEqual([{ name: 'León', region: 'Castilla y León', country: 'España', countryCode: 'ES', lat: 42.6, lon: -5.57 }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('reads the current temperature', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ current: { temperature_2m: -0.4, weather_code: 2, is_day: 0 } }));
    const r = await fetchWeather({ lat: 42.6, lon: -5.57 });
    expect(r).toMatchObject({ temp: 0, code: 2, isDay: false, key: '42.60,-5.57' });
  });

  it('turns country codes into flags', () => {
    expect(flagOf('ES')).toBe('🇪🇸');
    expect(flagOf()).toBe('');
  });
});
