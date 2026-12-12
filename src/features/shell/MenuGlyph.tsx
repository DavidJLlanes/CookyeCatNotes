import { motion, useMotionValueEvent, useTransform, type MotionValue } from 'motion/react';
import { useRef } from 'react';
import styles from './MenuGlyph.module.css';

/**
 * The hamburger as three live strokes, driven by a 0…1 motion value so the
 * morph tracks what it controls frame by frame (the drawer, even under the
 * finger).
 *  - variant 'close': ☰ → ✕ (mobile drawer), with a counter quarter turn
 *  - variant 'arrow': ☰ → |‹ (desktop: "fold the sidebar"), with a half turn
 *
 * Each stroke is described by its two END POINTS on the icons' 24-unit grid,
 * and the end points travel in straight lines between the two shapes. Every
 * in-between frame is therefore a set of clean straight strokes that never
 * detach or kink (the old version tweened x/y/rotate/scale independently and
 * passed through a broken half-arrow). The strokes are staggered a little so
 * they settle one after another, and the whole glyph turns as one piece.
 * Only `transform` and `opacity` change: no layout, no repaint.
 */

type Pt = readonly [number, number];
type Seg = readonly [Pt, Pt];
type Shape = readonly [Seg, Seg, Seg];
type Bar = 0 | 1 | 2;

const GRID = 24;
const SIZE = 22; // same box as <Icon> in an md IconButton
const K = SIZE / GRID;
const STROKE = 1.9 * K; // same stroke as <Icon>
const BASE = 16 * K; // drawn length of a bar before scaleX

// ☰ — the bottom bar is the short one, flush left (the app's signature).
const MENU: Shape = [
  [[4, 7], [20, 7]],
  [[4, 12], [20, 12]],
  [[4, 17], [14, 17]],
];
// "Fold to the edge" (|‹), drawn mirrored: the half turn puts the bar on the
// left. A plain ← read as "go back" on the home screen.
const ARROW: Shape = [
  [[9, 7], [14, 12]],
  [[19, 6], [19, 18]],
  [[9, 17], [14, 12]],
];
const CLOSE: Shape = [
  [[6, 6], [18, 18]],
  [[12, 12], [12, 12]],
  [[6, 18], [18, 6]],
];

// Stagger windows per stroke (top leads, bottom follows). For ✕ the middle
// bar shrinks into the centre and is gone early, so it never crosses the others.
const WINDOWS: Record<'close' | 'arrow', readonly [Pt, Pt, Pt]> = {
  arrow: [
    [0, 0.78],
    [0.09, 0.89],
    [0.2, 1],
  ],
  close: [
    [0, 0.85],
    [0, 0.5],
    [0.15, 1],
  ],
};

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
// Smooth in/out per stroke so each one eases into place even on a linear drive.
const ease = (t: number): number => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function barTransform(i: Bar, variant: 'close' | 'arrow', p: number): string {
  const to = variant === 'arrow' ? ARROW : CLOSE;
  const [w0, w1] = WINDOWS[variant][i];
  const t = ease(clamp01((p - w0) / (w1 - w0)));
  const [[ax0, ay0], [bx0, by0]] = MENU[i];
  const [[ax1, ay1], [bx1, by1]] = to[i];
  const ax = lerp(ax0, ax1, t);
  const ay = lerp(ay0, ay1, t);
  const bx = lerp(bx0, bx1, t);
  const by = lerp(by0, by1, t);
  const len = Math.hypot(bx - ax, by - ay);
  const angle = len < 1e-3 ? 0 : (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
  const cx = ((ax + bx) / 2) * K - BASE / 2;
  const cy = ((ay + by) / 2) * K - STROKE / 2;
  const s = Math.max(len * K, 0.0001) / BASE;
  return `translate3d(${cx.toFixed(3)}px, ${cy.toFixed(3)}px, 0) rotate(${angle.toFixed(3)}deg) scaleX(${s.toFixed(4)})`;
}

export function MenuGlyph({ progress, variant = 'close' }: { progress: MotionValue<number>; variant?: 'close' | 'arrow' }) {
  const arrow = variant === 'arrow';
  // Half turn makes the right-pointing arrow a ←; a counter quarter turn lands the ✕.
  const turn = arrow ? 180 : -90;
  const ref = useRef<HTMLSpanElement>(null);

  const top = useTransform(progress, (p) => barTransform(0, variant, p));
  const mid = useTransform(progress, (p) => barTransform(1, variant, p));
  const bot = useTransform(progress, (p) => barTransform(2, variant, p));
  // The turn is NOT clamped: a spring's overshoot reads as a soft settle.
  const rotate = useTransform(progress, (p) => p * turn);
  const midOpacity = useTransform(progress, (p) => (arrow ? 1 : 1 - clamp01(p / 0.35)));

  // Hover nudges depend on the shape at rest, never mid-morph.
  useMotionValueEvent(progress, 'change', (p) => {
    const el = ref.current;
    if (!el) return;
    const at = p < 0.02 ? 'start' : p > 0.98 ? 'end' : 'mid';
    if (el.dataset.at !== at) el.dataset.at = at;
  });

  return (
    <span
      ref={ref}
      className={styles.frame}
      data-variant={variant}
      data-at={progress.get() > 0.98 ? 'end' : progress.get() < 0.02 ? 'start' : 'mid'}
      aria-hidden="true"
    >
      <motion.span
        className={styles.glyph}
        style={{ rotate, width: SIZE, height: SIZE }}
      >
        <motion.i className={styles.bar} style={{ transform: top, width: BASE, height: STROKE }} />
        <motion.i className={styles.bar} style={{ transform: mid, opacity: midOpacity, width: BASE, height: STROKE }} />
        <motion.i className={styles.bar} style={{ transform: bot, width: BASE, height: STROKE }} />
      </motion.span>
    </span>
  );
}
