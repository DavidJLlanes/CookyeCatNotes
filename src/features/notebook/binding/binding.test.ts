import { describe, expect, it } from 'vitest';
import { monogram, pageDepth } from './binding';

describe('agenda binding', () => {
  it('uses the owner initials unless explicitly edited or cleared', () => {
    expect(monogram('  David Jiménez Llanes ', null)).toBe('DJL');
    expect(monogram('Ángela Pérez', null)).toBe('ÁP');
    expect(monogram('David', 'jp-24!')).toBe('JP24');
    expect(monogram('David', '')).toBe('');
  });

  it('moves a constant thickness across the spine through leap years', () => {
    const start = pageDepth('2028-01-01');
    const end = pageDepth('2028-12-31');
    expect(start.left).toBe(end.right);
    expect(start.right).toBe(end.left);
    const leap = pageDepth('2028-02-29');
    expect(leap.left + leap.right).toBeCloseTo(9);
    expect(leap.left).toBeGreaterThan(pageDepth('2028-02-28').left);
    expect(leap.left).toBeLessThan(pageDepth('2028-03-01').left);
  });
});
