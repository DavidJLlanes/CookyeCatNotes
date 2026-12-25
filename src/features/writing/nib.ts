import type { PenPoint, PenStroke } from '@/core/writing';

export const PEN_WIDTH = 640;
export const PEN_HEIGHT = 300;

// An angled nib deposits more ink on a downstroke. With no pen pressure,
// velocity provides a lighter upstroke and a heavier slow curve.
export function nibPoint(x: number, y: number, elapsed: number, pressure: number | null, previous?: PenPoint): PenPoint {
  const dx = x - (previous?.[0] ?? x);
  const dy = y - (previous?.[1] ?? y);
  const distance = Math.hypot(dx, dy);
  const angle = distance ? Math.abs((dy * 0.87 + dx * 0.49) / distance) : 0.55;
  const speed = distance / Math.max(1, elapsed);
  const load = pressure === null ? 1 / (1 + speed * 0.32) : Math.max(0, Math.min(1, pressure));
  const radius = (0.65 + 1.65 * angle) * (0.58 + 1.12 * load);
  return [Math.round(x), Math.round(y), Math.round(10 * (previous ? previous[2] * 0.36 + radius * 0.64 : radius)) / 10];
}

type XY = [number, number];
const round = (n: number) => Math.round(n * 10) / 10;

function curve(side: XY[]): string {
  let d = 'L' + side[0];
  for (let i = 1; i < side.length; i++) {
    const [x, y] = side[i - 1]!;
    const [u, v] = side[i]!;
    d += 'Q' + x + ' ' + y + ' ' + round((x + u) / 2) + ' ' + round((y + v) / 2);
  }
  return d + 'L' + side[side.length - 1];
}

/** Closed, variable-width outline in document coordinates, independent of screen DPI. */
export function nibPath(points: PenPoint[]): string {
  const first = points[0];
  if (!first) return '';
  const [x, y, r] = first;
  if (points.length === 1) return `M${x-r} ${y}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`;
  const left: XY[] = [], right: XY[] = [];
  for (let i = 0; i < points.length; i++) {
    const [cx, cy, width] = points[i]!;
    const a = points[Math.max(0, i - 1)]!;
    const b = points[Math.min(points.length - 1, i + 1)]!;
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const nx = Math.sin(angle) * width, ny = Math.cos(angle) * width;
    left.push([round(cx - nx), round(cy + ny)]);
    right.push([round(cx + nx), round(cy - ny)]);
  }
  return 'M' + left[0] + curve(left) + curve(right.reverse()) + 'Z';
}

/** The topmost stroke within `reach` of a point (document units), or -1: what the eraser touches. */
export function strokeAt(strokes: readonly PenStroke[], x: number, y: number, reach: number): number {
  for (let i = strokes.length - 1; i >= 0; i--) {
    const { points } = strokes[i]!;
    for (let j = 0; j < points.length; j++) {
      const [bx, by, radius] = points[j]!;
      // A quick line has few points far apart, so measure to the segment between them.
      const [ax, ay] = points[Math.max(0, j - 1)]!;
      const dx = bx - ax, dy = by - ay;
      const along = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(x - ax - along * dx, y - ay - along * dy) <= reach + radius) return i;
    }
  }
  return -1;
}
