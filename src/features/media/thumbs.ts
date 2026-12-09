import Dexie, { type EntityTable } from 'dexie';
import { THUMB_MAX_EDGE, fitWithin, type Photo } from '@/core/media';
import { repository } from '@/data';

/**
 * Small copies of photos for the wall. They live in their own local cache
 * database: never synced, never part of a note, never in a backup. Losing it
 * costs nothing, each thumbnail is rebuilt from its photo the next time it
 * is shown (that is also how photos saved before v1.8.2 get theirs).
 */
interface ThumbEntry {
  id: string;
  blob: Blob;
}

class ThumbCache extends Dexie {
  thumbs!: EntityTable<ThumbEntry, 'id'>;
  constructor() {
    super('cookyecatnotes-thumbs');
    this.version(1).stores({ thumbs: 'id' });
  }
}

let cache: ThumbCache | null = null;
function db(): ThumbCache | null {
  if (typeof indexedDB === 'undefined') return null;
  cache ??= new ThumbCache();
  return cache;
}

/**
 * Canvas → WebP Blob. Browsers that can't write WebP themselves (Safari on
 * iPhone and Mac) use a small WebAssembly libwebp encoder, loaded only
 * there and only when needed. JPEG at the same quality is the last resort
 * (encoder unreachable, e.g. first use while offline).
 */
export async function canvasToPhoto(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  const native = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), type, quality));
  const webp = await native('image/webp');
  if (webp && webp.type === 'image/webp') return webp;
  try {
    const { default: encode } = await import('@jsquash/webp/encode');
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    const data = await encode(pixels, { quality: Math.round(quality * 100) });
    return new Blob([data], { type: 'image/webp' });
  } catch {
    const jpeg = await native('image/jpeg');
    if (jpeg) return jpeg;
  }
  throw new Error('Imagen ilegible');
}

export function drawScaled(source: CanvasImageSource, width: number, height: number, max: number): HTMLCanvasElement {
  const size = fitWithin(width, height, max);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, size.width, size.height);
  return canvas;
}

export async function saveThumb(id: string, blob: Blob): Promise<void> {
  thumbUrl(id, blob);
  try {
    await db()?.thumbs.put({ id, blob });
  } catch {
    // A cache: when the device is out of space the wall just uses the photo.
  }
}

async function buildThumb(photo: Photo): Promise<Blob | null> {
  const full = await repository.readAsset(photo);
  if (!full) return null;
  const url = URL.createObjectURL(full);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = drawScaled(image, image.naturalWidth, image.naturalHeight, THUMB_MAX_EDGE);
    const blob = await canvasToPhoto(canvas, 0.78);
    canvas.width = canvas.height = 0; // iOS keeps canvas memory until it is shrunk.
    void saveThumb(photo.id, blob);
    return blob;
  } catch {
    return full;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Thumbnail object URLs stay alive for the session: small, and shown again and again. */
const urls = new Map<string, string>();
export function peekThumbUrl(id: string): string | null {
  return urls.get(id) ?? null;
}
export function thumbUrl(id: string, blob: Blob): string {
  const hit = urls.get(id);
  if (hit) return hit;
  const url = URL.createObjectURL(blob);
  urls.set(id, url);
  return url;
}
function forgetUrl(id: string): void {
  const url = urls.get(id);
  if (url) URL.revokeObjectURL(url);
  urls.delete(id);
}

const inflight = new Map<string, Promise<Blob | null>>();

/** The wall-sized copy of a photo; null while the photo itself hasn't arrived (sync). */
export async function readThumb(photo: Photo): Promise<Blob | null> {
  try {
    const hit = await db()?.thumbs.get(photo.id);
    if (hit?.blob?.size) return hit.blob;
  } catch {
    // Cache unreadable: rebuild below.
  }
  let job = inflight.get(photo.id);
  if (!job) {
    job = buildThumb(photo).finally(() => inflight.delete(photo.id));
    inflight.set(photo.id, job);
  }
  return job;
}

export async function dropThumb(id: string): Promise<void> {
  forgetUrl(id);
  try {
    await db()?.thumbs.delete(id);
  } catch {
    // Nothing to do.
  }
}

/** Forgets thumbnails of photos that no longer exist (deleted, replaced, removed elsewhere). */
export async function pruneThumbs(keep: Set<string>): Promise<void> {
  try {
    const cache = db();
    if (!cache) return;
    const stale = (await cache.thumbs.toCollection().primaryKeys()).filter((id) => !keep.has(id));
    if (stale.length) await cache.thumbs.bulkDelete(stale);
    [...urls.keys()].filter((id) => !keep.has(id)).forEach(forgetUrl);
  } catch {
    // Best effort.
  }
}
