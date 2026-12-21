import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { type PointerEvent } from 'react';
import { spring } from '@/ui/motion';
import { Icon } from './Icon';
import type { GlyphName } from './glyphs';
import styles from './Icon3D.module.css';

export type IconTone = 'amber' | 'violet' | 'teal' | 'rose' | 'blue' | 'slate' | 'green' | 'pink' | 'gold';

interface Icon3DProps {
  name: GlyphName;
  tone: IconTone;
  size?: number;
  /** Tilts towards the pointer for a tactile, physical feel. */
  interactive?: boolean;
  active?: boolean;
}

function useTilt(interactive: boolean) {
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const rx = useSpring(useTransform(py, [-0.5, 0.5], [14, -14]), spring.snappy);
  const ry = useSpring(useTransform(px, [-0.5, 0.5], [-14, 14]), spring.snappy);
  const onMove = (e: PointerEvent<HTMLSpanElement>): void => {
    if (!interactive || e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    px.set((e.clientX - r.left) / r.width - 0.5);
    py.set((e.clientY - r.top) / r.height - 0.5);
  };
  const onLeave = (): void => {
    px.set(0);
    py.set(0);
  };
  return { rx, ry, onMove, onLeave };
}

/** One engraved brass frame for every section and preference. */
export function Icon3D({ name, tone, size = 40, interactive = true, active = false }: Icon3DProps) {
  const { rx, ry, onMove, onLeave } = useTilt(interactive);
  return (
    <span
      className={styles.stage}
      style={{ width: size, height: size }}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      aria-hidden="true"
    >
      <motion.span
        className={styles.plate}
        data-tone={tone}
        data-active={active || undefined}
        style={{ rotateX: rx, rotateY: ry }}
      >
        <Icon className={styles.engraving} name={name} size={Math.round(size * 0.56)} strokeWidth={1.85} />
      </motion.span>
    </span>
  );
}
