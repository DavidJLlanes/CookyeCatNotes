/**
 * Which cards are allowed to spend a frame budget.
 *
 * Springs and gyroscope writes are compositor-friendly only while few of them
 * run. Cards outside the viewport snap into place and drop out of the tilt
 * set, so a wall of hundreds of notes still moves at 60fps.
 */

export type MotionMode = 'glide' | 'snap';

/** Extra pixels around the viewport that still glide. Covers the scroll window quantisation. */
export const GLIDE_MARGIN = 480;
/** Measured cards beyond this distance may skip painting until they approach. */
export const DORMANT_MARGIN = 420;

export function motionMode(opts: {
  y: number;
  height: number;
  viewTop: number;
  viewBottom: number;
  /** The card the finger is holding always tracks 1:1. */
  held?: boolean;
  reduced?: boolean;
}): MotionMode {
  if (opts.reduced) return 'snap';
  if (opts.held) return 'glide';
  const top = opts.y;
  const bottom = opts.y + opts.height;
  if (bottom >= opts.viewTop - GLIDE_MARGIN && top <= opts.viewBottom + GLIDE_MARGIN) return 'glide';
  return 'snap';
}

export function isDormant(opts: {
  y: number;
  height: number;
  viewTop: number;
  viewBottom: number;
  held?: boolean;
  focused?: boolean;
  /** Unmeasured cards stay awake so their real height can be read. */
  measured: boolean;
}): boolean {
  if (!opts.measured || opts.held || opts.focused) return false;
  const top = opts.y;
  const bottom = opts.y + opts.height;
  return bottom < opts.viewTop - DORMANT_MARGIN || top > opts.viewBottom + DORMANT_MARGIN;
}

/** ResizeObserver reports 0 while a card is skipped by content-visibility. Ignore those. */
export function usableCardHeight(height: number): boolean {
  return height >= 12;
}
