import { expect, it } from 'vitest';
import { createNote, isNoteEmpty } from '@/core/note';
import { copyWriting, isInk } from '@/core/writing';
import { nibPath, nibPoint } from './nib';

it('responds to pressure, speed, and the angle of the nib', () => {
  const start = nibPoint(0, 0, 0, null);
  const radius = (x: number, y: number, ms: number, pressure: number | null) => nibPoint(x, y, ms, pressure, start)[2];
  expect(radius(0, 10, 10, .95)).toBeGreaterThan(radius(0, 10, 10, .1));
  expect(radius(0, 10, 24, null)).toBeGreaterThan(radius(0, 10, 1, null));
  expect(radius(0, 10, 10, null)).toBeGreaterThan(radius(10, 0, 10, null));
  expect(nibPath([start])).toMatch(/^M.*Z$/);
  expect(nibPath([start, start])).not.toContain('NaN');
});

it('keeps handwritten-only notes and duplicates their strokes independently', () => {
  const n = createNote('a', 1, { handwriting: [{ ink: 'royal', points: [[1, 2, 1]] }] });
  expect(isNoteEmpty(n)).toBe(false);
  const copy = copyWriting(n);
  expect(copy.handwriting).toEqual(n.handwriting);
  expect(copy.handwriting?.[0]?.points).not.toBe(n.handwriting?.[0]?.points);
  expect(isNoteEmpty({ ...n, handwriting: [] })).toBe(true);
});

it('accepts only named ink colours', () => {
  expect(isInk('bottle')).toBe(true);
  expect(isInk('inherit')).toBe(false);
  expect(isInk('constructor')).toBe(false);
});
