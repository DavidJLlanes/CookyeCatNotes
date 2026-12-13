import { motion } from 'motion/react';
import logoUrl from '@/ui/brand/art/cat.webp';
import { spring } from '@/ui/motion';

/** The cookie-cat mark. Wiggles playfully on hover/tap. */
export function Logo({ size = 36 }: { size?: number }) {
  return (
    <motion.img
      src={logoUrl}
      width={size}
      height={size}
      alt=""
      draggable={false}
      style={{ display: 'block', objectFit: 'contain', filter: 'drop-shadow(0 3px 6px rgba(150, 70, 20, 0.25))' }}
      whileHover={{ rotate: [0, -10, 8, -4, 0], scale: 1.08, transition: { duration: 0.6 } }}
      whileTap={{ scale: 0.88 }}
      transition={spring.jelly}
    />
  );
}
