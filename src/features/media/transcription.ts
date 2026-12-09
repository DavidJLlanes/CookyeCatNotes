import type { Segment } from '@/core/media';
import { mono16k } from './assets';

export async function transcribe(
  blob: Blob,
  signal: AbortSignal,
  progress: (message: string) => void,
): Promise<Segment[]> {
  const samples = await mono16k(blob);
  signal.throwIfAborted();
  const worker = new Worker(new URL('./transcribe.worker.ts', import.meta.url), { type: 'module' });
  return new Promise((resolve, reject) => {
    const end = () => {
      worker.terminate();
      signal.removeEventListener('abort', abort);
    };
    const fail = () => {
      end();
      reject(new Error('No se pudo transcribir. Comprueba la conexión para la primera descarga del modelo.'));
    };
    const abort = () => {
      end();
      reject(new DOMException('Cancelado', 'AbortError'));
    };
    signal.addEventListener('abort', abort, { once: true });
    worker.onerror = fail;
    worker.onmessage = ({ data }) => {
      if (data.error) return fail();
      if (data.segments) {
        end();
        resolve(data.segments);
      } else if (data.processing) progress('Transcribiendo en este dispositivo…');
      else progress('Preparando modelo · ' + data.progress + ' %');
    };
    worker.postMessage(samples, [samples.buffer]);
  });
}
