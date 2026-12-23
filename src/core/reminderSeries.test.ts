import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Reminder } from './note';
import { afterFired, nextOccurrence, postpone, seriesNext } from './reminder';
// @ts-expect-error plain JS module
import { collectDue } from '../../server/src/schedule.js';

/** These rules depend on the local calendar: check them where David lives (DST in March and October). */
let saved: string | undefined;
beforeAll(() => {
  saved = process.env.TZ;
  process.env.TZ = 'Europe/Madrid';
});
afterAll(() => {
  if (saved === undefined) delete process.env.TZ;
  else process.env.TZ = saved;
});

const at = (y: number, mo: number, d: number, h: number, mi = 0): number => new Date(y, mo - 1, d, h, mi).getTime();
const MIN = 60_000;

describe('posponer un aviso que se repite', () => {
  it('mueve solo esta vez: los días siguientes sigue a su hora', () => {
    const nine = at(2026, 12, 23, 9);
    const daily: Reminder = { at: nine, repeat: 'daily', firedAt: null };
    const snoozed = postpone(daily, nine, 10 * MIN);
    expect(snoozed.at).toBe(nine + 10 * MIN);
    expect(snoozed.series).toBe(nine);
    // Postponed twice: still the same series.
    const twice = postpone(snoozed, nine + 10 * MIN, 10 * MIN);
    expect(twice.series).toBe(nine);
    const next = afterFired(twice, nine + 20 * MIN + 1000);
    expect(next.at).toBe(at(2026, 12, 24, 9));
    expect(next.series).toBeUndefined();
    expect(afterFired(next, next.at + 1000).at).toBe(at(2026, 12, 25, 9));
  });

  it('el servidor recibe la vez pospuesta y la serie a su hora', () => {
    const nine = at(2026, 12, 23, 9);
    const snoozed = postpone({ at: nine, repeat: 'weekly', firedAt: null }, nine, 10 * MIN);
    expect(seriesNext(snoozed)).toBe(at(2026, 12, 30, 9));
    expect(seriesNext(postpone({ at: nine, repeat: 'none', firedAt: null }, nine, 10 * MIN))).toBeNull();
  });

  it('un aviso único pospuesto no lleva serie', () => {
    const r = postpone({ at: 5, repeat: 'none', firedAt: 7 }, 100, 10);
    expect(r).toEqual({ at: 110, repeat: 'none', firedAt: null });
  });
});

describe('avisos entre las 2:00 y las 2:59', () => {
  it('vuelven a su hora tras la noche del cambio de marzo', () => {
    let r: Reminder = { at: at(2026, 3, 28, 2, 30), repeat: 'daily', firedAt: null };
    r = afterFired(r, r.at + 1000); // 29 March: 2:30 doesn't exist
    expect(new Date(r.at).getHours()).toBe(3);
    r = afterFired(r, r.at + 1000);
    expect(r.at).toBe(at(2026, 3, 30, 2, 30));
    expect(nextOccurrence(at(2026, 3, 29, 3, 30), 'daily', 1, undefined, 150)).toBe(at(2026, 3, 30, 2, 30));
  });

  it('la app y el servidor calculan siempre la misma fecha', () => {
    let seed = 7;
    const r = (): number => (seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32;
    const repeats = ['daily', 'weekly', 'monthly', 'yearly'] as const;
    const diffs: string[] = [];
    for (let i = 0; i < 3000; i++) {
      const repeat = repeats[Math.floor(r() * 4)]!;
      const every = r() < 0.6 ? 1 : 1 + Math.floor(r() * 12);
      // Every third one at 2:xx, the hour DST skips.
      const hour = i % 3 === 0 ? 2 : Math.floor(r() * 24);
      const start = at(2000 + Math.floor(r() * 27), 1 + Math.floor(r() * 12), 1 + Math.floor(r() * 28), hour, Math.floor(r() * 60));
      const now = start + Math.floor(r() * (r() < 0.5 ? 5 : 3000) * 86_400_000);
      const client = afterFired({ at: start, repeat, every, firedAt: null }, now);
      const { next } = collectDue([{ id: 'x', at: start, repeat, every }], new Set(), now);
      if (client.at !== next[0]?.at) diffs.push(`${repeat}/${every} ${new Date(start)} → ${new Date(client.at)} / ${new Date(next[0]?.at)}`);
    }
    expect(diffs).toEqual([]);
  });
});
