import { Pigment } from '@/features/physical/PaperEffects';
import { WritingPicker } from '@/features/writing/WritingPicker';
import type { Writing } from '@/core/writing';
import { PersonalityPicker } from '@/features/personality/PersonalityPicker';
import type { Personality } from '@/core/personality';
import { useState } from 'react';
import type { Note } from '@/core/note';
import '@/ui/stationery.css';
import { SealPicker, WaxSeal, Stitch, ThreadPicker, validSeal } from '@/features/seals/WaxSeal';
import { AnimatePresence, motion } from 'motion/react';
import { NOTE_COLORS, type Seal, type NoteBorder, type NoteColor, type Paper } from '@/core/note';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { spring } from '@/ui/motion';
import styles from './ColorPicker.module.css';

interface ColorPickerProps {
  value: NoteColor;
  onChange(color: NoteColor): void;
}

export function ColorPicker({ value, onChange }: ColorPickerProps) {
  return (
    <>
      <div className={styles.grid} role="radiogroup" aria-label={t.note.color}>
        {NOTE_COLORS.map((c, i) => (
          <motion.button
            key={c}
            type="button"
            role="radio"
            aria-checked={c === value}
            aria-label={t.colors[c]}
            title={t.colors[c]}
            className={styles.swatch}
            data-color={c}
            style={{ ['--swatch' as string]: `var(--note-${c})` }}
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ ...spring.jelly, delay: i * 0.018 }}
            whileHover={{ scale: 1.1, y: -2 }}
            whileTap={{ scale: 0.86 }}
            onClick={() => {
              feedback('pick');
              onChange(c);
            }}
          >
            {c === 'default' && <Icon name="noColor" size={20} className={styles.noColor} />}
            <AnimatePresence>
              {c === value && (
                <motion.span
                  className={styles.check}
                  initial={{ scale: 0, rotate: -40 }}
                  animate={{ scale: 1, rotate: 0 }}
                  exit={{ scale: 0 }}
                  transition={spring.jelly}
                >
                  <Icon name="check" size={16} strokeWidth={3} />
                </motion.span>
              )}
            </AnimatePresence>
          </motion.button>
        ))}
      </div>
      <p className={styles.name} aria-live="polite">
        <span className={styles.nameDot} style={{ ['--swatch' as string]: `var(--note-${value})` }} />
        {t.colors[value]}
      </p>
    </>
  );
}

const papers: readonly [Paper | null, string][] = [
  [null, 'Original'],
  ['cotton', 'Algodón'],
  ['recycled', 'Reciclado'],
  ['parchment', 'Pergamino'],
  ['washi', 'Papel japonés'],
  ['card', 'Cartulina'],
];

interface PaperPickerProps {
  color: NoteColor;
  paper?: Paper | null;
  onChange(paper: Paper | null): void;
}

export function PaperPicker({ color, paper, onChange }: PaperPickerProps) {
  const selected = papers.find(([id]) => id === paper)?.[0] ?? null;
  return (
    <fieldset className={styles.papers}>
      <legend>Papel</legend>
      <div className={styles.samples} style={{ ['--sample' as string]: `var(--note-${color})` }}>
        {papers.map(([id, name]) => (
          <button key={name} type="button" aria-pressed={selected === id}
            onClick={() => {
              if (id === selected) return;
              feedback('pick');
              onChange(id);
            }}>
            <span data-paper={id ?? undefined} aria-hidden="true">
              {selected === id && <Icon name="check" size={17} strokeWidth={3} />}
            </span>
            {name}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

const borders: readonly [NoteBorder | 'sewn' | null, string][] = [
  [null, 'Sin borde'],
  ['gold', 'Dorado'],
  ['metal', 'Metálico'],
  ['sewn', 'Cosido'],
  ['die-cut', 'Troquelado'],
  ['aged', 'Envejecido'],
];

interface BorderPickerProps extends Pick<PaperPickerProps, 'color' | 'paper'> {
  stitch?: Seal | null;
  border?: NoteBorder | null;
  onChange(border: NoteBorder | null, stitch: Seal | null): void;
}

export function BorderPicker({ color, paper, border, stitch, onChange }: BorderPickerProps) {
  const thread = validSeal(stitch);
  const selected = thread ? 'sewn' : (borders.find(([id]) => id === border)?.[0] ?? null);
  return (
    <fieldset className={styles.papers}>
      <legend>Borde</legend>
      <div className={styles.samples} style={{ ['--sample' as string]: `var(--note-${color})` }}>
        {borders.map(([id, name]) => (
          <button key={name} type="button" aria-pressed={selected === id}
            onClick={() => {
              if (id === selected) return;
              feedback('pick');
              if (id === 'sewn') onChange(null, 'done');
              else onChange(id, null);
            }}>
            <span className={styles.trimSample} data-note-border={id ?? undefined}
              data-paper={paper ?? undefined} aria-hidden="true">
              {id === 'sewn' ? <Stitch value={thread ?? 'done'} /> : id && <i className="note-trim" />}
              {selected === id && <Icon name="check" size={17} strokeWidth={3} />}
            </span>
            {name}
          </button>
        ))}
      </div>
      {thread && <div className={styles.threads}>
        <ThreadPicker value={thread} choose={(key) => onChange(null, key)} />
      </div>}
    </fieldset>
  );
}

const sharedSections = ['Color', 'Borde', 'Papel', 'Sello', 'Escritura'] as const;
const noteSections = [...sharedSections, 'Detalles'] as const;
type Appearance = Writing & Personality & Pick<Note, 'color' | 'paper' | 'border' | 'stitch' | 'seal'>;

export function AppearancePicker({ note, save, details }: {
  note: Appearance;
  // Day pages share paper and ink controls, but have no card or pin.
  details?: Pick<Note, 'id' | 'pinned'>;
  save(patch: Partial<Appearance>): void;
}) {
  const sections = details ? noteSections : sharedSections;
  const [section, select] = useState<typeof noteSections[number]>('Color');
  return <>
    <div className={styles.sections} data-details={details ? true : undefined} role="group" aria-label="Personalización">
      {sections.map((name) => (
        <button type="button" key={name} aria-pressed={section === name}
          onClick={() => select(name)}>{name}</button>
      ))}
    </div>
    {['Color','Sello','Borde'].includes(section) && (
      <div data-stock-preview="" aria-hidden="true" style={{position:'relative',isolation:'isolate',borderRadius:12,height:70,overflow:'hidden',
        background:'var(--note-' + note.color + ')',boxShadow:'inset 0 0 0 1px #8f633955',pointerEvents:'none'}}>
        <Pigment color={note.color} />
        <Stitch value={note.border ? null : note.stitch} />
        <WaxSeal place="editor" value={note.seal} />
      </div>
    )}
    {section === 'Color' && <ColorPicker value={note.color} onChange={(color) => save({ color })} />}
    {section === 'Borde' && <BorderPicker color={note.color} paper={note.paper} border={note.border}
      stitch={note.stitch} onChange={(border, stitch) => save({ border, stitch })} />}
    {section === 'Papel' && <PaperPicker color={note.color} paper={note.paper} onChange={(paper) => save({ paper })} />}
    {section === 'Sello' && <SealPicker value={note.seal} choose={(seal) => save({ seal })} />}
    {section === 'Escritura' && <WritingPicker note={note} save={save} />}
    {section === 'Detalles' && details && <PersonalityPicker note={{...note, ...details}} save={save} />}
  </>;
}
