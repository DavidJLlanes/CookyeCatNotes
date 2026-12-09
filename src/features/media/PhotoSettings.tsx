import { useEffect, useRef, useState } from 'react';
import { useNotes } from '@/features/notes/notesStore';
import { useUi } from '@/features/shell/uiStore';
import { Button } from '@/ui/Controls';
import { optimizePhotos, photosToOptimize, type OptimizeProgress } from './optimizePhotos';
import styles from './PhotoSettings.module.css';

const mb = (bytes: number): string =>
  bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`;

/** Ajustes › Fotos: how photos are kept, and converting the ones saved before v1.9.3. */
export function PhotoSettings() {
  const notes = useNotes((s) => s.notes);
  const pending = photosToOptimize().length;
  const [confirm, setConfirm] = useState(false);
  const [progress, setProgress] = useState<OptimizeProgress | null>(null);
  const [running, setRunning] = useState(false);
  const job = useRef<AbortController | null>(null);
  useEffect(() => () => job.current?.abort(), []);
  void notes; // re-count when notes change

  const run = async (): Promise<void> => {
    setConfirm(false);
    setRunning(true);
    const controller = new AbortController();
    job.current = controller;
    const result = await optimizePhotos(setProgress, controller.signal);
    job.current = null;
    setRunning(false);
    const saved = result.before - result.after;
    useUi
      .getState()
      .toast(
        controller.signal.aborted
          ? 'Conversión detenida. Las fotos que faltan siguen como estaban.'
          : saved > 0
            ? `Fotos optimizadas: ${mb(saved)} menos`
            : 'Fotos revisadas',
      );
  };

  const pct = progress && progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  return (
    <div className={styles.box}>
      <p className={styles.note}>Las fotos nuevas se guardan a 1200 px en su lado más largo, en WebP al 70 %.</p>
      {running && progress ? (
        <div className={styles.progress} role="status" aria-live="polite">
          <div className={styles.bar} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
            <span style={{ width: pct + '%' }} />
          </div>
          <small>
            {progress.done} de {progress.total} fotos
            {progress.before > progress.after ? ` · ${mb(progress.before - progress.after)} menos` : ''}
          </small>
          <Button variant="ghost" onClick={() => job.current?.abort()}>
            Detener
          </Button>
        </div>
      ) : pending > 0 ? (
        confirm ? (
          <div className={styles.confirm}>
            <p>
              Se convertirán {pending === 1 ? '1 foto' : `${pending} fotos`} guardadas antes. Cada una se sustituye solo
              cuando la nueva ya está guardada; los dibujos y pies de foto se conservan. Puedes detenerlo cuando
              quieras.
            </p>
            <div className={styles.row}>
              <Button variant="ghost" onClick={() => setConfirm(false)}>
                Cancelar
              </Button>
              <Button variant="primary" onClick={() => void run()}>
                Convertir
              </Button>
            </div>
          </div>
        ) : (
          <div className={styles.row}>
            <span>{pending === 1 ? '1 foto antigua' : `${pending} fotos antiguas`} ocupan más de lo necesario.</span>
            <Button variant="primary" onClick={() => setConfirm(true)}>
              Optimizar
            </Button>
          </div>
        )
      ) : (
        <small className={styles.ok}>Todas tus fotos ya están optimizadas.</small>
      )}
    </div>
  );
}
