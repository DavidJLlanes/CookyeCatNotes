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
      {toast.mark && (
        <svg className={styles.mark} data-mark={toast.mark} aria-hidden="true" viewBox="0 0 32 32"
          fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          {toast.mark === 'saved' ? <>
            <circle cx="16" cy="16" r="13" strokeDasharray="2 3.1" />
            <path className={styles.tick} pathLength="1" d="M8 16q3 1 6 6 4-9 12-14" strokeWidth="2.8" />
          </> : <>
            <g className={styles.page}>
              <path d="M8 16V4h11l5 5v7M19 4v5h5M12 12h7" />
            </g>
            <path d="M4 16h24v4H4zM6 20v8h20v-8M13 23h6"/>
          </>}
        </svg>
      )}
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
      <span className={styles.thread} style={{ animationDuration: `${toast.ms ?? TOAST_MS}ms` }} aria-hidden="true" />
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
