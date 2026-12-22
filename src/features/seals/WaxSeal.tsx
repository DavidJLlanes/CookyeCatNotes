import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { dayNoteId, type DayKey } from '@/core/agenda';
import type { Note, Seal } from '@/core/note';
import { ensureDay } from '@/features/agenda/agendaActions';
import { useUnlocked } from '@/features/privacy/privacyStore';
import { useNotes } from '@/features/notes/notesStore';
import { feedback } from '@/features/sound/feedback';
import { Sheet } from '@/ui/Sheet';
import { useReducedEffects } from '@/ui/useReducedEffects';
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

export function Stitch({ value }: { value?: Seal | null }) {
  const thread = validSeal(value);
  if (!thread) return null;
  const { ink, shine } = palette[thread];
  return <svg aria-hidden="true" className={styles.stitch} data-stitch={thread}
    style={{ '--thread': ink, '--shine': shine } as CSSProperties}>
    <rect width="100%" height="100%" rx="14" stroke="#29120170" strokeWidth="2.9" strokeDasharray=".2 9.8" />
    <rect width="100%" height="100%" rx="14" stroke="currentColor" strokeWidth="2" strokeDasharray="6.8 3.2" strokeDashoffset="-1.6" />
    <rect width="100%" height="100%" rx="14" stroke={shine} strokeWidth=".65" strokeDasharray="5 5" strokeDashoffset="-2.5" y="-.45" />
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

export function DaySeal({ day }: { day: DayKey }) {
  const note = useNotes((s) => s.notes[dayNoteId(day)]);
  const unlocked = useUnlocked();
  if (note?.locked && !unlocked) return <div aria-hidden className={styles.slot} data-place="day" />;
  const current = note?.trashedAt === null ? note : undefined;
  return <>
    <Stitch value={current?.stitch} />
    <WaxSeal key={day} place="day" value={current?.seal} stitch={current?.stitch}
      save={(patch) => useNotes.getState().update(ensureDay(day).id, patch)} />
  </>;
}

interface Props {
  place: 'card' | 'editor' | 'day';
  value?: Seal | null;
  stitch?: Seal | null;
  save?: (patch: Pick<Note, 'seal' | 'stitch'>) => void;
  beforeOpen?: () => void;
}

export function WaxSeal({ place, value, stitch, save, beforeOpen }: Props) {
  const seal = validSeal(value);
  const thread = validSeal(stitch);
  const [ink, setInk] = useState(seal);
  const [sewing, setSewing] = useState(thread);
  const [open, setOpen] = useState(false);
  const reduced = useReducedEffects();
  const hold = useRef(0);
  const art = useRef<HTMLImageElement>(null);
  const applied = useRef(false);
  const stop = () => window.clearTimeout(hold.current);
  useEffect(() => () => window.clearTimeout(hold.current), []);
  useEffect(() => {
    if (!applied.current || open) return;
    applied.current = false;
    if (reduced || !seal) return;
    art.current?.animate?.([
      { transform: 'translateY(-8px) scale(1.38)', opacity: 0 },
      { transform: 'scale(.88)', opacity: 1, offset: .47 },
      { transform: 'scale(1.06)', offset: .72 },
      { transform: 'scale(1)' },
    ], { duration: 380, delay: 120, fill: 'backwards', easing: 'ease-out' });
  }, [open, reduced, seal]);

  const show = () => {
    stop();
    beforeOpen?.();
    setInk(seal);
    setSewing(thread);
    setOpen(true);
  };
  const apply = () => {
    if (save && (ink !== seal || sewing !== thread)) {
      applied.current = ink !== seal;
      save({ ...(ink !== seal ? { seal: ink } : {}), ...(sewing !== thread ? { stitch: sewing } : {}) });
      feedback(ink && ink !== seal ? 'stamp' : 'soft');
    }
    setOpen(false);
  };
  if (!seal && (place === 'card' || !save) && !open) return null;
  const label = 'Sello y cosido' + (seal ? ' · ' + stamps[seal][1] : '') + (thread ? ' · ' + palette[thread].name : '');
  const image = seal ? <img ref={art} className={styles.stamp} src={stamps[seal][0]} draggable={false} alt={save ? '' : stamps[seal][1]} /> :
    <svg viewBox="0 0 42 32" className={styles.empty} aria-hidden="true">
      <rect x="2" y="4" width="38" height="24" rx="5" strokeDasharray="4 3"/>
      <path d="M14 16h14M21 9v14" strokeWidth="2.4"/>
    </svg>;
  return <div className={styles.slot} data-place={place} data-stamp={seal ?? undefined}
    onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
    {save ? <button type="button" className={styles.trigger} title={label} aria-haspopup="dialog"
      aria-label={label}
      onClick={show} onContextMenu={(e) => { e.preventDefault(); show(); }}
      onPointerDown={(e) => { if (e.isPrimary && e.button === 0) hold.current = window.setTimeout(show, 450); }}
      onPointerUp={stop} onPointerCancel={stop} onPointerLeave={stop}>
      {image}
    </button> : image}
    {save && <Sheet open={open} onClose={() => setOpen(false)} title="Sello y cosido" paper width={460}>
      <h3 className={styles.caption}>Sello de tinta</h3>
      <div className={styles.tray}>
        {keys.map((key) => <button key={key} type="button" aria-pressed={key === ink} onClick={() => setInk(key)}>
          <img src={stamps[key][0]} alt={stamps[key][1]} draggable={false} />
        </button>)}
        <button type="button" aria-pressed={!ink} onClick={() => setInk(null)}>Sin sello</button>
      </div>
      <h3 className={styles.caption}>Cosido artesanal</h3>
      <div className={styles.tray}>
        {keys.map((key) => <button key={key} type="button" aria-pressed={key === sewing} onClick={() => setSewing(key)}>
          <Stitch value={key} />{palette[key].name}
        </button>)}
        <button type="button" aria-pressed={!sewing} onClick={() => setSewing(null)}>Sin cosido</button>
      </div>
      <button className={styles.apply} type="button" onClick={apply}>Aplicar</button>
    </Sheet>}
  </div>;
}
