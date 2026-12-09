import type { Transition } from 'motion/react';

/**
 * Motion vocabulary. Every animation in the app picks one of these so the
 * whole UI moves with the same physical "material".
 */
export const spring = {
  /** Quick, crisp feedback for presses and toggles. */
  snappy: { type: 'spring', stiffness: 620, damping: 34, mass: 0.7 } satisfies Transition,
  /** Default for layout moves: a touch of overshoot. */
  bouncy: { type: 'spring', stiffness: 380, damping: 26, mass: 0.9 } satisfies Transition,
  /** Large surfaces (sheets, editor): smooth with a soft landing. */
  smooth: { type: 'spring', stiffness: 300, damping: 32, mass: 1 } satisfies Transition,
  /** Playful pops for creation/icons. */
  jelly: { type: 'spring', stiffness: 520, damping: 14, mass: 0.8 } satisfies Transition,
  /** Gentle for opacity-like movement. */
  gentle: { type: 'spring', stiffness: 200, damping: 30 } satisfies Transition,
} as const;

export const pressScale = 0.92;
