import { motion, type HTMLMotionProps } from 'motion/react';
import { forwardRef } from 'react';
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
      <Icon name={icon} size={iconSize ?? ICON_SIZE[size]} />
      <HapticLayer />
    </motion.button>
  );
});
