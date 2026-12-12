import { useId, useLayoutEffect, useRef, useState } from 'react';
import styles from './Rings.module.css';

/** Distance between coils. */
const PITCH = 26;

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
            {/* Polished gold across the wire's thickness: lit edge, bright band, warm body, deep shade, reflected light. */}
            <linearGradient id={gold} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fffaf0" />
              <stop offset="0.18" stopColor="#ffe9a8" />
              <stop offset="0.36" stopColor="#f1c661" />
              <stop offset="0.58" stopColor="#c99335" />
              <stop offset="0.8" stopColor="#8a5c18" />
              <stop offset="0.92" stopColor="#6b4410" />
              <stop offset="1" stopColor="#a8782c" />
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
      <circle cx={x} cy={y + 1} r={3.7} fill="#fff" opacity="0.6" />
      <circle cx={x} cy={y} r={3.5} fill={`url(#${fill})`} />
    </>
  );
}

/**
 * One drawn wire: soft cast shadow on the paper, a dark rim that gives it an
 * edge, the gold body, then a crisp specular line and a faint second glint.
 */
function Wire({ d, gold, width = 3.4 }: { d: string; gold: string; width?: number }) {
  return (
    <>
      <path d={d} transform="translate(1.8 2.8)" stroke="#3c230a" strokeOpacity="0.12" strokeWidth={width + 2.4} />
      <path d={d} transform="translate(0.9 1.5)" stroke="#3c230a" strokeOpacity="0.22" strokeWidth={width + 0.8} />
      <path d={d} stroke="#5a3a0c" strokeOpacity="0.85" strokeWidth={width + 0.9} />
      <path d={d} stroke={`url(#${gold})`} strokeWidth={width} />
      <path d={d} transform="translate(-0.2 -0.85)" stroke="#fffdf5" strokeOpacity="0.9" strokeWidth="0.9" />
      <path d={d} transform="translate(0.2 0.9)" stroke="#ffe3a0" strokeOpacity="0.28" strokeWidth="0.6" />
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
      <path d="M4.4 10 C2 14.5 5.5 21 15.4 24.4" stroke="#4a2f08" strokeWidth="3.4" strokeLinecap="butt" />
      <path d="M4.4 10 C2 14.5 5.5 21 15.4 24.4" stroke="#9a6c26" strokeWidth="2.4" strokeLinecap="butt" />
      <path d="M4.4 10 C2 14.5 5.5 21 15.4 24.4" stroke="#e2b866" strokeOpacity="0.45" strokeWidth="0.7" strokeLinecap="butt" transform="translate(-0.4 -0.5)" />
      <Hole x={28} y={18} fill={hole} />
      <Wire d="M28 17.3 C27 7.6 12 3.2 4.4 10" gold={gold} />
    </g>
  );
}

/** Spread: a hole in each page and the coil arching over the spine between them. */
function SpreadCoil({ gold, hole }: { gold: string; hole: string }) {
  return (
    <g fill="none" strokeLinecap="round">
      <Hole x={14} y={18} fill={hole} />
      <Hole x={58} y={18} fill={hole} />
      <Wire d="M14 17.3 C13 5 59 5 58 17.3" gold={gold} width={3.6} />
    </g>
  );
}
