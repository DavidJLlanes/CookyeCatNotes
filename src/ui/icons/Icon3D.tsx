import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import type { PointerEvent } from 'react';
import { spring } from '@/ui/motion';
import type { GlyphName } from './glyphs';
import { Icon } from './Icon';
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

/**
 * A glossy, extruded icon tile: layered gradients for the body, a specular
 * highlight, an inner rim, a coloured contact shadow and a glyph that floats
 * above the surface (translateZ) so it parallaxes when the tile tilts.
 */
export function Icon3D({ name, tone, size = 40, interactive = true, active = false }: Icon3DProps) {
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const rx = useSpring(useTransform(py, [-0.5, 0.5], [14, -14]), spring.snappy);
  const ry = useSpring(useTransform(px, [-0.5, 0.5], [-14, 14]), spring.snappy);
  const shineX = useTransform(px, [-0.5, 0.5], ['20%', '80%']);
  const shineY = useTransform(py, [-0.5, 0.5], ['10%', '60%']);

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

  return (
    <span
      className={styles.stage}
      style={{ width: size, height: size }}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      aria-hidden="true"
    >
      <motion.span
        className={styles.tile}
        data-tone={tone}
        data-active={active || undefined}
        style={{ rotateX: rx, rotateY: ry, borderRadius: size * 0.3 }}
      >
        <span className={styles.body} />
        <motion.span
          className={styles.shine}
          style={{ ['--sx' as string]: shineX, ['--sy' as string]: shineY }}
        />
        <span className={styles.glyph}>
          <Icon name={name} size={Math.round(size * 0.54)} strokeWidth={2.2} />
        </span>
      </motion.span>
    </span>
  );
}
