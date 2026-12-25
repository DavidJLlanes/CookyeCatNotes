import { AnimatePresence, motion, useDragControls, type PanInfo } from 'motion/react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { IconButton } from './IconButton';
import { spring } from './motion';
import { useIsMobile } from './useMediaQuery';
import styles from './Sheet.module.css';

interface SheetProps {
  open: boolean;
  onClose(): void;
  title?: string;
  children: ReactNode;
  /** Optional tint (e.g. the note colour) for the surface. */
  tint?: string;
  width?: number;
  /** Printed on the planner's aged paper (in both themes), with its frame and type. */
  paper?: boolean;
  /** Typeface of its own instead of the open section's (see features/theme/fonts.ts). */
  font?: string;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

/** Keeps Tab and Shift+Tab inside the open sheet, as a modal dialog must. */
function trapFocus(e: KeyboardEvent, panel: HTMLElement | null): void {
  if (!panel) return;
  const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => !el.closest('[inert]') && el.getClientRects().length > 0,
  );
  if (!items.length) {
    e.preventDefault();
    panel.focus();
    return;
  }
  const first = items[0]!;
  const last = items[items.length - 1]!;
  const active = document.activeElement;
  if (e.shiftKey && (active === first || active === panel || !panel.contains(active))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (active === last || !panel.contains(active))) {
    e.preventDefault();
    first.focus();
  }
}

/**
 * Responsive modal surface: a physical bottom sheet on phones (drag down to
 * dismiss, with velocity-aware release) and a springy dialog on larger screens.
 */
export function Sheet({ open, onClose, title, children, tint, width = 420, paper = false, font }: SheetProps) {
  const mobile = useIsMobile();
  const titleId = useId();
  const drag = useDragControls();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      } else if (e.key === 'Tab') trapFocus(e, panelRef.current);
    };
    window.addEventListener('keydown', onKey, true);
    const prevFocus = document.activeElement as HTMLElement | null;
    // A field that focused itself on opening (autoFocus) keeps the focus, and the keyboard stays up.
    const frame = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (panel && !panel.contains(document.activeElement)) panel.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKey, true);
      prevFocus?.focus?.({ preventScroll: true });
    };
  }, [open]);

  const onDragEnd = (_: unknown, info: PanInfo): void => {
    if (info.offset.y > 110 || info.velocity.y > 550) {
      feedback('soft');
      onClose();
    }
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className={styles.root} data-mobile={mobile || undefined} data-sheet data-font={font}>
          <motion.div
            className={styles.scrim}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={onClose}
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
            tabIndex={-1}
            className={styles.panel}
            data-paper={paper || undefined}
            style={{ ['--sheet-tint' as string]: tint, maxWidth: mobile ? undefined : width }}
            initial={mobile ? { y: '100%' } : { opacity: 0, scale: 0.86, y: 24 }}
            animate={mobile ? { y: 0 } : { opacity: 1, scale: 1, y: 0 }}
            exit={mobile ? { y: '100%' } : { opacity: 0, scale: 0.92, y: 12 }}
            transition={mobile ? spring.smooth : spring.bouncy}
            drag={mobile ? 'y' : false}
            dragListener={false}
            dragControls={drag}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.06, bottom: 0.9 }}
            onDragEnd={onDragEnd}
          >
            {paper && <span className={styles.frame} aria-hidden="true" />}
            {mobile && (
              <div className={styles.grabber} onPointerDown={(e) => drag.start(e)}>
                <span />
              </div>
            )}
            <div className={styles.heading}>
              {title && (
                <h2 id={titleId} className={styles.title} onPointerDown={mobile ? (e) => drag.start(e) : undefined}>
                  {title}
                </h2>
              )}
              <IconButton
                className={styles.close}
                icon="close"
                iconSize={20}
                label={t.common.close}
                variant="soft"
                sound="soft"
                onClick={onClose}
              />
            </div>
            <div className={styles.content}>{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** Consistent placement for dialog decisions, with the primary action last. */
export function SheetActions({ children }: { children: ReactNode }) {
  return <div className={styles.actions}>{children}</div>;
}
