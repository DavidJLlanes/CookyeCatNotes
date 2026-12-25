import { useState } from 'react';
import { faces, inks, rulings, type InkName, type PenStroke, type Writing } from '@/core/writing';
import { Icon } from '@/ui/icons/Icon';
import { Sheet } from '@/ui/Sheet';
import { Handwriting, PenPad } from './PenPad';
import styles from './WritingPicker.module.css';
import './stationery.css';

/** One shared empty drawing: the pen's undo steps recognise a drawing by identity. */
const NO_STROKES: PenStroke[] = [];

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

/** The pen, its eraser and its inks. */
function PenDesk({ note, save, erase }: { note: Writing; save(change: Writing): void; erase?: boolean }) {
  const [nib, setNib] = useState<InkName>(note.writingInk ?? 'royal');
  return <>
    <PenPad ink={nib} strokes={note.handwriting ?? NO_STROKES} erase={erase} save={handwriting => save({ handwriting })} />
    <Choices label="Tinta de la pluma" value={nib} items={inks} choose={key => setNib(key ?? 'royal')} ink />
  </>;
}

/** A page's drawing. Pressing it opens the pen with the eraser ready, so what was drawn can be removed there and then. */
export function Drawing({ note, save, beforeOpen, tint }: {
  note?: Writing;
  /** Without it the drawing is only shown. */
  save?(change: Writing): void;
  beforeOpen?(): void;
  tint?: string;
}) {
  const [open, setOpen] = useState(false);
  const strokes = note?.handwriting;
  return <>
    {!!strokes?.length && (save
      ? <button type="button" className={styles.drawing} aria-label="Editar o borrar el dibujo" title="Editar o borrar el dibujo"
          onClick={() => { beforeOpen?.(); setOpen(true); }}>
          <Handwriting strokes={strokes} />
          <span className={styles.badge} aria-hidden="true"><Icon name="eraser" size={18} /></span>
        </button>
      : <Handwriting strokes={strokes} />)}
    {save && <Sheet open={open} onClose={() => setOpen(false)} title="Escritura a mano" tint={tint}>
      <div className={styles.picker}><PenDesk note={note ?? {}} save={save} erase /></div>
    </Sheet>}
  </>;
}

export function WritingPicker({ note, save }: { note: Writing; save(change: Writing): void }) {
  const [pen, toggle] = useState(false);
  return <div className={styles.picker}>
    <div className={styles.row}>
      <button type="button" aria-pressed={!pen} onClick={() => toggle(false)}>Texto y papel</button>
      <button type="button" aria-pressed={pen} onClick={() => toggle(true)}>Pluma estilográfica</button>
    </div>
    {pen ? <PenDesk note={note} save={save} /> : <>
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
