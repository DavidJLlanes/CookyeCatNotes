import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';
import { feedback } from '@/features/sound/feedback';
import { useUi, type Toast } from '@/features/shell/uiStore';
import { spring } from './motion';
import styles from './Toaster.module.css';

const TOAST_MS = 5200;

function ToastItem({ toast }: { toast: Toast }) {
  const dismiss = useUi((s) => s.dismissToast);
  useEffect(() => {
    const t = setTimeout(() => dismiss(toast.id), toast.ms ?? TOAST_MS);
    return () => clearTimeout(t);
  }, [toast.id, toast.ms, dismiss]);

  return (
    <motion.div
      layout
      role="status"
      className={styles.toast}
      initial={{ opacity: 0, y: 40, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.18 } }}
      transition={spring.bouncy}
      drag="x"
      dragSnapToOrigin
      dragElastic={0.6}
      onDragEnd={(_, info) => {
        if (Math.abs(info.offset.x) > 90 || Math.abs(info.velocity.x) > 600) dismiss(toast.id);
      }}
    >
      <span className={styles.message}>{toast.message}</span>
      {toast.action && (
        <button
          type="button"
          className={styles.action}
          onClick={() => {
            feedback('pop');
            toast.action!.run();
            dismiss(toast.id);
          }}
        >
          {toast.action.label}
        </button>
      )}
      <span className={styles.thread} style={{ animationDuration: `${TOAST_MS}ms` }} aria-hidden="true" />
    </motion.div>
  );
}

export function Toaster() {
  const toasts = useUi((s) => s.toasts);
  return (
    <div className={styles.region} aria-live="polite">
      <AnimatePresence mode="popLayout">
        {toasts.map((t) => (
          <ToastItem key={t.id} toast={t} />
        ))}
      </AnimatePresence>
    </div>
  );
}
