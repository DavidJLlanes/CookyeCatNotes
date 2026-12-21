import { useEffect, useRef, useState } from 'react';
import { dayNoteId, type DayKey } from '@/core/agenda';
import type { Seal } from '@/core/note';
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

const wax = {
  done: [done, 'Completado'],
  important: [important, 'Importante'],
  special: [special, 'Especial'],
  favorite: [favorite, 'Favorito'],
  pending: [pending, 'Pendiente'],
} as const satisfies Record<Seal, readonly [string, string]>;
const keys = Object.keys(wax) as Seal[];

export function validSeal(value?: Seal | null) {
  return value && keys.includes(value) ? value : null;
}

export function MonthSeal({ day, prefix }: { day: DayKey; prefix: string }) {
  const unlocked = useUnlocked();
  const seal = useNotes((s) => {
    const n = s.notes[dayNoteId(day)];
    return n && (!n.locked || unlocked) && n.trashedAt === null ? validSeal(n.seal) : null;
  });
  return <span id={prefix + day} className={styles.mini} data-month-seal={seal ?? undefined}>
    {seal && <img src={wax[seal][0]} alt={wax[seal][1]} />}
  </span>;
}

export function DaySeal({ day }: { day: DayKey }) {
  const note = useNotes((s) => s.notes[dayNoteId(day)]);
  const unlocked = useUnlocked();
  if (note?.locked && !unlocked) return <div aria-hidden className={styles.slot} data-place="day" />;
  return <WaxSeal key={day} place="day" value={note?.trashedAt === null ? note.seal : null}
    save={(seal) => useNotes.getState().update(ensureDay(day).id, { seal })} />;
}

interface Props {
  place: 'card' | 'editor' | 'day';
  value?: Seal | null;
  save?: (value: Seal | null) => void;
  beforeOpen?: () => void;
}

export function WaxSeal({ place, value, save, beforeOpen }: Props) {
  const seal = validSeal(value);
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
    setOpen(true);
  };
  const apply = (next: Seal | null) => {
    if (next !== seal && save) {
      applied.current = true;
      save(next);
      feedback(next ? 'stamp' : 'soft');
    }
    setOpen(false);
  };
  const label = seal ? wax[seal][1] : 'Añadir sello de lacre';
  if (!save && !seal) return null;
  const image = seal ? <img ref={art} className={styles.wax} src={wax[seal][0]} draggable={false} alt={save ? '' : label} /> :
    <svg viewBox="0 0 40 40" className={styles.empty} aria-hidden="true">
      <path d="M20 2Q25 1 29 5T37 15Q40 23 35 29T23 37Q14 39 8 33T3 16Q4 6 14 4Z"/>
      <circle cx="20" cy="20" r="13.5"/><path d="M13 20h14M20 13v14" strokeWidth="2.6"/>
    </svg>;
  return <div className={styles.slot} data-place={place} data-wax={seal ?? undefined}
    onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
    {save ? <button type="button" className={styles.trigger} title={label} aria-haspopup="dialog"
      aria-label={seal ? 'Cambiar sello de lacre · ' + label : label}
      onClick={show} onContextMenu={(e) => { e.preventDefault(); show(); }}
      onPointerDown={(e) => { if (e.isPrimary && e.button === 0) hold.current = window.setTimeout(show, 450); }}
      onPointerUp={stop} onPointerCancel={stop} onPointerLeave={stop}>
      {image}
    </button> : image}
    {save && <Sheet open={open} onClose={() => setOpen(false)} title="Sellos de lacre" paper width={460}>
      <div className={styles.tray}>
        {keys.map((key) => <button key={key} type="button" aria-pressed={key === seal} onClick={() => apply(key)}>
          <img src={wax[key][0]} alt="" draggable={false} />
          {wax[key][1]}
        </button>)}
      </div>
      {seal && <button className={styles.remove} type="button" onClick={() => apply(null)}>Retirar sello</button>}
    </Sheet>}
  </div>;
}
