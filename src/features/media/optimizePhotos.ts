import { newId } from '@/core/id';
import { PHOTO_MAX_EDGE, PHOTO_QUALITY, type Photo } from '@/core/media';
import { repository } from '@/data';
import { useNotes } from '@/features/notes/notesStore';
import { encodeAsset, loadImage } from './assets';
import { canvasToPhoto, drawScaled, dropThumb } from './thumbs';

/** Photos saved before v1.9.3 (bigger than 1200 px or not WebP) in notes that can still change. */
export function photosToOptimize(): { noteId: string; photo: Photo }[] {
  return Object.values(useNotes.getState().notes).flatMap((n) =>
    n.trashedAt !== null
      ? []
      : (n.media ?? []).flatMap((m) =>
          m.kind === 'photo' && (m.mime !== 'image/webp' || Math.max(m.width, m.height) > PHOTO_MAX_EDGE)
            ? [{ noteId: n.id, photo: m }]
            : [],
        ),
  );
}

export interface OptimizeProgress {
  done: number;
  total: number;
  before: number;
  after: number;
  skipped: number;
}

/**
 * Re-encodes old photos to PHOTO_MAX_EDGE px WebP, one at a time. Each swap
 * writes the new file and the note in the same storage transaction that
 * drops the old file, so a photo is never left without its file: if
 * anything fails, the old one stays exactly as it was. Drawings (stored as
 * proportions) and captions are kept; the note doesn't move in "recent".
 */
export async function optimizePhotos(
  onProgress: (p: OptimizeProgress) => void,
  signal: AbortSignal,
): Promise<OptimizeProgress> {
  const queue = photosToOptimize();
  const p: OptimizeProgress = { done: 0, total: queue.length, before: 0, after: 0, skipped: 0 };
  onProgress({ ...p });
  for (const { noteId, photo } of queue) {
    if (signal.aborted) break;
    try {
      const current = useNotes.getState().notes[noteId]?.media?.find((m) => m.id === photo.id);
      const old = current?.kind === 'photo' ? await repository.readAsset(current) : null;
      if (!current || current.kind !== 'photo' || !old) {
        p.skipped++; // Gone, or its file hasn't arrived on this device yet.
        continue;
      }
      const url = URL.createObjectURL(old);
      let blob: Blob, width: number, height: number;
      try {
        const image = await loadImage(url);
        const canvas = drawScaled(image, image.naturalWidth, image.naturalHeight, PHOTO_MAX_EDGE);
        blob = await canvasToPhoto(canvas, PHOTO_QUALITY);
        ({ width, height } = canvas);
        canvas.width = canvas.height = 0;
      } finally {
        URL.revokeObjectURL(url);
      }
      if (blob.size >= old.size && current.mime === blob.type) {
        p.skipped++; // Already as small as it gets.
        continue;
      }
      const id = newId();
      const parts = await encodeAsset(blob, id);
      await useNotes
        .getState()
        .attach(noteId, { ...current, id, mime: blob.type, parts: parts.length, width, height }, parts, {
          replace: current.id,
          touch: false,
        });
      void dropThumb(current.id);
      p.before += old.size;
      p.after += blob.size;
    } catch {
      p.skipped++;
    } finally {
      p.done++;
      onProgress({ ...p });
      // Let the page breathe between photos (and the sync catch up).
      await new Promise((r) => setTimeout(r, 30));
    }
  }
  return p;
}
