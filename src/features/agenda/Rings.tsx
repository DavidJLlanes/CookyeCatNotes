import { useId, useLayoutEffect, useRef, useState } from 'react';
import styles from './Rings.module.css';

/**
 * Six gold binder rings on a rail. On a spread each ring rises out of a
 * punched hole in the left page, arches over the rail and drops into the
 * right page; its lower half shows only in the gap between the pages. On a
 * single page the rail lies on the leather at the left and each ring arches
 * from it into the page. Drawn once per size, no filters.
 */
export function Rings({ spread }: { spread: boolean }) {
  const id = useId().replace(/:/g, '');
  const ref = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = (): void => setH(el.clientHeight);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const g = (n: string): string => `${n}${id}`;
  // Geometry (svg units = px).
  const w = spread ? 128 : 76;
  const rail = spread ? 64 : 15; // rail centre
  const edgeL = spread ? 64 - 24 : 34; // paper edges either side of the gap
  const edgeR = spread ? 64 + 24 : 34;
  const holeL = spread ? 64 - 40 : rail;
  const holeR = spread ? 64 + 40 : 50;
  const rx = (holeR - holeL) / 2;
  const cx = (holeR + holeL) / 2;
  const ry = 15;
  const count = 6;
  const span = Math.max(0, h - 120);
  const ys = h ? Array.from({ length: count }, (_, i) => 60 + (span * i) / (count - 1)) : [];
  // Where the lower half of a ring meets the paper edges.
  const lowAt = (x: number): number => ry * Math.sqrt(Math.max(0, 1 - ((x - cx) / rx) ** 2));

  return (
    <div ref={ref} className={styles.rings} data-spread={spread || undefined} aria-hidden="true">
      {h > 0 && (
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className={styles.svg}>
          <defs>
            {/* Across the wire: lit top, warm body, deep shade, a little reflected light. */}
            <linearGradient id={g('ring')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fff7dc" />
              <stop offset="0.2" stopColor="#f6d47a" />
              <stop offset="0.5" stopColor="#c9952f" />
              <stop offset="0.82" stopColor="#7a5112" />
              <stop offset="1" stopColor="#b0832e" />
            </linearGradient>
            {/* The rail is a cylinder lit from the left. */}
            <linearGradient id={g('rail')} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#6e480f" />
              <stop offset="0.22" stopColor="#e9c46c" />
              <stop offset="0.38" stopColor="#fff3c8" />
              <stop offset="0.55" stopColor="#d4a445" />
              <stop offset="0.85" stopColor="#8a5d18" />
              <stop offset="1" stopColor="#5a3a0b" />
            </linearGradient>
            <radialGradient id={g('hole')} cx="0.5" cy="0.4" r="0.6">
              <stop offset="0" stopColor="#1e1309" stopOpacity="0.95" />
              <stop offset="0.75" stopColor="#3e2a16" stopOpacity="0.8" />
              <stop offset="1" stopColor="#3e2a16" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Lower halves first: they pass under the rail, seen only in the gap between the pages. */}
          {ys.map((y) => {
            const d = `M${spread ? edgeL : rail} ${y + (spread ? lowAt(edgeL) : 0)} A${rx} ${ry} 0 0 0 ${edgeR} ${y + lowAt(edgeR)}`;
            return (
              <g key={y} fill="none" strokeLinecap="round">
                <path d={d} stroke="#3a2406" strokeWidth="5.8" />
                <path d={d} stroke="#9c6c22" strokeWidth="4" />
                <path d={d} transform="translate(0 -0.8)" stroke="#e0b867" strokeOpacity="0.45" strokeWidth="0.9" />
              </g>
            );
          })}

          {/* Rail: drop shadow on the leather, body, end caps. */}
          <rect x={rail - 4} y={22} width={12} height={h - 40} rx={6} fill="#000" opacity="0.28" />
          <rect x={rail - 6} y={18} width={12} height={h - 36} rx={6} fill={`url(#${g('rail')})`} />
          <rect x={rail - 6} y={18} width={12} height={h - 36} rx={6} fill="none" stroke="#4a2f08" strokeOpacity="0.5" strokeWidth="0.8" />
          {[22, h - 22].map((y) => (
            <ellipse key={y} cx={rail} cy={y} rx={7.5} ry={4.2} fill={`url(#${g('rail')})`} stroke="#4a2f08" strokeOpacity="0.55" strokeWidth="0.8" />
          ))}

          {ys.map((y) => {
            const top = `M${holeL} ${y} A${rx} ${ry} 0 0 1 ${holeR} ${y}`;
            return (
              <g key={y} fill="none" strokeLinecap="round">
                {/* Punched holes in the paper (a single page has its only hole on the right). */}
                {spread && <Hole x={holeL} y={y} fill={g('hole')} />}
                <Hole x={holeR} y={y} fill={g('hole')} />
                {/* Upper half over everything: shadow on the paper, dark rim, gold, specular line. */}
                <path d={top} transform="translate(2.2 4)" stroke="#2a1606" strokeOpacity="0.16" strokeWidth="8" />
                <path d={top} transform="translate(1 2)" stroke="#2a1606" strokeOpacity="0.24" strokeWidth="6.4" />
                <path d={top} stroke="#4a2f08" strokeWidth="6.8" />
                <path d={top} stroke={`url(#${g('ring')})`} strokeWidth="5.4" />
                <path d={top} transform="translate(-0.3 -1.3)" stroke="#fffdf2" strokeOpacity="0.85" strokeWidth="1.1" />
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

function Hole({ x, y, fill }: { x: number; y: number; fill: string }) {
  return (
    <>
      <ellipse cx={x} cy={y + 1.4} rx={5.2} ry={3.6} fill="#fffaf0" opacity="0.7" />
      <ellipse cx={x} cy={y} rx={5} ry={3.5} fill={`url(#${fill})`} />
    </>
  );
}
