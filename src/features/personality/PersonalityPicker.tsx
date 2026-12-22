import type { Personality } from '@/core/personality';
import { Details, Fold, Folio, sheetAttributes } from './Details';
import styles from './PersonalityPicker.module.css';

interface Props {
  note: Personality & { id: string; pinned: boolean };
  save(patch: Personality): void;
}

function Choices<T extends string | null>({
  label,
  options,
  value,
  choose,
}: {
  label: string;
  options: [T, string][];
  value: T;
  choose(value: T): void;
}) {
  return (
    <fieldset>
      <legend>{label}</legend>
      {options.map(([key, name]) => (
        <button type="button" key={name} aria-pressed={key === value} onClick={() => choose(key)}>
          {name}
        </button>
      ))}
    </fieldset>
  );
}

const toggles = [
  ['folded', 'Esquina doblada'],
  ['tape', 'Cinta adhesiva'],
  ['postcard', 'Postal'],
  ['torn', 'Papel rasgado'],
  ['numbered', 'Numeración'],
] as const;

export function PersonalityPicker({ note, save }: Props) {
  const sample = { ...note, pinned: true };
  return (
    <div className={styles.picker}>
      <div className={styles.sample} aria-hidden="true" {...sheetAttributes(note)}>
        {note.folded && <Fold />}
        <Details note={sample} />
        <Folio note={sample} />
      </div>
      <Choices
        label="Clip al fijar la nota"
        value={note.clip ?? 'brass'}
        options={[
          ['none', 'Sin clip'],
          ['brass', 'Latón'],
          ['copper', 'Cobre'],
          ['steel', 'Acero'],
        ]}
        choose={(clip) => save({ clip })}
      />
      <Choices
        label="Chincheta"
        value={note.tack ?? null}
        options={[
          [null, 'Sin'],
          ['porcelain', 'Porcelana'],
          ['glass', 'Cristal'],
          ['metal', 'Metal'],
        ]}
        choose={(tack) => save({ tack })}
      />
      <Choices
        label="Fotografías"
        value={note.frame ?? null}
        options={[
          [null, 'Original'],
          ['instant', 'Polaroid'],
          ['corners', 'Esquineras'],
          ['baryta', 'Baritado'],
        ]}
        choose={(frame) => save({ frame })}
      />
      <label>
        Etiqueta colgante
        <input
          maxLength={24}
          placeholder="Sin etiqueta"
          value={note.tag ?? ''}
          onChange={(event) => save({ tag: event.target.value })}
        />
      </label>
      <fieldset>
        <legend>Acabados</legend>
        {toggles.map(([key, label]) => {
          const active = note[key] ?? key === 'numbered';
          return (
            <button type="button" key={key} aria-pressed={active} onClick={() => save({ [key]: !active })}>
              {label}
            </button>
          );
        })}
      </fieldset>
    </div>
  );
}
