import { useState } from 'react';
import { faces, inks, rulings, type Writing, type InkName } from '@/core/writing';
import { PenPad } from './PenPad';
import styles from './WritingPicker.module.css';
import './stationery.css';

function Choices<K extends string>({ label, items, value, choose, reset, ink }: {
  label: string;
  items: Record<K, string>;
  value?: K | null;
  choose(value: K | null): void;
  reset?: string;
  ink?: boolean;
}) {
  return <fieldset>
    <legend>{label}</legend>
    <div className={styles.row}>
      {reset && <button type="button" aria-pressed={!value} onClick={() => choose(null)}>{reset}</button>}
      {(Object.keys(items) as K[]).map(key => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => choose(key)}>
          {ink && <i aria-hidden="true" data-writing-ink={key} />}
          {items[key]}
        </button>
      ))}
    </div>
  </fieldset>;
}

export function WritingPicker({ note, save }: { note: Writing; save(change: Writing): void }) {
  const [pen, toggle] = useState(false);
  const [nib, setNib] = useState<InkName>(note.writingInk ?? 'royal');
  return <div className={styles.picker}>
    <div className={styles.row}>
      <button type="button" aria-pressed={!pen} onClick={() => toggle(false)}>Texto y papel</button>
      <button type="button" aria-pressed={pen} onClick={() => toggle(true)}>Pluma estilográfica</button>
    </div>
    {pen ? <>
      <PenPad ink={nib} strokes={note.handwriting ?? []} save={handwriting => save({ handwriting })} />
      <Choices label="Tinta de la pluma" value={nib} items={inks} choose={key => setNib(key ?? 'royal')} ink />
    </> : <>
      <div className={styles.sample} data-face={note.typeface} data-writing-ink={note.writingInk} data-ruling={note.ruling}
        data-watermark={note.watermark} data-cap={note.dropCap || undefined} aria-hidden="true">
        <p>Una tarde de diciembre</p>
      </div>
      <Choices label="Tinta del texto" value={note.writingInk} items={inks} choose={writingInk => save({ writingInk })} reset="Automática" ink />
      <Choices label="Tipografía" value={note.typeface} items={faces} choose={typeface => save({ typeface })} reset="Original" />
      <Choices label="Pauta" value={note.ruling} items={rulings} choose={ruling => save({ ruling })} reset="Original" />
      <Choices label="Filigrana" value={note.watermark} items={{ rosette: 'Rosetón', diamond: 'Arabesco' }}
        choose={watermark => save({ watermark })} reset="Sin filigrana" />
      <div className={styles.row}>
        <button type="button" aria-pressed={!!note.dropCap} onClick={() => save({ dropCap: !note.dropCap })}>Inicial capitular</button>
        <button type="button" aria-pressed={!!note.dateInscription} onClick={() => save({ dateInscription: !note.dateInscription })}>Fecha manuscrita</button>
      </div>
    </>}
  </div>;
}
