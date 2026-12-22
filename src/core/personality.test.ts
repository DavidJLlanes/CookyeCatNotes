import { expect, it } from 'vitest';
import { createNote } from './note';
import { mergeNote } from './noteMerge';
import { copyPersonality, reference, type Personality } from './personality';

it('keeps independent finishes through a concurrent edit on an old note', () => {
  const base = createNote('old', 1);
  const { merged, conflict } = mergeNote(
    base,
    { ...base, torn: true, updatedAt: 2 },
    { ...base, frame: 'instant', updatedAt: 3 },
    { conflictId: 'other', now: 4 },
  );
  expect(conflict).toBeFalsy();
  expect(merged).toMatchObject({ torn: true, frame: 'instant' });
  expect(reference(merged.id)).toBe(reference(base.id));
});

it('copies the finishes without copying identity or pin state', () => {
  const finishes: Required<Personality> = {
    clip: 'steel',
    tack: 'glass',
    frame: 'corners',
    tag: 'Viajes',
    folded: true,
    torn: true,
    postcard: true,
    tape: true,
    numbered: false,
  };
  const source = createNote('original', 1, { ...finishes, pinned: true });
  const copy = createNote('copy', 2, copyPersonality(source));
  expect(copyPersonality(source)).toEqual(finishes);
  expect(copy.pinned).toBe(false);
  expect(reference(copy.id)).not.toBe(reference(source.id));
});
