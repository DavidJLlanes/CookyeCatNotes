import { useEffect, useRef, useState } from 'react';
import { useNotes } from '@/features/notes/notesStore';
import { usePrivacy, useUnlocked } from '@/features/privacy/privacyStore';
import { displayTitle } from '@/core/content';
import { Sheet } from '@/ui/Sheet';
import { Icon } from '@/ui/icons/Icon';
import { download, renderComposition } from './render';
import styles from './Export.module.css';

export function ExportDialog({ ids, close }: { ids: string[]; close(): void }) {
  const notes = useNotes((s) => s.notes),
    unlocked = useUnlocked();
  const [order, setOrder] = useState(ids),
    [title, setTitle] = useState('Mis notas');
  const [pages, setPages] = useState<HTMLCanvasElement[]>([]),
    [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const preview = useRef<HTMLDivElement>(null),
    revision = useRef(0);
  const ordered = order.flatMap((id) => (notes[id] ? [notes[id]!] : []));
  const signature = ordered.map((n) => n.id + ':' + n.updatedAt).join('|');
  const allowed = !ordered.some((n) => n.locked) || unlocked;
  useEffect(() => {
    const version = ++revision.current;
    setPages([]);
    setError('');
    if (!allowed) return;
    setBusy(true);
    const timer = setTimeout(() => {
      void renderComposition(ordered, title)
        .then((result) => {
          if (revision.current !== version) return;
          setPages(result);
          setPage(0);
        })
        .catch((e) => {
          if (revision.current === version) setError((e as Error).message);
        })
        .finally(() => {
          if (revision.current === version) setBusy(false);
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      revision.current++;
    };
  }, [signature, title, allowed]);
  useEffect(() => {
    preview.current?.replaceChildren();
    if (pages[page]) preview.current?.append(pages[page]!);
  }, [pages, page]);
  function move(i: number, step: number) {
    setOrder((current) => {
      const next = [...current];
      [next[i], next[i + step]] = [next[i + step]!, next[i]!];
      return next;
    });
  }
  async function pdf() {
    try {
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      pages.forEach((canvas, i) => {
        if (i) doc.addPage();
        doc.addImage(canvas.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, 210, 297);
      });
      download(doc.output('blob'), 'CookyeCat-notas.pdf');
    } catch {
      setError('No se pudo crear el PDF. Inténtalo otra vez.');
    }
  }
  return (
    <Sheet open onClose={close} title="Compartir composición" width={780}>
      {allowed ? (
        <div className={styles.layout}>
          <div className={styles.controls}>
            <label>
              Título
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
            </label>
            <ol>
              {ordered.map((n, i) => (
                <li key={n.id}>
                  <span>{displayTitle(n, unlocked)}</span>
                  <button
                    type="button"
                    aria-label={'Subir nota ' + (i + 1)}
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={'Bajar nota ' + (i + 1)}
                    disabled={i === ordered.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    ↓
                  </button>
                </li>
              ))}
            </ol>
            <div className={styles.buttons}>
              <button
                type="button"
                disabled={!pages.length || busy}
                onClick={() =>
                  pages[page]?.toBlob((blob) => {
                    if (blob) download(blob, 'CookyeCat-notas-' + (page + 1) + '.png');
                  })
                }
              >
                <Icon name="image" size={18} /> Descargar PNG
              </button>
              <button type="button" disabled={!pages.length || busy} onClick={() => void pdf()}>
                <Icon name="download" size={18} /> Descargar PDF
              </button>
            </div>
            {pages.length > 1 && (
              <div className={styles.buttons}>
                <button type="button" disabled={!page} onClick={() => setPage(page - 1)}>
                  Anterior
                </button>
                <span>
                  {page + 1} / {pages.length}
                </span>
                <button type="button" disabled={page === pages.length - 1} onClick={() => setPage(page + 1)}>
                  Siguiente
                </button>
              </div>
            )}
            {busy && <p role="status">Componiendo…</p>}
            {error && <p role="alert">{error}</p>}
          </div>
          <div className={styles.preview} ref={preview} aria-label="Vista previa de la composición" />
        </div>
      ) : (
        <button type="button" onClick={() => void usePrivacy.getState().unlock()}>
          Desbloquear notas privadas
        </button>
      )}
    </Sheet>
  );
}
