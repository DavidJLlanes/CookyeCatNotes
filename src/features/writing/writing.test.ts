import { expect, it } from 'vitest';
import { displayTitle } from '@/core/content';
import { CONTENT_FIELDS, createNote, isNoteEmpty } from '@/core/note';
import { copyWriting, isInk } from '@/core/writing';
import { nibPath, nibPoint, strokeAt } from './nib';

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

it('treats handwriting as content: it names the note and counts as an edit', () => {
  const n = createNote('a', 1, { handwriting: [{ ink: 'royal', points: [[1, 2, 1]] }] });
  expect(displayTitle(n)).toBe('Nota manuscrita');
  expect(CONTENT_FIELDS).toContain('handwriting');
  expect(isNoteEmpty(createNote('b', 1, { tag: 'Viajes' }))).toBe(false);
});

it('accepts only named ink colours', () => {
  expect(isInk('bottle')).toBe(true);
  expect(isInk('inherit')).toBe(false);
  expect(isInk('constructor')).toBe(false);
});

it('erases the topmost stroke under the finger, also between two distant points', () => {
  const across = { ink: 'royal' as const, points: [[0, 50, 1], [200, 50, 1]] as [number, number, number][] };
  const down = { ink: 'sepia' as const, points: [[100, 0, 1], [100, 200, 1]] as [number, number, number][] };
  expect(strokeAt([across, down], 40, 58, 12)).toBe(0);
  expect(strokeAt([across, down], 100, 50, 12)).toBe(1);
  expect(strokeAt([across, down], 40, 90, 12)).toBe(-1);
  expect(strokeAt([{ ink: 'royal', points: [[5, 5, 2]] }], 8, 8, 12)).toBe(0);
});
