import { describe, expect, it } from 'vitest';
import { computeLayout, hitTest, moveKey, type LayoutOptions } from './layout';

const base: LayoutOptions = { width: 620, mode: 'masonry', gap: 20, minColumnWidth: 180, maxColumns: 6, listMaxWidth: 600 };

describe('computeLayout', () => {
  it('places masonry items in the shortest column', () => {
    const r = computeLayout(
      [
        { key: 'a', height: 100 },
        { key: 'b', height: 50 },
        { key: 'c', height: 80 },
        { key: 'd', height: 10 },
      ],
      base,
    );
    expect(r.columns).toBe(3);
    expect(r.placements.get('d')).toMatchObject({ y: 70 }); // under b (50 + gap)
    expect(r.height).toBe(100);
  });

  it('breaks the flow on full-width rows', () => {
    const r = computeLayout(
      [
        { key: 'h1', height: 30, span: 'full' },
        { key: 'a', height: 100 },
        { key: 'h2', height: 30, span: 'full' },
        { key: 'b', height: 40 },
      ],
      base,
    );
    expect(r.placements.get('h2')).toMatchObject({ x: 0, y: 170, width: 620 });
    expect(r.placements.get('b')).toMatchObject({ x: 0, y: 220 });
  });

  it('aligns grid rows to the tallest item', () => {
    const r = computeLayout(
      [
        { key: 'a', height: 100 },
        { key: 'b', height: 60 },
        { key: 'c', height: 80 },
        { key: 'd', height: 20 },
      ],
      { ...base, mode: 'grid' },
    );
    expect(r.placements.get('d')).toMatchObject({ x: 0, y: 120 });
  });

  it('centres a single list column', () => {
    const r = computeLayout([{ key: 'a', height: 10 }], { ...base, width: 1000, mode: 'list' });
    expect(r.placements.get('a')).toMatchObject({ x: 200, width: 600 });
  });
});

describe('reorder helpers', () => {
  it('moves keys', () => {
    expect(moveKey(['a', 'b', 'c'], 'a', 'c')).toEqual(['b', 'c', 'a']);
    expect(moveKey(['a', 'b', 'c'], 'c', 'a')).toEqual(['c', 'a', 'b']);
  });

  it('hit-tests within a set of keys', () => {
    const r = computeLayout(
      [
        { key: 'a', height: 100 },
        { key: 'b', height: 100 },
      ],
      base,
    );
    expect(hitTest(r.placements, ['a', 'b'], 250, 50)).toBe('b');
  });
});
