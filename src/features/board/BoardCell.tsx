import { pickupArc } from '@/features/physical/curl';
import physical from '@/features/physical/WallMotion.module.css';
import { animate, motion, useMotionValue, useTransform } from 'motion/react';
import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { feedback } from '@/features/sound/feedback';
import { spring } from '@/ui/motion';
import { Icon } from '@/ui/icons/Icon';
import { t } from '@/i18n';
import { exitHints, hintSwipe } from './exitHints';
import { rubberBand, type SwipeActions } from './swipe';
import type { Placement } from './layout';
import styles from './Board.module.css';

interface BoardCellProps {
  cellKey: string;
  measurementKey?: string;
  placement: Placement;
  isHeader: boolean;
  fixedHeight?: number;
  /**
   * False while the wall is rendering its initial notes at launch: cards mount
   * directly in their final position with no entrance offset or layout spring.
   */
  settled?: boolean;
  reduced?: boolean;
  /**
   * When false the card snaps to its slot. Off-screen cards must not run a
   * spring: dozens of simultaneous solvers drop the wall under 60fps.
   */
  glide?: boolean;
  /** Skip painting a measured card until it nears the viewport. */
  dormant?: boolean;
  /**
   * The card has left the wall and this copy only plays its exit (crumple into
   * the trash, fly up into the archive, dissolve into a stack) before the
   * board drops it. Ghosts are rare and short-lived; the live list never
   * waits for an exit, so scrolling a long wall stays cheap.
   */
  leaving?: boolean;
  /** Where a swiped-away card already is (px from its slot). */
  swipedTo?: number;
  dragging: boolean;
  /** This (dragged) card is hovering a merge target: it shrinks like a magnet pulls it. */
  merging?: boolean;
  /** Another card is about to be dropped into this one. */
  mergeTarget?: boolean;
  draggable: boolean;
  swipe?: SwipeActions;
  containerRef: RefObject<HTMLDivElement | null>;
  onMeasure(entries: [string, number][]): void;
  onTap(el: HTMLElement): void;
  onSelect?(): void;
  onSelectCancel?(): void;
  selectOnPress?: boolean;
  onDragStart(key: string): boolean;
  onDragMove(localX: number, localY: number): void;
  onDragEnd(): void;
  children: ReactNode;
}

const LONG_PRESS_MS = 320;
const SLOP_PX = 8;
const EDGE_PX = 84;

/**
 * One positioned card. Position lives in motion values (GPU transforms), so
 * layout changes glide on springs and dragging tracks the finger 1:1 with a
 * velocity-based tilt for a sense of inertia.
 */
export const BoardCell = memo(function BoardCell(props: BoardCellProps) {
  const {
    cellKey,
    placement,
    isHeader,
    fixedHeight,
    settled = true,
    reduced = false,
    glide = true,
    dormant = false,
    leaving = false,
    swipedTo = 0,
    dragging,
    merging,
    mergeTarget,
    draggable,
    swipe,
    selectOnPress,
    children,
  } = props;
  const ref = useRef<HTMLDivElement>(null);
  const x = useMotionValue(placement.x);
  const y = useMotionValue(placement.y);
  const grab = useRef<[number,number]>([.5,.5]);
  const liftedSheet = useRef<HTMLDivElement>(null);
  const lift = useMotionValue(1);
  const tilt = useMotionValue(0);
  // A ghost keeps the action it was created for, even after a rapid undo.
  const [leavingAs] = useState(() => leaving ? exitHints.get(cellKey) : undefined);
  const kind = reduced ? undefined : leavingAs;
  const destination = kind === 'archive' || kind === 'trash' ? kind : undefined;
  const swipeX = useMotionValue(swipedTo);
  useLayoutEffect(() => {
    if (!destination || !swipedTo) return;
    const slide = animate(swipeX, 0, {duration:.24,ease:[.22,.6,.35,1]});
    return () => slide.stop();
  },[destination,swipedTo,swipeX]);
  const threshold = Math.min(120, placement.width * 0.33);
  const revealOpacity = useTransform(swipeX, (v) => Math.min(1, Math.abs(v) / (threshold * 0.6)));
  const revealScale = useTransform(swipeX, (v) =>
    Math.abs(v) >= threshold ? 1.15 : 0.7 + (Math.abs(v) / threshold) * 0.3,
  );
  const hasSwipe = Boolean(swipe);
  const [swipeSide, setSwipeSide] = useState<'left' | 'right' | null>(null);
  const cb = useRef(props);
  cb.current = props;

  const mounted = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Snap synchronously on mount and while the initial board is settling, so
  // cards are already at their exact resting slot when the app opens.
  useLayoutEffect(() => {
    if (dragging) return;
    // Snap on mount, while the board is still settling, with reduced motion,
    // and for every card that is outside the glide window.
    if (!settled || reduced || !glide || !mounted.current) {
      x.set(placement.x);
      y.set(placement.y);
      mounted.current = settled;
    }
  }, [placement.x, placement.y, dragging, settled, reduced, glide, x, y]);

  // Glide to the new slot whenever the layout changes after launch (except while held).
  useEffect(() => {
    if (dragging || !settled || reduced || !glide) return;
    if (Math.abs(x.get() - placement.x) <= 0.5 && Math.abs(y.get() - placement.y) <= 0.5) {
      x.set(placement.x);
      y.set(placement.y);
      return;
    }
    const el = ref.current;
    el?.setAttribute('data-gliding', '');
    const glideSpring = { ...spring.smooth, restDelta: 0.5, restSpeed: 40 };
    const ax = animate(x, placement.x, glideSpring);
    const ay = animate(y, placement.y, glideSpring);
    let alive = true;
    const stopGlide = (): void => {
      if (alive) el?.removeAttribute('data-gliding');
    };
    void Promise.all([ax.finished, ay.finished]).then(stopGlide, stopGlide);
    return () => {
      alive = false;
      ax.stop();
      ay.stop();
      el?.removeAttribute('data-gliding');
    };
  }, [placement.x, placement.y, dragging, settled, x, y, reduced, glide]);

  // Magnet: the held card shrinks toward the target; release springs it back.
  useEffect(() => {
    if (!dragging || reduced) return;
    void animate(lift, merging ? 0.78 : 1.06, spring.jelly);
  }, [merging, dragging, lift, reduced]);

  // Report real height changes (content edits, fonts, images).
  useLayoutEffect(() => {
    const el = ref.current?.firstElementChild as HTMLElement | null;
    if (!el || fixedHeight) return;
    const ro = new ResizeObserver(([entry]) => {
      const h = entry?.borderBoxSize?.[0]?.blockSize ?? el.offsetHeight;
      if (h < 12) return;
      cb.current.onMeasure([[cellKey, h]]);
    });
    const initial = el.getBoundingClientRect().height;
    if (initial >= 12) cb.current.onMeasure([[cellKey, initial]]);
    ro.observe(el);
    return () => ro.disconnect();
  }, [cellKey, fixedHeight, props.measurementKey]);

  // Gesture state lives in a ref: it changes at pointer rate and must not re-render.
  const g = useRef({
    held: false,
    active: false,
    suppressClick: false,
    pressedSelection: false,
    longPressSelected: false,
    dragStart: null as (() => boolean) | null,
    timer: 0 as number | undefined,
    startX: 0,
    startY: 0,
    startScroll: 0,
    originX: 0,
    originY: 0,
    lastX: 0,
    lastY: 0,
    lastT: 0,
    raf: 0,
    swiping: false,
    swipeArmed: false,
    boardLeft: 0,
    boardTop: 0,
    boardScroll: Number.NaN,
  });

  useEffect(() => {
    const el = ref.current;
    if (!el || (!draggable && !hasSwipe)) return;
    const block = (e: Event): void => {
      if (g.current.active || g.current.held || g.current.swiping) e.preventDefault();
    };
    const noMenu = (e: Event): void => {
      if ((e as PointerEvent).pointerType !== 'mouse') e.preventDefault();
    };
    el.addEventListener('touchmove', block, { passive: false });
    el.addEventListener('contextmenu', noMenu);
    return () => {
      el.removeEventListener('touchmove', block);
      el.removeEventListener('contextmenu', noMenu);
    };
  }, [draggable, hasSwipe]);

  const follow = (clientX: number, clientY: number): void => {
    const s = g.current;
    const dx = clientX - s.startX;
    const dy = clientY - s.startY + (window.scrollY - s.startScroll);
    x.set(s.originX + dx);
    y.set(s.originY + dy);
    const now = performance.now();
    const dt = Math.max(1, now - s.lastT);
    const vx = (clientX - s.lastX) / dt;
    if (!reduced) tilt.set(Math.max(-9, Math.min(9, vx * 6)));
    s.lastX = clientX;
    s.lastY = clientY;
    s.lastT = now;
    // Reading layout on every pointer sample forces a reflow. The board only
    // moves when the page scrolls, so cache its origin until scrollY changes.
    if (s.boardScroll !== window.scrollY) {
      const rect = cb.current.containerRef.current?.getBoundingClientRect();
      if (rect) {
        s.boardLeft = rect.left;
        s.boardTop = rect.top;
        s.boardScroll = window.scrollY;
      }
    }
    cb.current.onDragMove(clientX - s.boardLeft, clientY - s.boardTop);
  };

  const autoScroll = (): void => {
    const s = g.current;
    if (!s.active) return;
    const vh = window.innerHeight;
    let speed = 0;
    if (s.lastY < EDGE_PX) speed = -((EDGE_PX - s.lastY) / EDGE_PX) * 18;
    else if (s.lastY > vh - EDGE_PX) speed = ((s.lastY - (vh - EDGE_PX)) / EDGE_PX) * 18;
    if (speed) {
      window.scrollBy(0, speed);
      follow(s.lastX, s.lastY);
    }
    s.raf = requestAnimationFrame(autoScroll);
  };

  useLayoutEffect(() => {
    const face = liftedSheet.current;
    if (!dragging || reduced || !face?.animate) return;
    const [u,v] = grab.current;
    const shapes = pickupArc(u,v,face.offsetWidth,face.offsetHeight);
    const bend = face.animate(shapes.map(clipPath => ({clipPath})), {
      duration:380, fill:'forwards', easing:'cubic-bezier(.22,.72,.3,1)',
    });
    return () => bend.cancel();
  },[dragging,reduced]);
  const activate = (clientX: number, clientY: number, startDrag = () => cb.current.onDragStart(cellKey)): void => {
    const s = g.current;
    if (!startDrag()) return;
    if (!reduced && ref.current) {
      const node = ref.current;
      const rect = node.getBoundingClientRect();
      const u = Math.max(0,Math.min(1,(clientX-rect.left)/rect.width));
      const v = Math.max(0,Math.min(1,(clientY-rect.top)/rect.height));
      grab.current = [u,v];
      node.style.setProperty('--pickup', u*100 + '% ' + v*100 + '%');
      node.style.setProperty('--hinge', (1-u)*100 + '% ' + (1-v)*100 + '%');
      node.style.setProperty('--pitch', ((v-.5)*12 || 2) + 'deg');
      node.style.setProperty('--roll', ((.5-u)*13 || -2) + 'deg');
    }
    s.active = true;
    s.suppressClick = true;
    s.startX = clientX;
    s.startY = clientY;
    s.startScroll = window.scrollY;
    s.originX = x.get();
    s.originY = y.get();
    s.lastX = clientX;
    s.lastY = clientY;
    s.lastT = performance.now();
    feedback('pick', clientX);
    if (!reduced) animate(lift, 1.06, spring.jelly);
    s.raf = requestAnimationFrame(autoScroll);
  };

  const finish = (): void => {
    const s = g.current;
    window.clearTimeout(s.timer);
    cancelAnimationFrame(s.raf);
    window.removeEventListener('pointerdown', cancelMultiTouch);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    if (s.active) {
      s.active = false;
      animate(lift, 1, spring.bouncy);
      animate(tilt, 0, spring.bouncy);
      feedback('drop', s.lastX);
      cb.current.onDragEnd();
    }
    if (s.swiping) {
      s.swiping = false;
      const v = swipeX.get();
      const action = v > 0 ? cb.current.swipe?.right : cb.current.swipe?.left;
      if (action && Math.abs(v) >= threshold) {
        if (!reduced && (action.icon === 'archive' || action.icon === 'trash')) {
          hintSwipe(cellKey, v);
          action.run();
          void animate(swipeX, 0, spring.bouncy);
          return;
        }
        void animate(swipeX, Math.sign(v) * placement.width * 1.1, { duration: 0.22, ease: [0.4, 0, 1, 1] }).then(
          () => {
            // If the card stays (e.g. unarchive shown in place), bring it back.
            // One that is leaving is replaced by a ghost that already knows it was swiped away.
            hintSwipe(cellKey, Math.sign(v) * placement.width * 1.1);
            action.run();
            requestAnimationFrame(() =>
              requestAnimationFrame(() => {
                if (mountedRef.current && !g.current.swiping) void animate(swipeX, 0, spring.bouncy);
              }),
            );
          },
        );
      } else {
        void animate(swipeX, 0, spring.bouncy);
      }
    }
  };

  const moveSwipe = (clientX: number): void => {
    const s = g.current;
    const raw = clientX - s.startX;
    const allowed = raw > 0 ? cb.current.swipe?.right : cb.current.swipe?.left;
    const dx = allowed ? rubberBand(raw, threshold) : raw * 0.15;
    swipeX.set(dx);
    const side = dx > 0 ? 'right' : dx < 0 ? 'left' : null;
    setSwipeSide((prev) => (prev === side ? prev : side));
    const armed = Boolean(allowed) && Math.abs(dx) >= threshold;
    if (armed !== s.swipeArmed) {
      s.swipeArmed = armed;
      feedback(armed ? 'pick' : 'soft', clientX);
    }
  };

  function onMove(e: PointerEvent): void {
    const s = g.current;
    if (s.pressedSelection) {
      if (Math.hypot(e.clientX - s.startX, e.clientY - s.startY) >= SLOP_PX) {
        s.pressedSelection = false;
        cb.current.onSelect?.(); // undo the preview when the finger starts scrolling
        finish();
      }
      return;
    }
    if (s.active) {
      follow(e.clientX, e.clientY);
      return;
    }
    if (s.swiping) {
      moveSwipe(e.clientX);
      return;
    }
    const dx = e.clientX - s.startX;
    const dy = e.clientY - s.startY;
    if (Math.hypot(dx, dy) < SLOP_PX) return;
    if (s.held && draggable) {
      s.held = false;
      if (s.longPressSelected) {
        s.longPressSelected = false;
        cb.current.onSelectCancel?.();
      }
      activate(s.startX, s.startY, s.dragStart ?? undefined);
      if (s.active) follow(e.clientX, e.clientY);
      return;
    }
    if (s.longPressSelected) {
      s.longPressSelected = false;
      cb.current.onSelectCancel?.();
    }
    if (e.pointerType === 'mouse') {
      if (draggable) activate(s.startX, s.startY);
      else finish();
    } else if (cb.current.swipe && Math.abs(dx) > Math.abs(dy) * 1.4) {
      // Horizontal finger movement: swipe-to-act.
      window.clearTimeout(s.timer);
      s.swiping = true;
      s.swipeArmed = false;
      s.suppressClick = true;
      moveSwipe(e.clientX);
      return;
    } else finish(); // A finger that moves before the long-press is a scroll.
    if (g.current.active) follow(e.clientX, e.clientY);
  }
  function onUp(): void {
    g.current.pressedSelection = false;
    g.current.held = false;
    g.current.longPressSelected = false;
    finish();
  }
  function cancelMultiTouch(e: PointerEvent): void {
    if (e.pointerType === 'touch' && !e.isPrimary) {
      g.current.suppressClick = true;
      onCancel();
    }
  }
  function onCancel(): void {
    if (g.current.pressedSelection) {
      g.current.pressedSelection = false;
      cb.current.onSelect?.();
    }
    if (g.current.longPressSelected) {
      g.current.longPressSelected = false;
      cb.current.onSelectCancel?.();
    }
    g.current.held = false;
    finish();
  }

  const onPointerDown = (e: React.PointerEvent): void => {
    if (
      !e.isPrimary ||
      (e.target as HTMLElement).closest('button,input,select,a,textarea,[data-card-control]') ||
      (!draggable && !swipe && !cb.current.onSelect) ||
      e.button !== 0
    )
      return;
    const s = g.current;
    s.held = false;
    s.startX = e.clientX;
    s.startY = e.clientY;
    s.suppressClick = false;
    const startDrag = cb.current.onDragStart;
    s.dragStart = () => startDrag(cellKey);
    if (selectOnPress && e.pointerType === 'touch' && cb.current.onSelect) {
      s.pressedSelection = true;
      s.suppressClick = true;
      feedback('pick', ref.current);
      cb.current.onSelect();
      window.addEventListener('pointerdown', cancelMultiTouch);
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      return;
    }
    window.addEventListener('pointerdown', cancelMultiTouch);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    if (e.pointerType !== 'mouse' && (draggable || cb.current.onSelect)) {
      s.timer = window.setTimeout(() => {
        s.held = true;
        if (cb.current.onSelect) {
          s.longPressSelected = true;
          s.suppressClick = true;
          feedback('pick', ref.current);
          cb.current.onSelect();
        }
      }, LONG_PRESS_MS);
    }
  };

  useEffect(() => () => finish(), []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <motion.div
      ref={ref}
      data-cell-key={cellKey}
      data-destination={destination}
      className={[styles.cell, destination ? physical.stage : '', draggable ? 'no-callout' : '', fixedHeight ? styles.fixed : ''].join(' ')}
      data-dragging={dragging || undefined}
      data-dormant={dormant || undefined}
      data-exiting={leaving || undefined}
      data-merge-target={mergeTarget || undefined}
      data-draggable={draggable || undefined}
      data-reduced={reduced || undefined}
      // An article, not a button: the card holds its own controls (checkboxes,
      // pin, menu) and buttons can't contain buttons. Enter or Space opens it.
      role={isHeader ? undefined : 'article'}
      data-tappable={isHeader ? undefined : ''}
      aria-keyshortcuts={isHeader ? undefined : 'Enter'}
      tabIndex={isHeader ? undefined : 0}
      style={{ x, y, width: placement.width, height: fixedHeight, scale: lift, rotate: tilt }}
      initial={settled && !reduced && !leaving ? { opacity: 0 } : false}
      animate={leaving ? 'leave' : { opacity: 1 }}
      variants={{
        // Swiped away: it is already off to the side, just let it go.
        leave: () =>
          // Only explicit actions (trash, archive, merge, swipe) play an exit. A card that
          // merely scrolled out of the window or was filtered away is removed at once.
          destination ? { opacity: 0, transition: { duration:.10, delay:.56 } } : Math.abs(swipeX.get()) > 1
            ? { opacity: 0, transition: { duration: 0.14 } }
            : exitHints.has(cellKey)
              ? { opacity: 0, transition: { duration: 0.3, delay: 0.12 } }
              : { opacity: 0, transition: { duration: 0 } },
      }}
      transition={{ duration: 0.22 }}
      onPointerDown={onPointerDown}
      onClick={(e) => {
        if (isHeader || (e.target as HTMLElement).closest('button,input,select,a,textarea,[data-card-control]')) return;
        if (g.current.suppressClick) {
          g.current.suppressClick = false;
          return;
        }
        feedback('tap', ref.current);
        cb.current.onTap(ref.current!);
      }}
      onKeyDown={(e) => {
        if (!isHeader && (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
          e.preventDefault();
          cb.current.onTap(ref.current!);
        }
      }}
    >
      {swipe && swipeSide && (swipeSide === 'right' ? swipe.right : swipe.left) && (
        <div
          className={styles.reveal}
          data-side={swipeSide}
          style={{ background: (swipeSide === 'right' ? swipe.right : swipe.left)!.color }}
          aria-hidden="true"
        >
          <motion.span style={{ opacity: revealOpacity, scale: revealScale }} className={styles.revealIcon}>
            <Icon name={(swipeSide === 'right' ? swipe.right : swipe.left)!.icon} size={26} strokeWidth={2.2} />
            <span>{(swipeSide === 'right' ? swipe.right : swipe.left)!.label}</span>
          </motion.span>
        </div>
      )}
      <motion.div style={{ x: swipeX, height: fixedHeight ? '100%' : undefined }}>
        <motion.div
          ref={liftedSheet}
          className={[styles.inner, dragging && !reduced ? physical.lift :
            destination === 'archive' ? physical.file : destination === 'trash' ? physical.crush : ''].join(' ')}
          variants={{
            // Never offset `y` on entrance: a vertical slide reads as a jump.
            hidden: isHeader ? { scale: 1, y: 0 } : { scale: 0.96, y: 0 },
            shown: {
              scale: 1,
              y: 0,
              transition: spring.smooth,
            },
            magnet: { scale: 1.06, y: 0, transition: spring.jelly },
            gone: () => {
              const kind = exitHints.get(cellKey);
              if (kind === 'merge') {
                return { scale: 0.3, opacity: 0, transition: { duration: 0.28, ease: [0.4, 0, 1, 1] } };
              }
              return { scale: 1, transition: { duration: 0 } };
            },
          }}
          initial={reduced || !settled || leaving ? false : 'hidden'}
          animate={leaving ? (reduced ? 'shown' : 'gone') : reduced ? 'shown' : mergeTarget ? 'magnet' : 'shown'}
        >
          {children}
          {mergeTarget && (
            <motion.span
              className={styles.mergeHint}
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={spring.jelly}
            >
              <Icon name="merge" size={15} strokeWidth={2.2} />
              {t.merge.hint}
            </motion.span>
          )}
        </motion.div>
      </motion.div>
    </motion.div>
  );
});
