import { useSettings } from '@/features/settings/settingsStore';
import { motion, type HTMLMotionProps } from 'motion/react';
import { forwardRef, useEffect, useRef } from 'react';
import { feedback } from '@/features/sound/feedback';
import { HapticLayer } from '@/features/sound/haptics';
import type { SoundName } from '@/features/sound/soundEngine';
import { Icon } from './icons/Icon';
import type { GlyphName } from './icons/glyphs';
import { pressScale, spring } from './motion';
import styles from './IconButton.module.css';

interface IconButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  icon: GlyphName;
  label: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'ghost' | 'soft' | 'solid';
  active?: boolean;
  sound?: SoundName | null;
  iconSize?: number;
}

const ICON_SIZE = { sm: 18, md: 21, lg: 24 };

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon, label, size = 'md', variant = 'ghost', active, sound = 'tap', iconSize, onClick, className, ...rest },
  ref,
) {
  // Swapping the glyph (pin → pinned, etc.) pops the new one in with a little
  // bounce; the first render stays still so nothing moves while the app loads.
  const reduce = useSettings((s) => s.reducedMotion);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
  }, []);
  return (
    <motion.button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={[styles.button, className].filter(Boolean).join(' ')}
      data-size={size}
      data-variant={variant}
      data-active={active || undefined}
      whileTap={{ scale: pressScale }}
      whileHover={{ scale: 1.06 }}
      transition={spring.snappy}
      onClick={(e) => {
        if (sound) feedback(sound, e.currentTarget);
        onClick?.(e);
      }}
      {...rest}
    >
      <motion.span
        key={icon}
        className={styles.glyph}
        initial={mounted.current && !reduce
          ? icon === 'pinFilled' ? { scale: 1.24, rotate: 12, y: -5 } : { scale: 0.55, rotate: -14, opacity: 0.4 }
          : false}
        animate={{ scale: 1, rotate: 0, opacity: 1, y: 0 }}
        transition={spring.jelly}
      >
        <Icon name={icon} size={iconSize ?? ICON_SIZE[size]} />
      </motion.span>
      <HapticLayer />
    </motion.button>
  );
});
