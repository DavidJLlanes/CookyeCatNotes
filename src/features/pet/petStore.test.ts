import { describe, expect, it } from 'vitest';
import { finished, seasonal, moodFor } from './petStore';

describe('CookyeCat', () => {
  it('celebrates only the last completion on the same local day', () => {
    const before = { day: '2026-12-21', done: 1, total: 2 };
    const after = { ...before, done: 2 };
    expect(finished(before, after, '')).toBe(true);
    expect(finished(before, after, before.day)).toBe(false);
    expect(finished(before, { ...after, day: '2026-12-22' }, '')).toBe(false);
    expect(finished(before, { ...before, total: 1 }, '')).toBe(false);
    expect(finished(before, { ...after, total: 3 }, '')).toBe(false);
  });
  it('adapts to local hours and actual progress', () => {
    expect(moodFor(23, 0, 0)).toBe('Soñoliento');
    expect(moodFor(9, 0, 0)).toBe('Curioso');
    expect(moodFor(13, 1, 2)).toBe('Contento');
    expect(moodFor(18, 2, 2)).toBe('Orgulloso');
  });
  it('allows manual outfits outside the season', () => {
    expect(seasonal(10, 'Automático')).toBe('Halloween');
    expect(seasonal(12, 'Automático')).toBe('Navidad');
    expect(seasonal(7, 'Automático')).toBe('Verano');
    expect(seasonal(7, 'Sin disfraz')).toBe('Sin disfraz');
    expect(seasonal(1, 'Verano')).toBe('Verano');
  });
});
