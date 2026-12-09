import { AnimatePresence, motion } from 'motion/react';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { spring } from '@/ui/motion';
import { useSync } from './syncStore';
import styles from './SyncBadge.module.css';

/**
 * Animated sync state: a cloud whose arrows spin while syncing, a check that
 * pops in once synced, and a muted slashed cloud offline or on error.
 */
export function SyncBadge({ size = 40, onClick }: { size?: number; onClick?: () => void }) {
  const status = useSync((s) => s.status);
  const code = useSync((s) => s.code);
  if (!code) return null;
  const Tag = onClick ? motion.button : motion.span;
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      className={styles.badge}
      data-status={status}
      style={{ width: size, height: size }}
      aria-label={`${t.sync.title}: ${t.sync.status[status]}`}
      title={t.sync.status[status]}
      whileTap={onClick ? { scale: 0.88 } : undefined}
      onClick={onClick}
    >
      <Icon name={status === 'offline' || status === 'error' ? 'cloudOff' : 'cloud'} size={size * 0.55} />
      <AnimatePresence mode="popLayout" initial={false}>
        {status === 'syncing' && (
          <motion.span
            key="spin"
            className={styles.mini}
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1, rotate: 360 }}
            exit={{ scale: 0, opacity: 0 }}
            transition={{ rotate: { repeat: Infinity, duration: 1, ease: 'linear' }, default: spring.jelly }}
          >
            <Icon name="sync" size={size * 0.3} />
          </motion.span>
        )}
        {status === 'synced' && (
          <motion.span
            key="ok"
            className={styles.mini}
            data-ok
            initial={{ scale: 0, rotate: -40 }}
            animate={{ scale: 1, rotate: 0 }}
            exit={{ scale: 0 }}
            transition={spring.jelly}
          >
            <Icon name="check" size={size * 0.28} />
          </motion.span>
        )}
      </AnimatePresence>
    </Tag>
  );
}
