import { useSettings } from '@/features/settings/settingsStore';
import { useReducedEffects } from '@/ui/useReducedEffects';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import styles from './Rings.module.css';

/**
 * Six metal binder rings on a rail. On a spread each ring rises out of a
 * punched hole in the left page, arches over the rail and drops into the
 * right page; its lower half shows only in the gap between the pages. On a
 * single page the rail lies on the leather at the left and each ring arches
 * from it into the page. Drawn once per size, no filters.
 */
export function Rings({ spread }: { spread: boolean }) {
  const id = useId().replace(/:/g, '');
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedEffects();
  const order = useSettings(s => s.binding.order?.join(','));
  const last = useRef(order);
  useLayoutEffect(() => {
    const changed = last.current !== order;
    last.current = order;
    if (!changed || reduced || !ref.current) return;
    const jaws = Array.from(ref.current.querySelectorAll<SVGGElement>('[data-jaw]'));
    const hinges = jaws.map(jaw => {
      const angle = Number(jaw.dataset.jaw) * (spread ? 21 : 29);
      return jaw.animate([
        {transform:'rotate(0deg)'},
        {transform:'rotate('+angle+'deg)',offset:.28},
        {transform:'rotate('+angle*.91+'deg)',offset:.55},
        {transform:'rotate(0deg)',offset:.82},
        {transform:'rotate('+angle*.06+'deg)',offset:.91},
        {transform:'rotate(0deg)'},
      ],{duration:760,delay:140,easing:'ease-in-out'});
    });
    return () => hinges.forEach(animation => animation.cancel());
  },[order,reduced,spread]);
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
  const rail = spread ? 64 : 17; // centre of the mechanism's plate
  const plateW = spread ? 32 : 26;
  const edgeL = spread ? 64 - 24 : 34; // paper edges either side of the gap
  const edgeR = spread ? 64 + 24 : 34;
  const holeL = spread ? 64 - 40 : rail;
  const holeR = spread ? 64 + 40 : 50;
  const rx = (holeR - holeL) / 2;
  const cx = (holeR + holeL) / 2;
  const ry = 15;
  // On a single sheet the left leg continues down into the rail slot.
  const leg = spread ? 0 : 5;
  const count = 6;
  const span = Math.max(0, h - 170);
  const ys = h ? Array.from({ length: count }, (_, i) => 85 + (span * i) / (count - 1)) : [];
  // Where the lower half of a ring meets the paper edges.
  const lowAt = (x: number): number => ry * Math.sqrt(Math.max(0, 1 - ((x - cx) / rx) ** 2));

  return (
    <div ref={ref} className={styles.rings} data-spread={spread || undefined} aria-hidden="true">
      {h > 0 && (
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className={styles.svg}>
          <defs>
            <clipPath id={g('west')}><rect width={cx+.15} height={h}/></clipPath>
            <clipPath id={g('east')}><rect x={cx} width={w-cx} height={h}/></clipPath>
            {/* Fade the projected shadow before the wire touches the sheet. */}
            <linearGradient id={g('projection')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#2a1606" />
              <stop offset=".28" stopColor="#2a1606" stopOpacity=".84" />
              <stop offset=".7" stopColor="#2a1606" stopOpacity="0" />
            </linearGradient>
            {/* Raised socket, lit on the upper left like the rail. */}
            <linearGradient id={g('socket')} x1="0" y1="0" x2="0.35" y2="1">
              <stop offset="0" stopColor="var(--metal-light)" />
              <stop offset=".27" stopColor="var(--champagne)" />
              <stop offset=".58" stopColor="var(--metal-shade)" />
              <stop offset=".84" stopColor="var(--chocolate)" />
              <stop offset="1" stopColor="var(--metal-shade)" />
            </linearGradient>
            {/* Reflections along the arc, crossed with the wire's bevel below. */}
            <linearGradient id={g('ring')}>
              {['#855123','#ffdfa0','#a6692c','#f9d487','#fff7cb','#d39e52','#8a511d','#ffe195','#633313'].map((color, i) =>
                <stop key={i} offset={i / 8} stopColor={color} />)}
            </linearGradient>
            {/* A band of light that runs once across the gold when the planner appears. */}
            <linearGradient id={g('sheen')} gradientUnits="userSpaceOnUse" x1="-40" y1="0" x2="0" y2="0">
              <stop offset="0" stopColor="#fff" stopOpacity="0" />
              <stop offset="0.5" stopColor="#fffbe8" stopOpacity="0.95" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
              {!reduced && <animateTransform attributeName="gradientTransform" type="translate" from="0 0" to={`${w + 40} 0`} begin="0.5s" dur="1.3s" fill="freeze" />}
            </linearGradient>
          </defs>

          {/* Lower halves first: they pass under the rail, seen only in the gap between the pages. */}
          {ys.map((y) => {
            const d = `M${spread ? edgeL : rail} ${y + (spread ? lowAt(edgeL) : 0)} A${rx} ${ry} 0 0 0 ${edgeR} ${y + lowAt(edgeR)}`;
            return (
              <g key={y} fill="none" strokeLinecap="butt">
                <path d={d} stroke="#3a2406" strokeWidth="5.8" />
                <path d={d} stroke="var(--metal-shade)" strokeWidth="4" />
                <path d={d} transform="translate(0 -0.8)" stroke="var(--champagne)" strokeOpacity="0.45" strokeWidth="0.9" />
              </g>
            );
          })}

          <Plate x={rail} w={plateW} h={h} ys={ys} id={g('')} />

          {ys.map((y) => {
            const pivot = y + leg;
            const arc = (r: number) =>
              `M${holeL - r} ${pivot} V${y} A${rx + r} ${ry + r} 0 0 1 ${holeR + r} ${y}`;
            const top = arc(0);
            return (
              <g key={y} fill="none" strokeLinecap="round">
                <Socket x={holeL} y={pivot} metal={!spread} finish={g('socket')} />
                <Socket x={holeR} y={y} finish={g('socket')} />
                <defs><g id={g('wire'+y)}>
                {/* Upper half over everything: shadow on the paper, dark rim, gold, specular line. */}
                {/* Shadow falls away from the crown and meets the wire at both feet. */}
                <path d={top} style={{ translate: 'var(--cast-button)' }} stroke={`url(#${g('projection')})`} strokeOpacity=".16" strokeWidth="7" strokeLinecap="butt" />
                <path d={top} style={{ translate: 'calc(2 * var(--light-x)) calc(2 * var(--light-y))' }} stroke={`url(#${g('projection')})`} strokeOpacity=".24" strokeWidth="6" strokeLinecap="butt" />
                <path d={top} stroke="var(--chocolate)" strokeWidth="6.8" />
                <path d={top} stroke={`url(#${g('ring')})`} strokeWidth="5.4" />
                <path d={arc(-2)} stroke="#4a2509" strokeOpacity=".87" strokeWidth="1.45" />
                <path d={arc(-.9)} stroke="#8a4815" strokeOpacity=".64" strokeWidth=".85" />
                <path d={arc(1.95)} stroke="#fff1bc" strokeOpacity=".78" strokeWidth=".65" />
                <path d={arc(.85)} stroke="#fffbee" strokeOpacity=".94" strokeWidth="1.05" />
                <path d={`M${cx} ${y-ry-2.8}v5.6`} stroke="#49240e" strokeWidth=".8" />
                <path d={`M${cx+.9} ${y-ry-2.4}v4.8`} stroke="#fff6d2" strokeWidth=".68" />
                <path d={top} stroke={`url(#${g('sheen')})`} strokeWidth="4.2" />
                </g></defs>
                {[-1,1].map(side => <g key={side} data-jaw={side}
                  style={{ transformOrigin: (side < 0 ? holeL : holeR) + 'px ' + (side < 0 ? pivot : y) + 'px' }}>
                  <g clipPath={'url(#' + g(side < 0 ? 'west' : 'east') + ')'}>
                    <use href={'#' + g('wire'+y)} />
                  </g>
                </g>)}
                <SocketLip x={holeL} y={pivot} metal={!spread} finish={g('socket')} />
                <SocketLip x={holeR} y={y} finish={g('socket')} />
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

type SocketProps = { x: number; y: number; metal?: boolean; finish: string };

// The stationary rim straddles the rotating wire. Both use the same pivot.
function Socket({ x, y, metal, finish }: SocketProps) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {metal ? (
        <>
          <rect x="-8.6" y="-3.3" width="17.2" height="6.6" rx="3.3" fill={`url(#${finish})`} />
          <rect x="-8" y="-2.7" width="16" height="5.4" rx="2.7" fill="#221207" />
          <path d="M-7 0 Q-7 -1.9 -5 -1.9 H5 Q7 -1.9 7 0" stroke="#120904" strokeWidth="1" />
        </>
      ) : (
        <>
          <ellipse cy=".65" rx="5" ry="3.7" fill="#fff5da" />
          <ellipse rx="4.9" ry="3.5" fill="#755333" />
          <ellipse cy=".4" rx="4.4" ry="3" fill="#301c0e" />
        </>
      )}
    </g>
  );
}

function SocketLip({ x, y, metal, finish }: SocketProps) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M-4.4 0 Q0 3 4.4 0 A4.4 3.5 0 0 1 -4.4 0" fill="#2b1709" />
      {metal ? (
        <>
          <path d="M-8 0 Q-8 1.3 -5.3 1.3 H5.3 Q8 1.3 8 0 Q8 3.3 5.3 3.3 H-5.3 Q-8 3.3 -8 0" fill={`url(#${finish})`} />
          <path d="M-5.3 2.8 H5.3" stroke="var(--metal-light)" strokeWidth=".55" />
        </>
      ) : (
        <path d="M-4.9 0 Q0 4 4.9 0 A4.9 4.1 0 0 1 -4.9 0" fill="#ead6ad" />
      )}
    </g>
  );
}

/**
 * The ring mechanism's metal plate: a wide, domed bar (bright along its crown,
 * dark at its rolled edges), flared end plates, a rivet near each end, the
 * seam where its two halves meet, and two pressed studs where
 * each ring comes out. Casts its own shadow on the leather.
 */
function Plate({ x, w, h, ys, id }: { x: number; w: number; h: number; ys: number[]; id: string }) {
  const left = x - w / 2;
  const top = 26;
  const bottom = h - 26;
  const body = `plate${id}`;
  const cap = `cap${id}`;
  const rivet = `rivet${id}`;
  const seat = `seat${id}`;
  const gloss = `gloss${id}`;
  return (
    <g>
      <defs>
        {/* Across the plate: rolled dark edge, warm side, bright crown, falling side, deep edge. */}
        <linearGradient id={body} gradientUnits="userSpaceOnUse" x1={left} y1="0" x2={left + w} y2="0">
          <stop offset="0" stopColor="var(--chocolate)" />
          <stop offset="0.07" stopColor="var(--metal-shade)" />
          <stop offset="0.2" stopColor="var(--champagne)" />
          <stop offset="0.36" stopColor="var(--metal-glint)" />
          <stop offset="0.44" stopColor="var(--metal-light)" />
          <stop offset="0.54" stopColor="var(--metal-glint)" />
          <stop offset="0.66" stopColor="#985b21" />
          <stop offset="0.73" stopColor="#6b3919" />
          <stop offset="0.82" stopColor="#cb9148" />
          <stop offset="0.86" stopColor="#f4ce81" />
          <stop offset="0.92" stopColor="#673826" />
          <stop offset="1" stopColor="#3e2705" />
        </linearGradient>
        <linearGradient id={cap} gradientUnits="userSpaceOnUse" x1={left - 4} y1="0" x2={left + w + 4} y2="0">
          <stop offset="0" stopColor="var(--chocolate)" />
          <stop offset="0.12" stopColor="#f9da8c" />
          <stop offset="0.22" stopColor="#99622b" />
          <stop offset="0.32" stopColor="#e6b968" />
          <stop offset="0.42" stopColor="var(--metal-light)" />
          <stop offset="0.6" stopColor="var(--champagne)" />
          <stop offset=".76" stopColor="#854817" />
          <stop offset=".87" stopColor="#f4ce81" />
          <stop offset="1" stopColor="var(--chocolate)" />
        </linearGradient>
        {/* A tight contact ring under the studs fades into the rail without a blur filter. */}
        <radialGradient id={seat}>
          <stop offset="0.59" stopColor="#1c0901" stopOpacity="0.85" />
          <stop offset="0.76" stopColor="#351806" stopOpacity="0.54" />
          <stop offset="1" stopColor="#421f09" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={rivet} cx="0.38" cy="0.32" r="0.75">
          <stop offset="0" stopColor="#fffbe8" />
          <stop offset="0.35" stopColor="var(--champagne)" />
          <stop offset="0.8" stopColor="var(--metal-shade)" />
          <stop offset="1" stopColor="var(--chocolate)" />
        </radialGradient>
        {/* Soft light falling along the length, brightest near the top where the lamp is. */}
        <linearGradient id={gloss} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.22" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.12" />
        </linearGradient>
      </defs>

      {/* Shadow on the leather: a tight contact shadow and a soft wide one. */}
      <rect className={styles.plateShade} x={left} y={top} width={w} height={bottom - top} rx={w / 2} fill="#140802" opacity="0.18" />
      <rect className={styles.plateContact} x={left} y={top} width={w} height={bottom - top} rx={w / 2} fill="#140802" opacity="0.32" />

      {/* Body. */}
      <rect x={left} y={top} width={w} height={bottom - top} rx={w / 2} fill={`url(#${body})`} />
      <rect x={left} y={top} width={w} height={bottom - top} rx={w / 2} fill={`url(#${gloss})`} />
      <rect x={left + 0.5} y={top + 0.5} width={w - 1} height={bottom - top - 1} rx={w / 2} fill="none" stroke="#3a2405" strokeOpacity="0.7" strokeWidth="1" />
      {[left + 3, left + w - 4].map((sx) => (
        <g key={sx}>
          <path d={`M${sx} ${top+11}V${bottom-11}`} stroke="#522605" opacity=".52" strokeWidth=".8" />
          <path d={`M${sx+.8} ${top+11}V${bottom-11}`} stroke="#fff8d8" opacity=".66" strokeWidth=".65" />
        </g>
      ))}
      {/* Seam where the two hinged halves meet, with its lit lip. */}
      <path d={`M${x + 1} ${top + 18} V${bottom - 18}`} stroke="#5a3a0a" strokeOpacity="0.55" strokeWidth="1" />
      <path d={`M${x + 2} ${top + 18} V${bottom - 18}`} stroke="var(--metal-light)" strokeOpacity="0.5" strokeWidth="0.7" />

      {/* Pressed studs below each hinge. */}
      {ys.map((y) => (
        <g key={y}>
          {[x - w * 0.28, x + w * 0.28].map((sx) => (
            <g key={sx}>
              <circle cx={sx} cy={y + 13} r={2.8} fill={`url(#${seat})`} />
              <circle cx={sx - 0.3} cy={y + 12.6} r={1.7} fill={`url(#${rivet})`} />
            </g>
          ))}
        </g>
      ))}

      {/* Flared end plates with a rivet each. */}
      {[top, bottom].map((cy, i) => (
        <g key={cy}>
          <rect x={left - 3} y={cy - (i ? 12 : 4)} width={w + 6} height={16} rx={8} fill="#140802" opacity="0.3" className={styles.plateContact} />
          <rect x={left - 3} y={cy - (i ? 12 : 4)} width={w + 6} height={16} rx={8} fill={`url(#${cap})`} />
          <rect x={left - 2.5} y={cy - (i ? 11.5 : 3.5)} width={w + 5} height={15} rx={7.5} fill="none" stroke="#3a2405" strokeOpacity="0.7" strokeWidth="1" />
          <path d={`M${left+1} ${cy+(i?-9:0)}h${w-2}`} stroke="#fff4c9" strokeWidth=".8" opacity=".75" />
          <path d={`M${left+1} ${cy+(i?1:9)}h${w-2}`} stroke="#69370e" strokeWidth="1.3" opacity=".64" />
          <circle cx={x} cy={i ? cy - 22 : cy + 22} r={5.9} fill={`url(#${seat})`} />
          <circle cx={x - 0.4} cy={i ? cy - 22.5 : cy + 21.5} r={3.8} fill={`url(#${rivet})`} />
          <circle cx={x - 0.4} cy={i ? cy - 22.5 : cy + 21.5} r={1.3} fill="var(--chocolate)" opacity="0.75" />
        </g>
      ))}
    </g>
  );
}
