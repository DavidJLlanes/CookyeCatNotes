import { createContext, useContext, useId, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { addMonths, fromKey, isDayKey, monthGrid, monthStart, type CalendarEvent, type DayKey } from '@/core/agenda';
import { useNotes } from '@/features/notes/notesStore';
import { saveEvent } from './agendaActions';
import { useUi } from '@/features/shell/uiStore';
import { feedback } from '@/features/sound/feedback';
import { Sheet } from '@/ui/Sheet';
import { Icon } from '@/ui/icons/Icon';
import { useAgendaView } from './viewStore';
import { dayNumber, longDate, monthTitle } from './format';
import css from './Events.module.css';

const palette = [
  ['Salvia', '#517858'], ['Burdeos', '#913d50'], ['Ocre', '#b57a23'],
  ['Petróleo', '#376b79'], ['Terracota', '#ae583b'], ['Malva', '#79567d'],
] as const;
type Entry = CalendarEvent & { id: string };
type Draft = CalendarEvent & { id?: string };
const dates = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const period = (e: CalendarEvent) => dates.formatRange(fromKey(e.start), fromKey(e.end));
const tint = (color: string) => ({ '--dye': color } as CSSProperties);
const forDay = (items: Entry[], day: DayKey) => items.filter((e) => e.start <= day && day <= e.end);
const Events = createContext<{ items: Entry[]; edit: (entry?: Entry) => void }>({ items: [], edit: () => {} });

export function EventProvider({ events, day, children }: {
  events: ReadonlyMap<string, CalendarEvent>; day: DayKey; children: ReactNode;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  // An event with a colour this version doesn't know (a newer device) is still shown, in the first colour.
  const items = useMemo(() => Array.from(events, ([id, e]) => ({ ...e, id,
      color: palette.some((p) => p[1] === e.color) ? e.color : palette[0][1] }))
    .filter((e) => isDayKey(e.start) && isDayKey(e.end) && e.end >= e.start && typeof e.name === 'string')
    .sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id)), [events]);
  const edit = (entry?: Entry) => setDraft(entry ?? { start: day, end: day, name: '', color: palette[0][1] });
  const close = () => setDraft(null);
  return <Events.Provider value={{ items, edit }}>
    {children}
    <Sheet open={!!draft} onClose={close} title={draft?.id ? 'Editar evento' : 'Eventos'} paper width={460}>
      {draft && <EventForm key={draft.id ?? 'new'} initial={draft} close={close} />}
    </Sheet>
  </Events.Provider>;
}

export function EventLauncher({ className, labelClass }: { className?: string; labelClass?: string }) {
  const { edit } = useContext(Events);
  return <button type="button" className={className} title="Eventos" aria-label="Eventos" onClick={() => edit()}>
    <Icon name="palette" size={17} /><span className={labelClass} data-compact>Eventos</span>
  </button>;
}

export function EventBands({ day, id }: { day: DayKey; id: string }) {
  const active = forDay(useContext(Events).items, day);
  return <span id={id} className={css.bands} title={active.map((e) => e.name).join(' · ')}>
    {active.map((e) => <span key={e.id} style={tint(e.color)} data-first={day === e.start || undefined}
      data-last={day === e.end || undefined}><span className="visually-hidden">{e.name} </span></span>)}
  </span>;
}

export function DayEvents({ day }: { day: DayKey }) {
  const { items, edit } = useContext(Events);
  const active = forDay(items, day);
  if (!active.length) return null;
  return <div className={css.list}>{active.map((e) =>
    <button type="button" key={e.id} style={tint(e.color)} onClick={() => edit(e)}>
      <b>{e.name}</b><small>{period(e)}</small>
    </button>)}</div>;
}

function EventForm({ initial, close }: { initial: Draft; close: () => void }) {
  const { items, edit } = useContext(Events);
  const [name, setName] = useState(initial.name);
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const bandPrefix = useId();
  const [color, setColor] = useState(initial.color);
  const [month, setMonth] = useState(monthStart(initial.start));
  const [anchor, setAnchor] = useState('');
  const valid = isDayKey(start) && isDayKey(end) && end >= start;
  const choose = (day: DayKey) => {
    if (!anchor) {
      setStart(day);
      setEnd(day);
      setAnchor(day);
    } else {
      setStart(day < anchor ? day : anchor);
      setEnd(day < anchor ? anchor : day);
      setAnchor('');
    }
  };
  const save = () => {
    if (!valid || !name.trim()) return;
    const event = { start, end, color, name: name.trim() };
    if (!saveEvent(event, initial.id)) {
      useUi.getState().toast('El evento ya no está disponible.');
      close();
      return;
    }
    const view = useAgendaView.getState();
    if (view.mode === 'month' && (monthStart(start) > view.month || monthStart(end) < view.month)) {
      view.setMonth(start);
    }
    feedback('ink');
    close();
    useUi.getState().toast('Evento guardado · ' + period(event));
  };
  const remove = () => {
    if (!initial.id) return;
    const run = useNotes.getState().deleteForever([initial.id]);
    close();
    useUi.getState().toast('Evento eliminado', { label: 'Deshacer', run });
  };
  return <form className={css.form} style={tint(color)} onSubmit={(e) => { e.preventDefault(); save(); }}>
    <label>Nombre del evento
      <input value={name} required maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="Vacaciones, festival…" />
    </label>
    <div className={css.colors} role="group" aria-label="Color del evento">
      {palette.map(([title, hex]) => <button key={hex} type="button" style={tint(hex)} aria-label={title} title={title}
        aria-pressed={color === hex} onClick={() => setColor(hex)}>{color === hex && <Icon name="check" size={18}/>}</button>)}
    </div>
    <div className={css.dates}>
      <label>Desde<input type="date" required value={start} onChange={(e) => {
        const d = e.target.value;
        setAnchor('');
        setStart(d);
        if (isDayKey(d)) {
          setMonth(monthStart(d));
          if (end < d || start === end) setEnd(d);
        }
      }} /></label>
      <label>Hasta<input type="date" required value={end} min={start} onChange={(e) => {
        setAnchor('');
        setEnd(e.target.value);
      }} /></label>
    </div>
    <small aria-live="polite">{!valid ? 'Revisa las fechas de inicio y fin.' : anchor ?
      'Elige el último día. Puedes pasar de mes.' : 'Toca el primer y el último día en el calendario.'}</small>
    <div className={css.month}>
      <button type="button" aria-label="Mes anterior" onClick={() => setMonth(addMonths(month, -1))}>‹</button>
      {monthTitle(month)}
      <button type="button" aria-label="Mes siguiente" onClick={() => setMonth(addMonths(month, 1))}>›</button>
    </div>
    <div className={css.grid}>
      {['L','M','X','J','V','S','D'].map((d) => <small key={d}>{d}</small>)}
      {monthGrid(month).flat().map((d, i) => d ?
        <button key={d} type="button" aria-label={longDate(d)} aria-describedby={bandPrefix + d}
          aria-pressed={valid && start <= d && d <= end}
          data-edge={d === start || d === end || undefined} onClick={() => choose(d)}>
          <EventBands day={d} id={bandPrefix + d} />
          <span className={css.number}>{dayNumber(d)}</span>
        </button> :
        <span key={i}/>)}
    </div>
    <button className={css.save} type="submit" disabled={!valid || !name.trim()}>Guardar evento</button>
    {initial.id ? <button className={css.delete} type="button" onClick={remove}>Eliminar evento</button> :
      items.length > 0 && <div className={css.list}>
        <strong>Eventos guardados</strong>
        {items.map((e) => <button key={e.id} type="button" style={tint(e.color)} onClick={() => edit(e)}>
          <b>{e.name}</b><small>{period(e)}</small>
        </button>)}
      </div>}
  </form>;
}
