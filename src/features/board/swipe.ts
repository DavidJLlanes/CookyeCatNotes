import type { GlyphName } from '@/ui/icons/glyphs';

/** An action revealed by swiping a card sideways (touch). */
export interface SwipeAction {
  icon: GlyphName;
  label: string;
  /** CSS colour of the revealed background. */
  color: string;
  run(): void;
}

export interface SwipeActions {
  /** Revealed when swiping to the right. */
  right?: SwipeAction;
  /** Revealed when swiping to the left. */
  left?: SwipeAction;
}

/** Rubber-band resistance past the commit threshold. */
export function rubberBand(dx: number, threshold: number): number {
  const a = Math.abs(dx);
  if (a <= threshold) return dx;
  return Math.sign(dx) * (threshold + (a - threshold) * 0.35);
}
