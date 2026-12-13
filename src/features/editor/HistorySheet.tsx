import { useEffect, useState } from 'react';
import { repository, type NoteVersion } from '@/data';
import { useNotes } from '@/features/notes/notesStore';
import { useUi } from '@/features/shell/uiStore';
import { feedback } from '@/features/sound/feedback';
import { fmt, formatFull, formatWhen, t } from '@/i18n';
import { Sheet } from '@/ui/Sheet';
import styles from './HistorySheet.module.css';

const h = t.history;
/** Preview of a version: enough to recognise it without filling the sheet. */
const PREVIEW_CHARS = 1500;

interface Props {
  noteId: string;
  open: boolean;
  onClose: () => void;
  tint?: string;
}

/** Brings back the words of an earlier version; the current ones are kept first, so it can be undone. */
async function restore(noteId: string, version: Pick<NoteVersion, 'title' | 'doc' | 'text'>): Promise<void> {
  const store = useNotes.getState();
  await store.flush();
  const current = useNotes.getState().notes[noteId];
  if (!current) return;
  await repository.saveVersion(current);
  const before = { title: current.title, doc: current.doc, text: current.text };
  store.update(noteId, { title: version.title, doc: version.doc, text: version.text });
  feedback('pop');
  useUi.getState().toast(h.restored, {
    label: h.undo,
    run: () => useNotes.getState().update(noteId, before),
  });
}

export function HistorySheet({ noteId, open, onClose, tint }: Props) {
  const [versions, setVersions] = useState<NoteVersion[] | null>(null);
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setVersions(null);
    setSelected(null);
    // Whatever is still being typed counts as the current version, not an old one.
    void useNotes
      .getState()
      .flush()
      .then(() => repository.listVersions(noteId))
      .then((list) => alive && setVersions(list))
      .catch(() => alive && setVersions([]));
    return () => {
      alive = false;
    };
  }, [open, noteId]);

  return (
    <Sheet open={open} onClose={onClose} title={h.title} width={420} tint={tint}>
      <p className={styles.intro}>{h.intro}</p>
      {versions === null ? (
        <p className={styles.empty} role="status">
          {h.loading}
        </p>
      ) : versions.length === 0 ? (
        <p className={styles.empty} role="status">
          {h.empty}
        </p>
      ) : (
        <ul className={styles.list}>
          {versions.map((v) => {
            const expanded = selected === v.id;
            const text = v.text.trim();
            const words = text ? text.split(/\s+/).length : 0;
            const headline = v.title.trim() || text.split('\n')[0] || h.emptyVersion;
            return (
              <li key={v.id} className={styles.item}>
                <button
                  type="button"
                  className={styles.row}
                  aria-expanded={expanded}
                  aria-controls={`version-${v.id}`}
                  onClick={() => setSelected(expanded ? null : (v.id ?? null))}
                >
                  <span className={styles.when} title={formatFull(v.editedAt)}>
                    {formatWhen(v.editedAt)}
                  </span>
                  <span className={styles.headline}>{headline}</span>
                  <span className={styles.size}>{fmt(h.count, { n: words })}</span>
                </button>
                {expanded && (
                  <div id={`version-${v.id}`} className={styles.preview}>
                    <p className={styles.text}>
                      {text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS)}…` : text || h.emptyVersion}
                    </p>
                    <button
                      type="button"
                      className={styles.restore}
                      onClick={() => {
                        onClose();
                        void restore(noteId, v);
                      }}
                    >
                      {h.restore}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}
