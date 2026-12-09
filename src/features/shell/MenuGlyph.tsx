import { motion, useTransform, type MotionValue } from 'motion/react';
import styles from './MenuGlyph.module.css';

/**
 * Hamburger ⇄ ✕, drawn as three bars and driven by a 0…1 motion value, so the
 * morph tracks the drawer (and the finger dragging it) frame by frame.
 * Transforms and opacity only.
 */
export function MenuGlyph({ progress }: { progress: MotionValue<number> }) {
  const topY = useTransform(progress, [0, 0.5], [-6, 0]);
  const topR = useTransform(progress, [0.4, 1], [0, 45]);
  const botY = useTransform(progress, [0, 0.5], [6, 0]);
  const botR = useTransform(progress, [0.4, 1], [0, -45]);
  const midX = useTransform(progress, [0, 0.5], [1, 0]);
  const midO = useTransform(progress, [0, 0.4], [1, 0]);
  const botW = useTransform(progress, [0, 0.5], [0.62, 1]);
  const botX = useTransform(progress, [0, 0.5], [-3.4, 0]); // short bar sits flush left
  return (
    <span className={styles.glyph} aria-hidden="true">
      <motion.i className={styles.bar} style={{ y: topY, rotate: topR }} />
      <motion.i className={styles.bar} style={{ scaleX: midX, opacity: midO }} />
      <motion.i className={styles.bar} style={{ x: botX, y: botY, rotate: botR, scaleX: botW }} />
    </span>
  );
}
