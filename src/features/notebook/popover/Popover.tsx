import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { spring } from '@/ui/motion';
import styles from './Popover.module.css';

interface PopoverProps {
  open: boolean;
  anchor: RefObject<HTMLElement | null>;
  onClose(): void;
  /** Accessible name of the panel. */
  label: string;
  children: ReactNode;
  width?: number;
}

const GAP = 8;
const MARGIN = 10;

/**
 * A small card of the planner's paper, anchored to the control that opened it:
 * below it when there is room, otherwise above, always inside the window.
 * Closes on a tap outside, Escape, or when the window resizes or scrolls.
 */
export function Popover({ open, anchor, onClose, label, children, width = 280 }: PopoverProps) {
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; above: boolean } | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const place = (): void => {
      const a = anchor.current?.getBoundingClientRect();
      const p = panel.current;
      if (!a || !p) return;
      const h = p.offsetHeight;
      const vw = window.innerWidth;
      const vh = window.visualViewport?.height ?? window.innerHeight;
      const above = a.bottom + GAP + h > vh - MARGIN && a.top - GAP - h > MARGIN;
      const left = Math.min(Math.max(MARGIN, a.left + a.width / 2 - width / 2), vw - width - MARGIN);
      setPos({ left, top: above ? a.top - GAP - h : Math.min(a.bottom + GAP, vh - h - MARGIN), above });
    };
    place();
  }, [open, anchor, width]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent): void => {
      const target = e.target as Node;
      if (panel.current?.contains(target) || anchor.current?.contains(target)) return;
      closeRef.current();
    };
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      }
    };
    const away = (): void => closeRef.current();
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('resize', away);
    window.addEventListener('scroll', away, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', away);
      window.removeEventListener('scroll', away);
    };
  }, [open, anchor]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={panel}
          role="dialog"
          data-notebook-popover=""
          aria-label={label}
          className={styles.card}
          style={{ width, left: pos?.left ?? -9999, top: pos?.top ?? 0, transformOrigin: pos?.above ? '50% 100%' : '50% 0%' }}
          initial={{ opacity: 0, scale: 0.94, y: pos?.above ? 6 : -6 }}
          animate={{ opacity: pos ? 1 : 0, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.14 } }}
          transition={spring.snappy}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
