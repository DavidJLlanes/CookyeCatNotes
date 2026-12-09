import { useState } from 'react';
import type { Note } from '@/core/note';
import { displayTitle } from '@/core/content';
import { useUnlocked } from '@/features/privacy/privacyStore';
import { Sheet } from '@/ui/Sheet';
import { saveStack, unstack } from './stacks';
import styles from './Wall.module.css';

export function StackDialog({ notes, close }: { notes: Note[]; close(): void }) {
  const existing = notes[0]?.stack;
  const [name, setName] = useState(existing?.name ?? '');
  const [coverId, setCover] = useState(existing?.coverId ?? notes[0]?.id ?? '');
  const unlocked = useUnlocked();
  const ids = notes.map((n) => n.id);
  return (
    <Sheet open onClose={close} title={existing ? 'Editar pila' : 'Crear pila'}>
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          saveStack(ids, name, coverId, existing?.id);
          close();
        }}
      >
        <label>
          Nombre de la pila
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Próxima salida"
            maxLength={100}
          />
        </label>
        <label>
          Nota de portada
          <select value={coverId} onChange={(e) => setCover(e.target.value)}>
            {notes.map((n) => (
              <option key={n.id} value={n.id}>
                {displayTitle(n, unlocked)}
              </option>
            ))}
          </select>
        </label>
        <div className={styles.actions}>
          <button type="submit" className={styles.primary}>
            Guardar pila
          </button>
          {existing && (
            <button
              type="button"
              onClick={() => {
                unstack(ids);
                close();
              }}
            >
              Separar notas
            </button>
          )}
          <button type="button" onClick={close}>
            Cancelar
          </button>
        </div>
      </form>
    </Sheet>
  );
}
