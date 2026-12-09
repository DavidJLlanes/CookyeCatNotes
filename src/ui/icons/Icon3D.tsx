import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { useId, type PointerEvent } from 'react';
import { spring } from '@/ui/motion';
import { glyphs, type GlyphName } from './glyphs';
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
  const glyphX = useSpring(useTransform(px, [-0.5, 0.5], [-1.5, 1.5]), spring.snappy);
  const glyphY = useSpring(useTransform(py, [-0.5, 0.5], [-1.5, 1.5]), spring.snappy);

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
        <span className={styles.gloss} />
        <motion.span className={styles.glyph} style={{ x: glyphX, y: glyphY }}>
          <ModeledGlyph name={name} size={Math.round(size * 0.56)} />
        </motion.span>
      </motion.span>
    </span>
  );
}

/**
 * The glyph as a small sculpted object: a dark extruded "side" offset down and
 * to the right (light comes from the top-left), then the face with a
 * white-to-tint gradient and a crisp top highlight.
 */
function ModeledGlyph({ name, size }: { name: GlyphName; size: number }) {
  const gid = `g${useId().replace(/:/g, '')}`;
  const glyph = glyphs[name];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" style={{ stopColor: 'var(--face-end)' }} />
        </linearGradient>
      </defs>
      {/* Extrusion / contact shadow */}
      <g strokeWidth={2.6} style={{ stroke: 'var(--side)', color: 'var(--side)' }} transform="translate(0.55 0.9)" opacity={0.85}>
        {glyph}
      </g>
      {/* Face */}
      <g stroke={`url(#${gid})`} strokeWidth={2.4} color="#fff">
        {glyph}
      </g>
    </svg>
  );
}
