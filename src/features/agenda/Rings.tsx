import { useId, useLayoutEffect, useRef, useState } from 'react';
import styles from './Rings.module.css';

/** Distance between coils. */
const PITCH = 24;

/**
 * Gold wire binding. Each coil comes out of a hole punched in the paper and
 * goes over the edge: on a single page it wraps round the left edge and
 * disappears behind it; on a spread it arches over the spine from a hole in
 * one page to a hole in the other. Drawn once as an SVG pattern (no filters),
 * sized to a whole number of coils so none is ever cut in half.
 */
export function Rings({ spread }: { spread: boolean }) {
  const id = useId().replace(/:/g, '');
  const ref = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = (): void => setCount(Math.max(0, Math.floor(el.clientHeight / PITCH)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const w = spread ? 72 : 36;
  const h = count * PITCH;
  const gold = `g${id}`;
  const hole = `h${id}`;
  const pat = `p${id}`;

  return (
    <div ref={ref} className={styles.rings} data-spread={spread || undefined} aria-hidden="true">
      {count > 0 && (
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className={styles.svg}>
          <defs>
            <linearGradient id={gold} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fff6d6" />
              <stop offset="0.35" stopColor="#ecc56a" />
              <stop offset="0.7" stopColor="#b98a32" />
              <stop offset="1" stopColor="#7d5618" />
            </linearGradient>
            <radialGradient id={hole} cx="0.5" cy="0.38" r="0.62">
              <stop offset="0" stopColor="#2a1d12" stopOpacity="0.9" />
              <stop offset="0.72" stopColor="#4a3220" stopOpacity="0.75" />
              <stop offset="1" stopColor="#4a3220" stopOpacity="0" />
            </radialGradient>
            <pattern id={pat} width={w} height={PITCH} patternUnits="userSpaceOnUse">
              {spread ? <SpreadCoil gold={gold} hole={hole} /> : <EdgeCoil gold={gold} hole={hole} />}
            </pattern>
          </defs>
          <rect width={w} height={h} fill={`url(#${pat})`} />
        </svg>
      )}
    </div>
  );
}

function Hole({ x, y, fill }: { x: number; y: number; fill: string }) {
  return (
    <>
      {/* Paper lit at the lower lip of the punch, then the hole itself. */}
      <circle cx={x} cy={y + 0.9} r={3.1} fill="#fff" opacity="0.6" />
      <circle cx={x} cy={y} r={2.9} fill={`url(#${fill})`} />
    </>
  );
}

function Wire({ d, gold, width = 2.6 }: { d: string; gold: string; width?: number }) {
  return (
    <>
      <path d={d} transform="translate(1.4 2.2)" stroke="#3c230a" strokeOpacity="0.13" strokeWidth={width + 1.6} />
      <path d={d} transform="translate(0.7 1.1)" stroke="#3c230a" strokeOpacity="0.2" strokeWidth={width + 0.4} />
      <path d={d} stroke={`url(#${gold})`} strokeWidth={width} />
      <path d={d} transform="translate(-0.25 -0.6)" stroke="#fffbea" strokeOpacity="0.8" strokeWidth="0.7" />
    </>
  );
}

/**
 * Single page. The paper starts at x = 16. A coil is a turn of a helix: it
 * leaves its hole, arcs up over the edge, and its back half slants down
 * behind the page towards the next hole, so only the bit beyond the edge of
 * that back half shows (darker, in shadow).
 */
function EdgeCoil({ gold, hole }: { gold: string; hole: string }) {
  return (
    <g fill="none" strokeLinecap="round">
      {/* Stops at the paper's edge: past it the wire is behind the page. */}
      <path d="M4.2 9.5 C2.2 13.5 5.5 19.5 15.4 22.6" stroke="#5e3d10" strokeWidth="2.2" strokeLinecap="butt" />
      <path d="M4.2 9.5 C2.2 13.5 5.5 19.5 15.4 22.6" stroke="#d6a957" strokeOpacity="0.4" strokeWidth="0.7" strokeLinecap="butt" transform="translate(-0.3 -0.4)" />
      <Hole x={28} y={17} fill={hole} />
      <Wire d="M28 16.4 C27 7.5 12 3.2 4.2 9.5" gold={gold} />
    </g>
  );
}

/** Spread: a hole in each page and the coil arching over the spine between them. */
function SpreadCoil({ gold, hole }: { gold: string; hole: string }) {
  return (
    <g fill="none" strokeLinecap="round">
      <Hole x={14} y={17} fill={hole} />
      <Hole x={58} y={17} fill={hole} />
      <Wire d="M14 16.4 C13 5 59 5 58 16.4" gold={gold} width={2.8} />
    </g>
  );
}
