import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { syncAdapter } from '@/data';
import { fmt, t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { spring } from '@/ui/motion';
import { useSync } from './syncStore';
import styles from './OfflineBanner.module.css';

const o = t.offline;

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  useEffect(() => {
    const update = (): void => setOnline(navigator.onLine !== false);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

/** Local changes not uploaded yet, kept fresh while sync is on. */
function usePending(enabled: boolean): number {
  const [count, setCount] = useState(0);
  const status = useSync((s) => s.status);
  useEffect(() => {
    if (!enabled) return setCount(0);
    let alive = true;
    const read = (): void =>
      void syncAdapter.pendingCount().then(
        (n) => alive && setCount(n),
        () => undefined,
      );
    read();
    const off = syncAdapter.onLocalChange(read);
    return () => {
      alive = false;
      off();
    };
  }, [enabled, status]);
  return count;
}

/**
 * A quiet pill above the toasts: says when the app is offline (or can't reach
 * the sync server) and how many changes are waiting to go up, then, once the
 * connection is back, until they have.
 */
export function OfflineBanner() {
  const online = useOnline();
  const code = useSync((s) => s.code);
  const status = useSync((s) => s.status);
  const pending = usePending(Boolean(code));
  const [wasOffline, setWasOffline] = useState(false);
  const serverDown = Boolean(code) && online && status === 'offline';

  useEffect(() => {
    if (!online || serverDown) setWasOffline(true);
    else if (pending === 0) setWasOffline(false);
  }, [online, serverDown, pending]);

  const waiting = pending === 1 ? o.pendingOne : fmt(o.pendingMany, { n: pending });
  let message: string | null = null;
  if (!online) message = `${o.title} · ${code ? (pending ? waiting : o.allUp) : o.local}`;
  else if (serverDown) message = `${o.server} · ${pending ? waiting : o.allUp}`;
  else if (wasOffline && code && pending > 0)
    message = pending === 1 ? o.uploadingOne : fmt(o.uploading, { n: pending });

  return (
    <div className={styles.slot} role="status" aria-live="polite">
      <AnimatePresence>
        {message && (
          <motion.p
            key="banner"
            className={styles.banner}
            data-uploading={online && !serverDown ? '' : undefined}
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={spring.snappy}
          >
            <Icon name={online && !serverDown ? 'sync' : 'cloudOff'} size={18} />
            <span>{message}</span>
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
