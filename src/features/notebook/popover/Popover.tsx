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
 * Closes on a tap outside, Escape, or when the window resizes or scrolls,
 * except while one of its fields is being typed in: the phone keyboard
 * resizes and scrolls the window then, so the card moves above it instead.
 */
export function Popover({ open, anchor, onClose, label, children, width = 280 }: PopoverProps) {
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; above: boolean } | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const place = useRef<() => void>(() => {});
  place.current = (): void => {
    const a = anchor.current?.getBoundingClientRect();
    const p = panel.current;
    if (!a || !p) return;
    const h = p.offsetHeight;
    const vw = window.innerWidth;
    // The visible part of the page: with the phone keyboard up it is shorter, and on iOS also shifted.
    const vv = window.visualViewport;
    const vTop = vv?.offsetTop ?? 0;
    const vBottom = vTop + (vv?.height ?? window.innerHeight);
    const above = a.bottom + GAP + h > vBottom - MARGIN && a.top - GAP - h > vTop + MARGIN;
    const left = Math.min(Math.max(MARGIN, a.left + a.width / 2 - width / 2), vw - width - MARGIN);
    const want = above ? a.top - GAP - h : a.bottom + GAP;
    const top = Math.max(vTop + MARGIN, Math.min(want, vBottom - h - MARGIN));
    setPos({ left, top, above });
  };

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    place.current();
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
    // Typing in one of its fields: the keyboard opening (or iOS scrolling the
    // field into view) must not close it, only move it where it can be seen.
    const typing = (): boolean => {
      const el = document.activeElement;
      return !!el && !!panel.current?.contains(el) && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA');
    };
    const away = (): void => {
      if (typing()) place.current();
      else closeRef.current();
    };
    const follow = (): void => {
      if (typing()) place.current();
    };
    const vv = window.visualViewport;
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('resize', away);
    window.addEventListener('scroll', away, { passive: true });
    vv?.addEventListener('resize', follow);
    vv?.addEventListener('scroll', follow);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', away);
      window.removeEventListener('scroll', away);
      vv?.removeEventListener('resize', follow);
      vv?.removeEventListener('scroll', follow);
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
