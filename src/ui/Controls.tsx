import { motion } from 'motion/react';
import { useId, type ReactNode } from 'react';
import { feedback } from '@/features/sound/feedback';
import { HapticLayer } from '@/features/sound/haptics';
import { Icon } from './icons/Icon';
import type { GlyphName } from './icons/glyphs';
import { pressScale, spring } from './motion';
import styles from './Controls.module.css';

interface SwitchProps {
  checked: boolean;
  onChange(checked: boolean): void;
  label: string;
}

export function Switch({ checked, onChange, label }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={styles.switch}
      data-on={checked || undefined}
      onClick={() => {
        feedback('toggle');
        onChange(!checked);
      }}
    >
      <motion.span
        className={styles.knob}
        layout
        transition={spring.jelly}
        whileTap={{ scaleX: 1.25 }}
      />
      <HapticLayer />
    </button>
  );
}

interface SegmentedProps<T extends string> {
  value: T;
  options: { value: T; label: string; icon?: GlyphName }[];
  onChange(value: T): void;
  label: string;
  iconOnly?: boolean;
}

/** Segmented control with a sliding, springy selection pill. */
export function Segmented<T extends string>({ value, options, onChange, label, iconOnly }: SegmentedProps<T>) {
  const id = useId();
  return (
    <div className={styles.segmented} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <motion.button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          aria-label={iconOnly ? o.label : undefined}
          title={o.label}
          className={styles.segment}
          data-on={o.value === value || undefined}
          whileTap={{ scale: pressScale }}
          transition={spring.snappy}
          onClick={() => {
            if (o.value === value) return;
            feedback('pick');
            onChange(o.value);
          }}
        >
          {o.value === value && (
            <motion.span layoutId={`seg-${id}`} className={styles.pill} transition={spring.bouncy} />
          )}
          <span className={styles.segmentContent}>
            {o.icon && <Icon name={o.icon} size={19} />}
            {!iconOnly && <span>{o.label}</span>}
          </span>
        </motion.button>
      ))}
    </div>
  );
}

interface ButtonProps {
  children: ReactNode;
  onClick?(): void;
  variant?: 'primary' | 'soft' | 'ghost' | 'danger';
  icon?: GlyphName;
  type?: 'button' | 'submit';
  disabled?: boolean;
}

export function Button({ children, onClick, variant = 'soft', icon, type = 'button', disabled }: ButtonProps) {
  return (
    <motion.button
      type={type}
      className={styles.button}
      data-variant={variant}
      disabled={disabled}
      whileTap={{ scale: 0.95 }}
      whileHover={{ y: -1 }}
      transition={spring.snappy}
      onClick={(e) => {
        feedback(variant === 'primary' ? 'pop' : 'tap', e.currentTarget);
        onClick?.();
      }}
    >
      {icon && <Icon name={icon} size={18} />}
      <span>{children}</span>
      <HapticLayer />
    </motion.button>
  );
}
