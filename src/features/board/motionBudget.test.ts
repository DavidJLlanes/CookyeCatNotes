import { expect, it } from 'vitest';
import { isDormant, motionMode, usableCardHeight } from './motionBudget';

const view = { viewTop: 800, viewBottom: 1600 };

it('glides cards on screen and snaps the ones far below', () => {
  expect(motionMode({ ...view, y: 900, height: 200 })).toBe('glide');
  expect(motionMode({ ...view, y: 4000, height: 200 })).toBe('snap');
});

it('keeps the held card on a spring even when it sits outside the viewport', () => {
  expect(motionMode({ ...view, y: 4000, height: 200, held: true })).toBe('glide');
});

it('never springs when reduced motion is on', () => {
  expect(motionMode({ ...view, y: 900, height: 200, reduced: true, held: true })).toBe('snap');
});

it('only sleeps cards that already have a measured height', () => {
  expect(isDormant({ ...view, y: 4000, height: 200, measured: false })).toBe(false);
  expect(isDormant({ ...view, y: 4000, height: 200, measured: true })).toBe(true);
  expect(isDormant({ ...view, y: 900, height: 200, measured: true })).toBe(false);
  expect(isDormant({ ...view, y: 4000, height: 200, measured: true, focused: true })).toBe(false);
});

it('rejects the zero height reported by a skipped card', () => {
  expect(usableCardHeight(0)).toBe(false);
  expect(usableCardHeight(8)).toBe(false);
  expect(usableCardHeight(180)).toBe(true);
});
