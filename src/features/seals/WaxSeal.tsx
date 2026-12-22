import { useReducedEffects } from '@/ui/useReducedEffects';
import { useId, useLayoutEffect, useRef, type CSSProperties } from 'react';
import { dayNoteId, type DayKey } from '@/core/agenda';
import type { Seal } from '@/core/note';
import { useUnlocked } from '@/features/privacy/privacyStore';
import { useNotes } from '@/features/notes/notesStore';
import { feedback } from '@/features/sound/feedback';
import done from './done.svg';
import important from './important.svg';
import special from './special.svg';
import favorite from './favorite.svg';
import pending from './pending.svg';
import styles from './WaxSeal.module.css';

const stamps = {
  done: [done, 'Completado'],
  important: [important, 'Importante'],
  special: [special, 'Especial'],
  favorite: [favorite, 'Favorito'],
  pending: [pending, 'Pendiente'],
} as const satisfies Record<Seal, readonly [string, string]>;
const keys = Object.keys(stamps) as Seal[];

export function validSeal(value?: Seal | null) {
  return value && keys.includes(value) ? value : null;
}

// Thread colours share the original palette, but are stored independently.
const palette = {
  done: { name: 'Verde bosque', ink: '#365747', shine: '#94b799', glyph: 'M-10 0l6 6L10-7' },
  important: { name: 'Burdeos', ink: '#852F36', shine: '#f98f79', glyph: 'M0-8V2M0 7v.4' },
  special: { name: 'Oro antiguo', ink: '#B18A46', shine: '#ffdf90', glyph: 'M0-9L2.6-2.6 10 0 2.6 2.6 0 9-2.6 2.6-10 0-2.6-2.6Z' },
  favorite: { name: 'Terracota', ink: '#A65D43', shine: '#ffac82', glyph: 'M0 8C-22-5-6-12 0-5C6-12 22-5 0 8Z' },
  pending: { name: 'Azul petróleo', ink: '#345462', shine: '#81b6b9', glyph: 'M0-8a8 8 0 1 0 .01 0M0-5v5l4 2' },
};

// Offset each circular corner concentrically. Read the untransformed SVG
// viewport so the wall's drag scale and editor opening pose never distort it.
function sew(svg: SVGSVGElement) {
  const edge = getComputedStyle(svg.parentElement!);
  const w = svg.clientWidth;
  const h = svg.clientHeight;
  const inset = 6;
  if (Math.min(w, h) <= 2 * inset) return;
  const right = w - inset, bottom = h - inset;
  const inner = (radius: string) => Math.max(0, Math.min(parseFloat(radius) || 0, w / 2, h / 2) - inset);
  const tl = inner(edge.borderTopLeftRadius), tr = inner(edge.borderTopRightRadius);
  const br = inner(edge.borderBottomRightRadius), bl = inner(edge.borderBottomLeftRadius);
  const turn = (r: number, x: number, y: number) => r ? `A${r} ${r} 0 0 1 ${x} ${y}` : `L${x} ${y}`;
  const d = [
    `M${inset + tl} ${inset}H${right - tr}`, turn(tr, right, inset + tr),
    `V${bottom - br}`, turn(br, right - br, bottom),
    `H${inset + bl}`, turn(bl, inset, bottom - bl),
    `V${inset + tl}`, turn(tl, inset + tl, inset), 'Z',
  ].join(' ');
  const length = 2 * (w + h - 4 * inset) - (2 - Math.PI / 2) * (tl + tr + br + bl);
  const pitch = Math.max(1, Math.round(length / 10)) * 10;
  svg.querySelectorAll('path').forEach(path => {
    path.setAttribute('d', d);
    path.setAttribute('pathLength', String(pitch));
    if (path.parentElement?.localName === 'mask') path.setAttribute('stroke-dasharray', pitch + ' ' + pitch);
  });
}

export function Stitch({ value }: { value?: Seal | null }) {
  const thread = validSeal(value);
  const ref = useRef<SVGSVGElement>(null);
  const previous = useRef(thread);
  const reduced = useReducedEffects();
  const mask = 'seam' + useId().replace(/:/g,'');
  useLayoutEffect(() => {
    const changed = previous.current !== thread;
    previous.current = thread;
    const svg = ref.current;
    if (!svg) return;
    sew(svg);
    const needle = svg.querySelector('mask path');
    const pitch = Number(needle?.getAttribute('pathLength'));
    const steps = Math.max(1,pitch/10);
    const sewing = !reduced && changed && pitch && needle?.animate ? needle.animate(
      [{ strokeDashoffset: String(pitch) }, { strokeDashoffset:'0' }],
      { duration: Math.min(1480, 360 + steps * 5), easing:'steps(' + steps + ',end)' },
    ) : null;
    const observer = new ResizeObserver(() => sew(svg));
    observer.observe(svg);
    return () => { observer.disconnect(); sewing?.cancel(); };
  }, [thread, reduced]);
  if (!thread) return null;
  const { ink, shine } = palette[thread];
  return <svg ref={ref} aria-hidden="true" className={styles.stitch} data-stitch={thread}
    style={{ '--thread': ink, '--shine': shine } as CSSProperties}>
    <defs><mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
      <path stroke="white" strokeWidth="7" strokeLinecap="butt" />
    </mask></defs>
    <g mask={'url(#' + mask + ')'}>
    <path stroke="#fff4d8" opacity=".58" strokeWidth="2.7" strokeDasharray="6.4 3.6" strokeDashoffset="-1.8" />
    <path stroke="#391c0c80" strokeWidth="2.4" strokeDasharray=".12 9.88" strokeDashoffset=".06" />
    <path stroke="currentColor" strokeWidth="1.85" strokeDasharray="6.4 3.6" strokeDashoffset="-1.8" />
    <path stroke={shine} strokeWidth=".55" strokeDasharray="4.3 5.7" strokeDashoffset="-2.85" transform="translate(0 -.35)" />
    </g>
  </svg>;
}

export function MonthSeal({ day, prefix }: { day: DayKey; prefix: string }) {
  const unlocked = useUnlocked();
  const seal = useNotes((s) => {
    const n = s.notes[dayNoteId(day)];
    return n && (!n.locked || unlocked) && n.trashedAt === null ? validSeal(n.seal) : null;
  });
  return <span id={prefix + day} className={styles.mini} data-month-seal={seal ?? undefined}>
    {seal && <svg viewBox="-16 -16 32 32" role="img" aria-label={stamps[seal][1]} stroke={palette[seal].ink}>
      <circle r="14" fill="#fff5df" strokeWidth="2.5" />
      <path d={palette[seal].glyph} strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>}
  </span>;
}

export function WaxSeal({ place, value }: { place: 'card' | 'editor' | 'day'; value?: Seal | null }) {
  const seal = validSeal(value);
  const last = useRef(seal);
  const art = useRef<HTMLImageElement>(null);
  const reduced = useReducedEffects();
  useLayoutEffect(() => {
    const changed = last.current !== seal;
    last.current = seal;
    if (reduced || !changed || !seal) return;
    const image = art.current;
    if (!image?.animate) return;
    const handle = document.createElement('span');
    handle.className = styles.handle!;
    handle.setAttribute('aria-hidden','true');
    image.parentElement?.append(handle);
    const press = handle.animate([
      {transform:'translateY(-85%) rotate(-7deg) scale(1.16)',opacity:0},
      {transform:'translateY(-28%) rotate(-1deg)',opacity:1,offset:.24},
      {transform:'scale(1.04,.89)',opacity:1,offset:.37},
      {transform:'scale(1,.96)',opacity:1,offset:.51},
      {transform:'translateY(-70%) rotate(5deg)',opacity:0},
    ], {duration:640,easing:'ease-in-out'});
    press.onfinish = () => handle.remove();
    const ink = image.animate([
      {opacity:0,transform:'scale(.98)'},{opacity:0,offset:.36},
      {opacity:1,transform:'scale(1.035,.94)',offset:.47},
      {opacity:.85,transform:'scale(1)',offset:.78},{opacity:1},
    ],{duration:700});
    return () => { press.cancel(); ink.cancel(); handle.remove(); };
  }, [seal, reduced]);
  if (!seal) return null;
  const [src, name] = stamps[seal];
  return <div className={styles.slot} data-place={place} data-stamp={seal}>
    <img ref={art} key={seal} className={styles.stamp} src={src} draggable={false} alt={name} />
  </div>;
}

export function SealPicker({ value, choose }: { value?: Seal | null; choose(key: Seal | null): void }) {
  const selected = validSeal(value);
  const pick = (key: Seal | null) => {
    if (key === selected) return;
    feedback(key ? 'stamp' : 'soft');
    choose(key);
  };
  return <div className={styles.tray} role="group" aria-label="Sello de tinta">
    {keys.map((key) => (
      <button key={key} type="button" aria-label={stamps[key][1]} aria-pressed={key === selected} onClick={() => pick(key)}>
        <img src={stamps[key][0]} alt={stamps[key][1]} draggable={false} />
      </button>
    ))}
    <button type="button" aria-label="Sin sello" aria-pressed={!selected} onClick={() => pick(null)}>Sin sello</button>
  </div>;
}

export function ThreadPicker({ value, choose }: { value: Seal; choose(key: Seal): void }) {
  return <div role="group" aria-label="Color del hilo" className={styles.tray}>
    {keys.map((key) => (
      <button key={key} type="button" aria-label={palette[key].name} aria-pressed={key === value} onClick={() => choose(key)}>
        <Stitch value={key} />{palette[key].name}
      </button>
    ))}
  </div>;
}
