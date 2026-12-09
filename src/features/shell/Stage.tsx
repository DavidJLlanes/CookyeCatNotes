import { motion, useMotionValueEvent, useTransform } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { drawerProgress } from './Sidebar';
import styles from './Stage.module.css';

/**
 * The page itself. When the mobile drawer opens, it recedes: it scales down a
 * touch and slides right, tracking the drawer frame by frame (iOS-style depth).
 * Transforms only, and none at all while the drawer is closed.
 */
export function Stage({ children }: { children: ReactNode }) {
  const scale = useTransform(drawerProgress, [0, 1], [1, 0.94]);
  const x = useTransform(drawerProgress, [0, 1], [0, 46]);
  const [origin, setOrigin] = useState('50% 50%');
  useMotionValueEvent(drawerProgress, 'change', (v) => {
    // Recede around the centre of what's on screen, not the document.
    if (v > 0 && origin === '50% 50%') setOrigin(`0px ${window.scrollY + window.innerHeight / 2}px`);
    if (v === 0 && origin !== '50% 50%') setOrigin('50% 50%');
  });
  return (
    <motion.div className={styles.stage} style={{ scale, x, transformOrigin: origin }}>
      {children}
    </motion.div>
  );
}
