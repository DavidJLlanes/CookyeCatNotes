import { useMemo, useState } from 'react';
import { editedAt, type Note } from '@/core/note';
import { rectOf, useUi } from '@/features/shell/uiStore';
import { alphabet, drawers, records } from './catalogModel';
import css from './Catalog.module.css';

export type CatalogMode = 'wall' | 'index' | 'cards' | 'drawers';
const names = { wall: 'Muro', index: 'Índice A–Z', cards: 'Fichero', drawers: 'Cajones' };
const dates = new Intl.DateTimeFormat('es-ES', {day:'numeric', month:'short', year:'numeric'});

export function CatalogModes({ mode, archive, choose }: {
  mode: CatalogMode; archive: boolean; choose(mode: CatalogMode): void;
}) {
  return <div className={css.modes} role="group" aria-label="Consulta de notas">
    {(Object.keys(names) as CatalogMode[]).map(id => (archive || id !== 'drawers') &&
      <button key={id} type="button" aria-pressed={mode === id} onClick={() => choose(id)}>{names[id]}</button>)}
  </div>;
}

export function Catalog({ notes, unlocked, mode, labels }: {
  notes: Note[]; unlocked: boolean; mode: CatalogMode; labels: {id:string; name:string}[];
}) {
  const all = useMemo(() => records(notes, unlocked), [notes, unlocked]);
  const [picked, pick] = useState('');
  const [limit, more] = useState(40);
  const cabinet = mode === 'drawers';
  const cards = mode === 'cards';
  const groups = new Map<string, number>();
  for (const row of all) {
    const key = cabinet ? row.drawer! : row.letter;
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  const current = groups.has(picked) ? picked : '';
  const shown = current ? all.filter(row => (cabinet ? row.drawer : row.letter) === current) : all;
  return <section className={css.catalog} aria-label={names[mode]}>
    {!cards && <div className={cabinet ? css.cabinet : css.tabs}>
      {(cabinet ? drawers : alphabet).map(key =>
        <button type="button" key={key} disabled={!groups.has(key)} aria-pressed={current === key}
          onClick={() => { pick(current === key ? '' : key); more(40); }}>
          <span>{key}{cabinet && ' · ' + (groups.get(key) ?? 0)}</span>
        </button>)}
    </div>}
    {(!cabinet || current) && <>
      <div className={cards ? css.cards : css.list}>
        {shown.slice(0, limit).map(({ note, hidden, title, letter }) => (
          <button type="button" key={note.id} onClick={e => useUi.getState().openEditor(note.id, rectOf(e.currentTarget))}>
            <small>{letter} · {dates.format(cards ? note.createdAt : editedAt(note))}</small>
            <strong>{title}</strong>
            {cards && !hidden && <>
              {note.title.trim() && <span>{note.text.slice(0,210)}</span>}
              <em>{labels.filter(label => note.labels.includes(label.id)).map(label => label.name).join(' · ')}</em>
            </>}
          </button>
        ))}
      </div>
      {shown.length > limit && <button className={css.more} type="button" onClick={() => more(limit + 40)}>Ver más</button>}
    </>}
  </section>;
}
