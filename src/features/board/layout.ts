/**
 * Pure layout engine shared by every view mode. Given measured item heights
 * it returns absolute placements, so cards can be moved with GPU transforms
 * (and animated with springs) instead of reflowing the document.
 */

export type LayoutMode = 'masonry' | 'grid' | 'list';

export interface LayoutItem {
  key: string;
  height: number;
  /** Full-width rows (section headers) break the flow across all columns. */
  span?: 'full';
}

export interface LayoutOptions {
  width: number;
  mode: LayoutMode;
  gap: number;
  minColumnWidth: number;
  maxColumns: number;
  listMaxWidth: number;
  /**
   * Keep this column width instead of stretching to fill: while the desktop
   * editor is docked the wall loses columns, but cards keep their size and
   * just glide aside (no card suddenly doubling in size under the morph).
   */
  fixedColumnWidth?: number;
}

export interface Placement {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutResult {
  placements: Map<string, Placement>;
  height: number;
  columnWidth: number;
  columns: number;
}

export function columnGeometry(opts: LayoutOptions): { columns: number; columnWidth: number; offsetX: number } {
  if (opts.mode === 'list') {
    const w = Math.min(opts.width, opts.listMaxWidth);
    return { columns: 1, columnWidth: w, offsetX: Math.round((opts.width - w) / 2) };
  }
  if (opts.fixedColumnWidth) {
    const cw = Math.min(opts.fixedColumnWidth, opts.width);
    const n = Math.floor((opts.width + opts.gap) / (cw + opts.gap));
    return { columns: Math.max(1, Math.min(opts.maxColumns, n)), columnWidth: cw, offsetX: 0 };
  }
  const fit = Math.floor((opts.width + opts.gap) / (opts.minColumnWidth + opts.gap));
  const columns = Math.max(1, Math.min(opts.maxColumns, fit));
  const columnWidth = (opts.width - opts.gap * (columns - 1)) / columns;
  return { columns, columnWidth, offsetX: 0 };
}

export function computeLayout(items: readonly LayoutItem[], opts: LayoutOptions): LayoutResult {
  const { columns, columnWidth, offsetX } = columnGeometry(opts);
  const placements = new Map<string, Placement>();
  const fullWidth = opts.mode === 'list' ? columnWidth : opts.width;
  const colX = (c: number): number => offsetX + c * (columnWidth + opts.gap);

  if (opts.mode === 'grid') {
    let y = 0;
    let row: LayoutItem[] = [];
    const flushRow = (): void => {
      if (!row.length) return;
      const h = Math.max(...row.map((i) => i.height));
      row.forEach((item, c) => placements.set(item.key, { x: colX(c), y, width: columnWidth, height: h }));
      y += h + opts.gap;
      row = [];
    };
    for (const item of items) {
      if (item.span === 'full') {
        flushRow();
        placements.set(item.key, { x: offsetX, y, width: fullWidth, height: item.height });
        y += item.height + opts.gap;
        continue;
      }
      row.push(item);
      if (row.length === columns) flushRow();
    }
    flushRow();
    return { placements, height: Math.max(0, y - opts.gap), columnWidth, columns };
  }

  // Masonry (list is masonry with one column): place each item in the shortest column.
  const heights = new Array<number>(columns).fill(0);
  for (const item of items) {
    if (item.span === 'full') {
      const y = Math.max(...heights);
      placements.set(item.key, { x: offsetX, y, width: fullWidth, height: item.height });
      heights.fill(y + item.height + opts.gap);
      continue;
    }
    let c = 0;
    for (let i = 1; i < columns; i++) if (heights[i]! < heights[c]! - 0.5) c = i;
    placements.set(item.key, { x: colX(c), y: heights[c]!, width: columnWidth, height: item.height });
    heights[c] = heights[c]! + item.height + opts.gap;
  }
  return { placements, height: Math.max(0, Math.max(...heights) - opts.gap), columnWidth, columns };
}

/** Index of the placement under a point, restricted to `keys`. Falls back to the nearest centre. */
export function hitTest(
  placements: Map<string, Placement>,
  keys: readonly string[],
  px: number,
  py: number,
): string | null {
  let best: string | null = null;
  let bestDist = Infinity;
  for (const key of keys) {
    const p = placements.get(key);
    if (!p) continue;
    if (px >= p.x && px <= p.x + p.width && py >= p.y && py <= p.y + p.height) return key;
    const dx = p.x + p.width / 2 - px;
    const dy = p.y + p.height / 2 - py;
    const d = dx * dx + dy * dy;
    if (d < bestDist) {
      bestDist = d;
      best = key;
    }
  }
  return best;
}

/** Moves `key` to the position of `target` within `order`. */
export function moveKey(order: readonly string[], key: string, target: string): string[] {
  const from = order.indexOf(key);
  const to = order.indexOf(target);
  if (from < 0 || to < 0 || from === to) return [...order];
  const next = [...order];
  next.splice(from, 1);
  next.splice(to, 0, key);
  return next;
}
