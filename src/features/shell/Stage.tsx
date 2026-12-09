import { motion, useMotionValueEvent, useTransform } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { drawerProgress } from './Sidebar';
import styles from './Stage.module.css';

/**
 * The page itself. While the mobile drawer opens it slides a little to the
 * right (parallax), tracking the drawer frame by frame. Translation only, on
 * its own GPU layer while moving, so even a long page never re-rasterises;
 * no transform at all once the drawer is closed.
 */
export function Stage({ children }: { children: ReactNode }) {
  const x = useTransform(drawerProgress, [0, 1], [0, 72]);
  const [moving, setMoving] = useState(false);
  useMotionValueEvent(drawerProgress, 'change', (v) => setMoving(v > 0));
  return (
    <motion.div className={styles.stage} data-moving={moving || undefined} style={{ x }}>
      {children}
    </motion.div>
  );
}
