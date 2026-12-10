import { AnimatePresence } from 'motion/react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { feedback } from '@/features/sound/feedback';
import { useIsMobile } from '@/ui/useMediaQuery';
import { BoardCell } from './BoardCell';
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
  renderItem(item: T, mode: LayoutMode): ReactNode;
  renderHeader(title: string, groupKey: string): ReactNode;
  onOpen(item: T, el: HTMLElement): void;
  onReorder(groupKey: string, ids: string[]): void;
  /** Touch swipe actions for an item, if any. */
  swipeFor?(item: T): SwipeActions | undefined;
  /** Enables drop-onto-card merging. */
  onSelect?(item: T): void;
  onMerge?(sourceId: string, targetId: string): void;
}

/** Time a dragged card must rest on another's centre before they "magnet" together. */
const MERGE_DWELL_MS = 420;
/** Short grace so passing over an edge on the way to the centre doesn't reorder. */
const REORDER_DWELL_MS = 180;

const HEADER_PREFIX = '§';

export function Board<T extends { id: string }>({
  groups,
  mode,
  ready = true,
  renderItem,
  renderHeader,
  onOpen,
  onReorder,
  swipeFor,
  onMerge,
  onSelect,
}: BoardProps<T>) {
  const mobile = useIsMobile();
  const containerRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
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
  const heightOf = useCallback((key: string) => heights.get(`${sizeKey}|${key}`), [heights, sizeKey]);
  const unmeasured = flat.filter((r) => heightOf(r.key) === undefined);

  const commitHeights = useCallback(
    (entries: [string, number][]) => {
      setHeights((prev) => {
        let changed = false;
        const next = new Map([...prev].filter(([k]) => k.startsWith(`${sizeKey}|`)));
        if (next.size !== prev.size) changed = true;
        for (const [key, h] of entries) {
          const k = `${sizeKey}|${key}`;
          if (Math.abs((next.get(k) ?? -1) - h) > 0.5) {
            next.set(k, h);
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    },
    [sizeKey],
  );

  // Off-screen measurement of new items, before paint, so they appear in place.
  useLayoutEffect(() => {
    const host = measureRef.current;
    if (!host || !unmeasured.length || !width) return;
    const entries: [string, number][] = [];
    host.querySelectorAll<HTMLElement>('[data-measure]').forEach((el) => {
      entries.push([el.dataset.measure!, el.offsetHeight]);
    });
    commitHeights(entries);
  });

  // Keep initial cards motionless at their final coordinates while hydration,
  // web fonts and the launch splash finish; arm springs only afterwards.
  useEffect(() => {
    if (settled || !ready || !width || unmeasured.length > 0) return;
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
  }, [settled, ready, width, unmeasured.length]);

  const layout = useMemo(() => {
    const items: LayoutItem[] = flat
      .filter((r) => heightOf(r.key) !== undefined)
      .map((r) => ({ key: r.key, height: heightOf(r.key)!, span: r.header ? 'full' : undefined }));
    return computeLayout(items, options);
  }, [flat, heightOf, options]);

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
      const underPointer = [...placements].find(
        ([id, p]) =>
          !id.startsWith(HEADER_PREFIX) &&
          localX >= p.x &&
          localX < p.x + p.width &&
          localY >= p.y &&
          localY < p.y + p.height,
      );
      const target = underPointer?.[0] ?? hitTest(placements, d.order, localX, localY);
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

  return (
    <div ref={containerRef} className={styles.board} data-tilt-scope="" style={{ height: layout.height }}>
      <div ref={measureRef} className={styles.measure} aria-hidden="true">
        {unmeasured.map((r) => (
          <div key={r.key} data-measure={r.key} style={{ width: r.header ? width : columnWidth }}>
            {r.header ? renderHeader(r.header, r.group) : renderItem(byId.get(r.key)!, mode)}
          </div>
        ))}
      </div>
      <AnimatePresence>
        {flat.map((r) => {
          const p = layout.placements.get(r.key);
          if (!p) return null;
          return (
            <BoardCell
              key={r.key}
              cellKey={r.key}
              placement={p}
              isHeader={!!r.header}
              settled={settled}
              swipe={r.header ? undefined : swipeFor?.(byId.get(r.key)!)}
              dragging={drag?.key === r.key}
              merging={drag?.key === r.key && Boolean(drag.merge)}
              mergeTarget={drag?.merge === r.key}
              draggable={!r.header && !!groups.find((g) => g.key === r.group)?.reorderable}
              containerRef={containerRef}
              onMeasure={commitHeights}
              onTap={(el) => !r.header && onOpen(byId.get(r.key)!, el)}
              onSelect={r.header || !onSelect ? undefined : () => onSelect(byId.get(r.key)!)}
              onDragStart={startDrag}
              onDragMove={moveDrag}
              onDragEnd={endDrag}
            >
              {r.header ? renderHeader(r.header, r.group) : renderItem(byId.get(r.key)!, mode)}
            </BoardCell>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
