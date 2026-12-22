import { isDayPage } from '@/core/agenda';
import { useNotes } from '@/features/notes/notesStore';
import { useUnlocked } from '@/features/privacy/privacyStore';
import { useRef, useState, type ReactNode } from 'react';
import { Sheet } from '@/ui/Sheet';
import { Button } from '@/ui/Controls';
import { longDate } from '@/features/agenda/format';
import { useAgendaView } from '@/features/agenda/viewStore';
import { months, parts, changeDate, pad } from './calendarModel';
import css from './Calendar.module.css';

function Wheel({ name, value, min, max, format, onChange }: {
  name: string; value: number; min: number; max: number; format(n: number): string; onChange(n: number): void;
}) {
  const y = useRef<number | null>(null);
  const step = (n: number) => onChange(n > max ? min : n < min ? max : n);
  return <div className={css.wheel}>
    <button type="button" aria-label={name + ' anterior'} onClick={() => step(value - 1)}>⌃</button>
    <div role="spinbutton" tabIndex={0} aria-label={name} aria-valuenow={value} aria-valuetext={format(value)}
      aria-valuemin={min} aria-valuemax={max}
      onKeyDown={e => {
        if (!['ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(e.key)) return;
        e.preventDefault();
        if (e.key === 'Home' || e.key === 'End') return onChange(e.key === 'Home' ? min : max);
        const delta = e.key.startsWith('Page') ? 10 : 1;
        step(value + (e.key.endsWith('Up') ? delta : -delta));
      }}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        y.current = e.clientY;
      }}
      onPointerMove={e => {
        if (y.current === null || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const steps = Math.trunc((y.current - e.clientY) / 22);
        if (steps) { y.current -= steps * 22; step(value + steps); }
      }}
      onLostPointerCapture={() => { y.current = null; }}>
      <span key={value}>{format(value)}</span>
    </div>
    <button type="button" aria-label={name + ' siguiente'} onClick={() => step(value + 1)}>⌄</button>
  </div>;
}

export function Wheels({ value, change }: { value: string; change(day: string): void }) {
  const { year, month, day } = parts(value);
  return <div role="group" aria-label="Calendario perpetuo" className={css.frame}>
    <Wheel name="Día" min={1} max={new Date(year, month, 0).getDate()} value={day} format={pad}
      onChange={n => change(changeDate(value,'day',n))} />
    <Wheel name="Mes" min={1} max={12} value={month} format={n => months[n-1]!}
      onChange={n => change(changeDate(value,'month',n))} />
    <Wheel name="Año" min={1000} max={9998} value={year} format={String}
      onChange={n => change(changeDate(value,'year',n))} />
  </div>;
}

function DiaryIndex({ open }: { open(day: string): void }) {
  const notes = useNotes(s => s.notes);
  const unlocked = useUnlocked();
  const [limit, setLimit] = useState(8);
  const pages = Object.values(notes).filter(n => n.trashedAt === null && (!n.locked || unlocked) &&
    isDayPage(n) && (n.text.trim() || n.handwriting?.length)).sort((a,b) => b.id.localeCompare(a.id));
  if (!pages.length) return null;
  return <section className={css.diary}>
    <h3>Diario personal</h3>
    {pages.slice(0,limit).map(n => {
      const day = n.agenda!.day!;
      return <button key={day} type="button" onClick={() => open(day)}>
        <strong>{longDate(day)} · {day.slice(0,4)}</strong>
        <span>{n.text.trim().slice(0,90) || 'Página manuscrita'}</span>
      </button>;
    })}
    {limit < pages.length && <button type="button" onClick={() => setLimit(limit + 8)}>Entradas anteriores</button>}
  </section>;
}

export function DateDial({ day, children }: { day: string; children: ReactNode }) {
  const [picked, set] = useState('');
  const open = (key: string) => { set(''); useAgendaView.getState().openDay(key); };
  return <>
    <button type="button" className={css.trigger}
      title="Calendario perpetuo" onClick={() => set(day)}>
      <span className="visually-hidden">Calendario perpetuo · </span>{children}
    </button>
    {picked && <Sheet open paper title="Calendario perpetuo" onClose={() => set('')} width={430}>
      <Wheels value={picked} change={set} />
      <p className={css.date} aria-live="polite">{longDate(picked)} · {picked.slice(0,4)}</p>
      <Button onClick={() => open(picked)}>Abrir día</Button>
      <DiaryIndex open={open} />
    </Sheet>}
  </>;
}
