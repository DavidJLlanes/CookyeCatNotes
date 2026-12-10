import { motion, useMotionValueEvent, useTransform } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { useIsMobile } from '@/ui/useMediaQuery';
import { useReducedEffects } from '@/ui/useReducedEffects';
import { drawerProgress } from './Sidebar';
import { useUi } from './uiStore';
import styles from './Stage.module.css';

/**
 * The page itself. While the mobile drawer opens it slides a little to the
 * right (parallax), tracking the drawer frame by frame; while a note sheet is
 * open on phones it gently recedes like a native iOS card stack.
 */
export function Stage({ children }: { children: ReactNode }) {
  const x = useTransform(drawerProgress, [0, 1], [0, 72]);
  const [moving, setMoving] = useState(false);
  const mobile = useIsMobile();
  const reduced = useReducedEffects();
  const editing = useUi((s) => Boolean(s.editor && !s.editor.leaving));
  useMotionValueEvent(drawerProgress, 'change', (v) => setMoving(v > 0));
  return (
    <motion.div
      className={styles.stage}
      data-moving={moving || undefined}
      data-recessed={(mobile && editing && !reduced) || undefined}
      style={{ x }}
    >
      {children}
    </motion.div>
  );
}
