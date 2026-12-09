import { motion, useTransform, type MotionValue } from 'motion/react';
import styles from './MenuGlyph.module.css';

/**
 * The hamburger as three live bars, driven by a 0…1 motion value so the morph
 * tracks what it controls frame by frame (the drawer, even under the finger).
 *  - variant 'close': ☰ → ✕ (mobile drawer)
 *  - variant 'arrow': ☰ → ← (desktop: "collapse the sidebar")
 * Transforms and opacity only. Hovering makes the bars ripple.
 */
export function MenuGlyph({ progress, variant = 'close' }: { progress: MotionValue<number>; variant?: 'close' | 'arrow' }) {
  const arrow = variant === 'arrow';
  const topY = useTransform(progress, [0, 0.5], [-6, arrow ? 0 : 0]);
  const topR = useTransform(progress, arrow ? [0, 1] : [0.4, 1], [0, arrow ? -42 : 45]);
  const botY = useTransform(progress, [0, 0.5], [6, 0]);
  const botR = useTransform(progress, arrow ? [0, 1] : [0.4, 1], [0, arrow ? 42 : -45]);
  const midX = useTransform(progress, [0, 0.5], [1, arrow ? 1 : 0]);
  const midO = useTransform(progress, [0, 0.4], [1, arrow ? 1 : 0]);
  const topW = useTransform(progress, [0, 1], [1, arrow ? 0.5 : 1]);
  const botW = useTransform(progress, [0, 0.5], [0.62, arrow ? 0.5 : 1]);
  const botX = useTransform(progress, [0, 0.5], [arrow ? 0 : -3.4, 0]); // short bar sits flush left
  return (
    <span className={styles.glyph} data-variant={variant} aria-hidden="true">
      <motion.i className={styles.bar} style={{ y: topY, rotate: topR, scaleX: topW }} />
      <motion.i className={styles.bar} style={{ scaleX: midX, opacity: midO }} />
      <motion.i className={styles.bar} style={{ x: botX, y: botY, rotate: botR, scaleX: botW }} />
    </span>
  );
}
