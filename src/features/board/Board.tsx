import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { feedback } from '@/features/sound/feedback';
import { useIsMobile } from '@/ui/useMediaQuery';
import { useReducedEffects } from '@/ui/useReducedEffects';
import { BoardCell } from './BoardCell';
import { exitHints, swipedOut } from './exitHints';
import type { SwipeActions } from './swipe';
import {
  columnGeometry,
  computeLayout,
  hitTest,
  moveKey,
  type LayoutItem,
  type LayoutMode,
  type LayoutOptions,
} from './layout';
import { isDormant, motionMode, usableCardHeight } from './motionBudget';
import styles from './Board.module.css';

export interface BoardGroup<T> {
  key: string;
  title?: string;
  items: T[];
  reorderable: boolean;
}

interface BoardProps<T extends { id: string }> {
  groups: BoardGroup<T>[];
  mode: LayoutMode;
  /** False until storage has hydrated, so initial cards settle in place before animations arm. */
  ready?: boolean;
  itemVersion?(item: T): string;
  /** Best guess of an unmeasured card's height, so the first measurement hardly moves anything. */
  estimateHeight?(item: T, columnWidth: number, mode: LayoutMode): number;
  renderItem(item: T, mode: LayoutMode): ReactNode;
  renderHeader(title: string, groupKey: string): ReactNode;
  onOpen(item: T, el: HTMLElement): void;
  onReorder(groupKey: string, ids: string[]): void;
  /** Touch swipe actions for an item, if any. */
  swipeFor?(item: T): SwipeActions | undefined;
  /** Enables drop-onto-card merging. */
  onSelect?(item: T): void;
  onSelectCancel?(): void;
  /** Selection mode responds on touch-down; moving to scroll rolls it back. */
  selectOnPress?: boolean;
  onMerge?(sourceId: string, targetId: string): void;
}

/** Time a dragged card must rest on another's centre before they "magnet" together. */
const MERGE_DWELL_MS = 420;
/** Short grace so passing over an edge on the way to the centre doesn't reorder. */
const REORDER_DWELL_MS = 180;

const HEADER_PREFIX = '§';
/** Longest exit (a card crumpling into the trash) plus a little slack. */
const GHOST_MS = 700;

/** What one slot looked like when it last rendered, so an exit can replay it. */
interface ShownSlot<T> {
  cellKey: string;
  groupKey: string;
  header?: string;
  item?: T;
  mode: LayoutMode;
  measurementKey: string;
  placement: { x: number; y: number; width: number; height: number };
}
interface Ghost<T> extends ShownSlot<T> {
  id: string;
  swipedTo: number;
}

export function Board<T extends { id: string }>({
  groups,
  mode,
  ready = true,
  itemVersion,
  estimateHeight,
  renderItem,
  renderHeader,
  onOpen,
  onReorder,
  swipeFor,
  onMerge,
  onSelect,
  onSelectCancel,
  selectOnPress,
}: BoardProps<T>) {
  const mobile = useIsMobile();
  const reduced = useReducedEffects();
  const containerRef = useRef<HTMLDivElement>(null);
  const [windowRange, setWindowRange] = useState({ top: 0, bottom: 1600 });
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  useLayoutEffect(() => {
    let raf = 0;
    const update = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const top = -(containerRef.current?.getBoundingClientRect().top ?? 0);
        const vh = window.innerHeight;
        setWindowRange((prev) =>
          Math.abs(prev.top - top) < 240 && Math.abs(prev.bottom - top - vh) < 240 ? prev : { top, bottom: top + vh },
        );
      });
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);
  const anchorRef = useRef<{ key: string; top: number; scroll: number } | null>(null);
  const [width, setWidth] = useState(0);
  const [heights, setHeights] = useState<Map<string, number>>(() => new Map());
  const [settled, setSettled] = useState(false);
  const [drag, setDrag] = useState<{ key: string; group: string; order: string[]; merge: string | null } | null>(null);
  const pendingRef = useRef<{ target: string; kind: 'merge' | 'reorder'; timer: number } | null>(null);

  const options: LayoutOptions = useMemo(
    () => ({
      width,
      mode,
      gap: mobile ? 12 : 20,
      minColumnWidth: mobile
        ? Math.max(1, (width - (mode === 'grid' ? 24 : 12)) / (mode === 'grid' ? 3 : 2) - 0.01)
        : 204,
      maxColumns: mobile ? (mode === 'grid' ? 3 : 2) : 5,
      listMaxWidth: 640,
    }),
    [width, mode, mobile],
  );
  const { columnWidth } = columnGeometry(options);

  // Container width drives the column count.
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(([entry]) => entry && setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Flatten groups into layout order (respecting an in-progress drag order).
  const byId = useMemo(() => {
    const m = new Map<string, T>();
    groups.forEach((g) => g.items.forEach((i) => m.set(i.id, i)));
    return m;
  }, [groups]);

  const reorderableByGroup = useMemo(() => {
    const m = new Map<string, boolean>();
    groups.forEach((g) => m.set(g.key, g.reorderable));
    return m;
  }, [groups]);

  const flat = useMemo(() => {
    const rows: { key: string; group: string; header?: string }[] = [];
    for (const g of groups) {
      if (!g.items.length) continue;
      if (g.title) rows.push({ key: HEADER_PREFIX + g.key, group: g.key, header: g.title });
      const ids = drag?.group === g.key ? drag.order : g.items.map((i) => i.id);
      ids.forEach((id) => byId.has(id) && rows.push({ key: id, group: g.key }));
    }
    return rows;
  }, [groups, drag, byId]);

  const sizeKey = `${mode}:${Math.round(columnWidth)}`;
  const versions = useMemo(
    () => new Map(flat.map((r) => [r.key, r.header ?? itemVersion?.(byId.get(r.key)!) ?? ''])),
    [flat, byId, itemVersion],
  );
  /** One precomputed height-cache key per row, rebuilt only when the rows or the column size change. */
  const cacheKeys = useMemo(
    () => new Map(flat.map((r) => [r.key, `${sizeKey}|${r.key}|${versions.get(r.key)}`])),
    [flat, sizeKey, versions],
  );
  const heightsRef = useRef(heights);
  heightsRef.current = heights;
  const versionsRef = useRef(versions);
  versionsRef.current = versions;

  const pendingHeightsRef = useRef<Map<string, number>>(new Map());
  const heightRafRef = useRef(0);

  const flushHeights = useCallback(() => {
    heightRafRef.current = 0;
    const batch = pendingHeightsRef.current;
    if (!batch.size) return;
    const entries = [...batch.entries()];
    batch.clear();

    if (
      !entries.some(
        ([key, h]) =>
          usableCardHeight(h) &&
          Math.abs((heightsRef.current.get(`${sizeKey}|${key}|${versionsRef.current.get(key)}`) ?? -1) - h) > 0.5,
      )
    )
      return;

    if (!anchorRef.current) {
      const cells = containerRef.current?.querySelectorAll<HTMLElement>('[data-cell-key]') ?? [];
      for (const cell of cells) {
        const rect = cell.getBoundingClientRect();
        if (rect.top >= 0 && rect.top < window.innerHeight && !cell.dataset.cellKey?.startsWith(HEADER_PREFIX)) {
          anchorRef.current = { key: cell.dataset.cellKey!, top: rect.top, scroll: window.scrollY };
          break;
        }
      }
    }

    setHeights((prev) => {
      const next = new Map(prev);
      let changed = false;
      for (const [key, h] of entries) {
        const cacheKey = `${sizeKey}|${key}|${versionsRef.current.get(key)}`;
        if (Math.abs((next.get(cacheKey) ?? -1) - h) > 0.5 && usableCardHeight(h)) {
          next.set(cacheKey, h);
          changed = true;
        }
      }
      // Retain measurements across view switches, with a bounded cache.
      while (next.size > 4000) next.delete(next.keys().next().value!);
      return changed ? next : prev;
    });
  }, [sizeKey]);

  useEffect(() => () => cancelAnimationFrame(heightRafRef.current), []);

  const commitHeights = useCallback(
    (entries: [string, number][]) => {
      let queued = false;
      for (const [key, h] of entries) {
        if (
          usableCardHeight(h) &&
          Math.abs((heightsRef.current.get(`${sizeKey}|${key}|${versionsRef.current.get(key)}`) ?? -1) - h) > 0.5
        ) {
          pendingHeightsRef.current.set(key, h);
          queued = true;
        }
      }
      if (queued && !heightRafRef.current) {
        heightRafRef.current = requestAnimationFrame(flushHeights);
      }
    },
    [sizeKey, flushHeights],
  );

  // Keep initial cards motionless at their final coordinates while hydration,
  // web fonts and the launch splash finish; arm springs only afterwards.
  useEffect(() => {
    if (settled || !ready || !width) return;
    let alive = true;
    let timer = 0;
    let raf = 0;
    const fonts =
      typeof document !== 'undefined' && document.fonts
        ? Promise.race([document.fonts.ready, new Promise((r) => window.setTimeout(r, 1500))])
        : Promise.resolve();
    void fonts.then(() => {
      if (!alive) return;
      const splashWait = Math.max(0, 1200 - performance.now());
      timer = window.setTimeout(() => {
        raf = requestAnimationFrame(() => {
          if (alive) setSettled(true);
        });
      }, splashWait);
    });
    return () => {
      alive = false;
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [settled, ready, width]);

  const layout = useMemo(() => {
    const items: LayoutItem[] = flat.map((r) => {
      // The guess is only worked out for rows that have not been measured yet.
      const height =
        heights.get(cacheKeys.get(r.key)!) ??
        (r.header ? 44 : (estimateHeight?.(byId.get(r.key)!, columnWidth, mode) ?? 240));
      return { key: r.key, height, span: r.header ? 'full' : undefined };
    });
    return computeLayout(items, options);
  }, [flat, heights, cacheKeys, options, estimateHeight, byId, columnWidth, mode]);

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    anchorRef.current = null;
    if (!anchor || drag || Math.abs(window.scrollY - anchor.scroll) > 2) return;
    const cell = containerRef.current?.querySelector<HTMLElement>(`[data-cell-key="${CSS.escape(anchor.key)}"]`);
    if (cell) {
      const delta = cell.getBoundingClientRect().top - anchor.top;
      if (Math.abs(delta) > 1) window.scrollBy(0, delta);
    }
  }, [layout, drag]);

  // --- Drag & drop reordering --------------------------------------------
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const dragRef = useRef(drag);
  dragRef.current = drag;

  const startDrag = useCallback(
    (key: string) => {
      const row = flat.find((r) => r.key === key);
      const group = groups.find((g) => g.key === row?.group);
      if (!row || !group?.reorderable) return false;
      setDrag({ key, group: group.key, order: group.items.map((i) => i.id), merge: null });
      return true;
    },
    [flat, groups],
  );

  const clearPending = (): void => {
    if (pendingRef.current) window.clearTimeout(pendingRef.current.timer);
    pendingRef.current = null;
  };

  const canMerge = Boolean(onMerge);
  const moveDrag = useCallback(
    (localX: number, localY: number) => {
      const d = dragRef.current;
      if (!d) return;
      const placements = layoutRef.current.placements;
      const underPointer = (() => {
        for (const [id, p] of placements) {
          if (id.startsWith(HEADER_PREFIX)) continue;
          if (localX >= p.x && localX < p.x + p.width && localY >= p.y && localY < p.y + p.height) return id;
        }
        return undefined;
      })();
      const target = underPointer ?? hitTest(placements, d.order, localX, localY);
      if (!target || target === d.key) {
        clearPending();
        if (d.merge) setDrag({ ...d, merge: null });
        return;
      }
      const reorder = (cur: NonNullable<typeof d>): void => {
        const order = moveKey(cur.order, cur.key, target);
        if (order.join() !== cur.order.join() || cur.merge) setDrag({ ...cur, order, merge: null });
      };
      if (!canMerge) return reorder(d);

      // Centre of a card = merge (after a short rest); edges = reorder.
      const p = layoutRef.current.placements.get(target);
      const fx = p ? (localX - p.x) / p.width : 0;
      const fy = p ? (localY - p.y) / p.height : 0;
      const kind = fx > 0.22 && fx < 0.78 && fy > 0.18 && fy < 0.82 ? 'merge' : 'reorder';
      if (d.merge === target && kind === 'merge') return;
      if (d.merge && (d.merge !== target || kind !== 'merge')) setDrag({ ...d, merge: null });
      if (pendingRef.current?.target === target && pendingRef.current.kind === kind) return;
      clearPending();
      pendingRef.current = {
        target,
        kind,
        timer: window.setTimeout(
          () => {
            pendingRef.current = null;
            const cur = dragRef.current;
            if (!cur) return;
            if (kind === 'merge') {
              setDrag({ ...cur, merge: target });
              feedback('pick');
            } else reorder(cur);
          },
          kind === 'merge' ? MERGE_DWELL_MS : REORDER_DWELL_MS,
        ),
      };
    },
    [canMerge],
  );

  const endDrag = useCallback(() => {
    const d = dragRef.current;
    clearPending();
    if (!d) return;
    setDrag(null);
    if (d.merge && onMerge) return onMerge(d.key, d.merge);
    const original = groups
      .find((g) => g.key === d.group)
      ?.items.map((i) => i.id)
      .join();
    if (original !== d.order.join()) onReorder(d.group, d.order);
  }, [groups, onReorder, onMerge]);

  // --- Exits ---------------------------------------------------------------
  // A card removed by an explicit action (trash, archive, merge, swipe) leaves
  // a short-lived ghost that plays its exit. The live list never waits for it:
  // keeping every card behind an exit-aware wrapper made scrolling a long wall
  // visibly heavier, and cards that merely scroll away or get filtered out
  // should not animate anyway.
  const [ghosts, setGhosts] = useState<Ghost<T>[]>([]);
  const shownRef = useRef(new Map<string, ShownSlot<T>>());
  const shownNow = new Map<string, ShownSlot<T>>();
  const dropGhost = useCallback((id: string) => setGhosts((g) => g.filter((x) => x.id !== id)), []);
  useLayoutEffect(() => {
    const before = shownRef.current;
    const leaving: Ghost<T>[] = [];
    before.forEach((slot, key) => {
      if (shownNow.has(key) || !(exitHints.has(key) || swipedOut.has(key))) return;
      leaving.push({ ...slot, id: `${key}@${performance.now()}`, swipedTo: swipedOut.get(key) ?? 0 });
    });
    shownRef.current = shownNow;
    if (leaving.length) setGhosts((g) => [...g, ...leaving]);
  });

  return (
    <div
      ref={containerRef}
      className={styles.board}
      style={{ height: layout.height }}
      onFocusCapture={(e) => {
        const key = (e.target as HTMLElement).closest<HTMLElement>('[data-cell-key]')?.dataset.cellKey ?? null;
        if (key !== focusedKey) setFocusedKey(key);
      }}
      onBlurCapture={(e) => {
        if (!containerRef.current?.contains(e.relatedTarget as Node | null)) setFocusedKey(null);
      }}
    >
      {flat.map((r) => {
        const p = layout.placements.get(r.key);
        if (!p) return null;
        const focused = focusedKey === r.key;
        const held = drag?.key === r.key;
        const measured = heights.has(cacheKeys.get(r.key)!);
        const glide =
          motionMode({
            y: p.y,
            height: p.height,
            viewTop: windowRange.top,
            viewBottom: windowRange.bottom,
            held,
            reduced,
          }) === 'glide';
        const dormant = isDormant({
          y: p.y,
          height: p.height,
          viewTop: windowRange.top,
          viewBottom: windowRange.bottom,
          held,
          focused,
          measured,
        });
        if (
          drag?.key !== r.key &&
          !focused &&
          (p.y + p.height < windowRange.top - 900 || p.y > windowRange.bottom + 900)
        )
          return null;
        const item = r.header ? undefined : byId.get(r.key);
        const measurementKey = `${sizeKey}|${versions.get(r.key)}`;
        shownNow.set(r.key, {
          cellKey: r.key,
          groupKey: r.group,
          header: r.header,
          item,
          mode,
          measurementKey,
          placement: p,
        });
        return (
          <BoardSlot
            key={r.key}
            cellKey={r.key}
            groupKey={r.group}
            header={r.header}
            item={item}
            mode={mode}
            measurementKey={measurementKey}
            placement={p}
            settled={settled}
            reduced={reduced}
            glide={glide}
            dormant={dormant}
            dragging={drag?.key === r.key}
            merging={drag?.key === r.key && Boolean(drag.merge)}
            mergeTarget={drag?.merge === r.key}
            draggable={!r.header && Boolean(reorderableByGroup.get(r.group))}
            containerRef={containerRef}
            onMeasure={commitHeights}
            onOpen={onOpen}
            onSelectItem={onSelect}
            onSelectCancel={onSelectCancel}
            selectOnPress={selectOnPress}
            swipeFor={swipeFor}
            renderItem={renderItem}
            renderHeader={renderHeader}
            onDragStart={startDrag}
            onDragMove={moveDrag}
            onDragEnd={endDrag}
          />
        );
      })}
      {ghosts.map((g) => (
        <GhostSlot
          key={g.id}
          ghost={g}
          settled={settled}
          reduced={reduced}
          containerRef={containerRef}
          renderItem={renderItem}
          renderHeader={renderHeader}
          onDone={dropGhost}
        />
      ))}
    </div>
  );
}

/** One exit, played on a copy of the card that already left the list. */
function GhostSlot<T extends { id: string }>({
  ghost,
  settled,
  reduced,
  containerRef,
  renderItem,
  renderHeader,
  onDone,
}: {
  ghost: Ghost<T>;
  settled: boolean;
  reduced: boolean;
  containerRef: React.RefObject<HTMLDivElement | null>;
  renderItem(item: T, mode: LayoutMode): ReactNode;
  renderHeader(title: string, groupKey: string): ReactNode;
  onDone(id: string): void;
}) {
  useEffect(() => {
    const timer = window.setTimeout(() => onDone(ghost.id), GHOST_MS);
    return () => window.clearTimeout(timer);
  }, [ghost.id, onDone]);
  return (
    <BoardSlot
      {...ghost}
      settled={settled}
      reduced={reduced}
      glide={false}
      dormant={false}
      leaving
      dragging={false}
      merging={false}
      mergeTarget={false}
      draggable={false}
      containerRef={containerRef}
      onMeasure={noop}
      onOpen={noop}
      renderItem={renderItem}
      renderHeader={renderHeader}
      onDragStart={() => false}
      onDragMove={noop}
      onDragEnd={noop}
    />
  );
}

function noop(): void {}

interface BoardSlotProps<T extends { id: string }> {
  cellKey: string;
  groupKey: string;
  header?: string;
  item?: T;
  mode: LayoutMode;
  measurementKey: string;
  placement: { x: number; y: number; width: number; height: number };
  settled: boolean;
  reduced: boolean;
  glide: boolean;
  dormant: boolean;
  leaving?: boolean;
  swipedTo?: number;
  dragging: boolean;
  merging: boolean;
  mergeTarget: boolean;
  draggable: boolean;
  containerRef: React.RefObject<HTMLDivElement | null>;
  onMeasure(entries: [string, number][]): void;
  onOpen(item: T, el: HTMLElement): void;
  onSelectItem?(item: T): void;
  onSelectCancel?(): void;
  selectOnPress?: boolean;
  swipeFor?(item: T): SwipeActions | undefined;
  renderItem(item: T, mode: LayoutMode): ReactNode;
  renderHeader(title: string, groupKey: string): ReactNode;
  onDragStart(key: string): boolean;
  onDragMove(localX: number, localY: number): void;
  onDragEnd(): void;
}

function sameSlotProps<T extends { id: string }>(a: BoardSlotProps<T>, b: BoardSlotProps<T>): boolean {
  return (
    a.cellKey === b.cellKey &&
    a.groupKey === b.groupKey &&
    a.header === b.header &&
    a.item === b.item &&
    a.mode === b.mode &&
    a.measurementKey === b.measurementKey &&
    a.placement.x === b.placement.x &&
    a.placement.y === b.placement.y &&
    a.placement.width === b.placement.width &&
    a.placement.height === b.placement.height &&
    a.settled === b.settled &&
    a.reduced === b.reduced &&
    a.glide === b.glide &&
    a.dormant === b.dormant &&
    a.leaving === b.leaving &&
    a.dragging === b.dragging &&
    a.merging === b.merging &&
    a.mergeTarget === b.mergeTarget &&
    a.draggable === b.draggable &&
    a.onMeasure === b.onMeasure &&
    a.onOpen === b.onOpen &&
    a.onSelectItem === b.onSelectItem &&
    a.onSelectCancel === b.onSelectCancel &&
    a.selectOnPress === b.selectOnPress &&
    a.swipeFor === b.swipeFor &&
    a.renderItem === b.renderItem &&
    a.renderHeader === b.renderHeader &&
    a.onDragStart === b.onDragStart &&
    a.onDragMove === b.onDragMove &&
    a.onDragEnd === b.onDragEnd
  );
}

const BoardSlot = memo(function BoardSlot<T extends { id: string }>({
  cellKey,
  groupKey,
  header,
  item,
  mode,
  measurementKey,
  placement,
  settled,
  reduced,
  glide,
  dormant,
  leaving,
  swipedTo,
  dragging,
  merging,
  mergeTarget,
  draggable,
  containerRef,
  onMeasure,
  onOpen,
  onSelectItem,
  onSelectCancel,
  selectOnPress,
  swipeFor,
  renderItem,
  renderHeader,
  onDragStart,
  onDragMove,
  onDragEnd,
}: BoardSlotProps<T>) {
  const handleTap = useCallback(
    (el: HTMLElement) => {
      if (!header && item) onOpen(item, el);
    },
    [header, item, onOpen],
  );
  const handleSelect = useMemo(
    () => (header || !item || !onSelectItem ? undefined : () => onSelectItem(item)),
    [header, item, onSelectItem],
  );
  const swipe = useMemo(() => (header || !item ? undefined : swipeFor?.(item)), [header, item, swipeFor]);
  const content = useMemo(
    () => (header ? renderHeader(header, groupKey) : item ? renderItem(item, mode) : null),
    [header, groupKey, item, mode, renderHeader, renderItem],
  );

  return (
    <BoardCell
      cellKey={cellKey}
      measurementKey={measurementKey}
      placement={placement}
      isHeader={!!header}
      settled={settled}
      reduced={reduced}
      glide={glide}
      dormant={dormant}
      leaving={leaving}
      swipedTo={swipedTo}
      swipe={swipe}
      dragging={dragging}
      merging={merging}
      mergeTarget={mergeTarget}
      draggable={draggable}
      containerRef={containerRef}
      onMeasure={onMeasure}
      onTap={handleTap}
      onSelect={handleSelect}
      onSelectCancel={onSelectCancel}
      selectOnPress={selectOnPress}
      onDragStart={onDragStart}
      onDragMove={onDragMove}
      onDragEnd={onDragEnd}
    >
      {content}
    </BoardCell>
  );
}, sameSlotProps) as <T extends { id: string }>(props: BoardSlotProps<T>) => ReactNode;
