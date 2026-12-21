import { usePet } from '@/features/pet/petStore';
import { motion } from 'motion/react';
import avif40 from '@/ui/brand/art/logo-40.avif?no-inline';
import avif80 from '@/ui/brand/art/logo-80.avif?no-inline';
import avif120 from '@/ui/brand/art/logo-120.avif?no-inline';
import webp40 from '@/ui/brand/art/logo-40.webp?no-inline';
import webp80 from '@/ui/brand/art/logo-80.webp?no-inline';
import webp120 from '@/ui/brand/art/logo-120.webp?no-inline';
import { spring } from '@/ui/motion';

// 1x/2x/3x for the 36–38 px slots, AVIF first with a WebP fallback; both keep the alpha.
const AVIF = `${avif40} 40w, ${avif80} 80w, ${avif120} 120w`;
const WEBP = `${webp40} 40w, ${webp80} 80w, ${webp120} 120w`;

/** The cookie-cat mark. Wiggles playfully on hover/tap. */
export function Logo({ size = 36 }: { size?: number }) {
  if (usePet((s) => s.quiet)) return <span aria-hidden style={{ width: size, height: size }} />;
  return (
    <motion.picture
      style={{ display: 'block', width: size, height: size, filter: 'drop-shadow(0 3px 6px var(--art-shadow))' }}
      whileHover={{ rotate: [0, -10, 8, -4, 0], scale: 1.08, transition: { duration: 0.6 } }}
      whileTap={{ scale: 0.88 }}
      transition={spring.jelly}
    >
      <source type="image/avif" srcSet={AVIF} sizes={`${size}px`} />
      <img
        src={webp40}
        srcSet={WEBP}
        sizes={`${size}px`}
        width={size}
        height={size}
        alt=""
        draggable={false}
        decoding="async"
        style={{ display: 'block', width: size, height: size, objectFit: 'contain' }}
      />
    </motion.picture>
  );
}
