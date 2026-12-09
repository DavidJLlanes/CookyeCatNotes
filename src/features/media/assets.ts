import { useEffect, useState } from 'react';
import { newId } from '@/core/id';
import {
  PHOTO_MAX_EDGE,
  THUMB_MAX_EDGE,
  type AssetPart,
  type Attachment,
  type Photo,
  type Recording,
} from '@/core/media';
import { repository } from '@/data';
import { canvasToPhoto, drawScaled, peekThumbUrl, readThumb, saveThumb, thumbUrl } from './thumbs';

/**
 * Recently shown files keep their object URL, so reopening a note paints its
 * photo on the first frame instead of re-reading and re-decoding it.
 */
const recent = new Map<string, { url: string; size: number }>();
const RECENT_MAX = 12;
function remember(key: string, blob: Blob): string {
  const hit = recent.get(key);
  if (hit && hit.size === blob.size) return hit.url;
  if (hit) URL.revokeObjectURL(hit.url);
  const url = URL.createObjectURL(blob);
  recent.delete(key);
  recent.set(key, { url, size: blob.size });
  while (recent.size > RECENT_MAX) {
    const [oldest, entry] = recent.entries().next().value!;
    recent.delete(oldest);
    URL.revokeObjectURL(entry.url);
  }
  return url;
}

export function useAssetUrl(media: Attachment): string | null {
  const key = media.id + ':' + media.parts;
  const [value, setValue] = useState<{ key: string; url: string } | null>(() => {
    const hit = recent.get(key);
    return hit ? { key, url: hit.url } : null;
  });
  useEffect(() => {
    let alive = true;
    const stop = repository.watchAsset(media, (blob) => {
      if (!alive) return;
      if (!blob) return setValue((v) => (v?.key === key ? v : null));
      const url = remember(key, blob);
      setValue((v) => (v?.key === key && v.url === url ? v : { key, url }));
    });
    return () => {
      alive = false;
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, media.mime]);
  return value?.key === key ? value.url : (recent.get(key)?.url ?? null);
}

/**
 * Object URL of a photo's wall thumbnail, loaded only once `active` (near the
 * viewport). `missing` is true when the photo isn't on this device yet.
 */
export function useThumbUrl(photo: Photo, active: boolean): { url: string | null; missing: boolean } {
  const { id, parts } = photo;
  const [state, setState] = useState<{ id: string; url: string | null; missing: boolean } | null>(() => {
    const url = peekThumbUrl(id);
    return url ? { id, url, missing: false } : null;
  });
  useEffect(() => {
    if (!active || peekThumbUrl(id)) return;
    let alive = true;
    let stopWatch: (() => void) | null = null;
    const show = (blob: Blob | null): void => {
      if (!alive) return;
      setState({ id, url: blob ? thumbUrl(id, blob) : null, missing: !blob });
    };
    void readThumb(photo).then((blob) => {
      if (!alive) return;
      show(blob);
      if (blob) return;
      // Still syncing: wait for the photo, then build its thumbnail.
      stopWatch = repository.watchAsset(photo, (full) => {
        if (!full || !alive) return;
        stopWatch?.();
        stopWatch = null;
        void readThumb(photo).then(show);
      });
    });
    return () => {
      alive = false;
      stopWatch?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, parts, active]);
  const cached = peekThumbUrl(id);
  if (cached) return { url: cached, missing: false };
  return state?.id === id ? { url: state.url, missing: state.missing } : { url: null, missing: false };
}

// Immutable pieces also fit inside the encrypted sync service's existing record limit.
export async function encodeAsset(blob: Blob, id: string): Promise<AssetPart[]> {
  const size = 96 * 1024;
  const parts: AssetPart[] = [];
  for (let offset = 0; offset < blob.size; offset += size) {
    const bytes = new Uint8Array(await blob.slice(offset, offset + size).arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    const index = parts.length;
    parts.push({ id: id + '_' + index, assetId: id, index, data: btoa(binary) });
  }
  return parts;
}

export async function loadImage(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

/**
 * A photo as the app keeps it: at most PHOTO_MAX_EDGE px, re-encoded (WebP, or
 * JPEG where the browser can't write WebP, like Safari) instead of the
 * multi-megabyte camera original. Its wall thumbnail is cached right away.
 */
export async function preparePhoto(file: Blob): Promise<{ media: Photo; parts: AssetPart[] }> {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const canvas = drawScaled(image, image.naturalWidth, image.naturalHeight, PHOTO_MAX_EDGE);
    const blob = await canvasToPhoto(canvas, 0.82);
    const thumb = drawScaled(canvas, canvas.width, canvas.height, THUMB_MAX_EDGE);
    const small = await canvasToPhoto(thumb, 0.78).catch(() => null);
    const id = newId();
    if (small) await saveThumb(id, small);
    const parts = await encodeAsset(blob, id);
    const media: Photo = {
      id,
      kind: 'photo',
      mime: blob.type,
      parts: parts.length,
      width: canvas.width,
      height: canvas.height,
      strokes: [],
      caption: '',
    };
    // iOS keeps a canvas' memory until it is shrunk.
    canvas.width = canvas.height = thumb.width = thumb.height = 0;
    return { media, parts };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function decodeAudio(blob: Blob): Promise<AudioBuffer> {
  const context = new AudioContext();
  try {
    return await context.decodeAudioData(await blob.arrayBuffer());
  } finally {
    await context.close();
  }
}

export async function mono16k(blob: Blob): Promise<Float32Array<ArrayBuffer>> {
  const audio = await decodeAudio(blob);
  const ctx = new OfflineAudioContext(1, Math.max(1, Math.ceil(audio.duration * 16000)), 16000);
  const source = ctx.createBufferSource();
  source.buffer = audio;
  source.connect(ctx.destination);
  source.start();
  return new Float32Array((await ctx.startRendering()).getChannelData(0));
}

export async function prepareAudio(blob: Blob): Promise<{ media: Recording; parts: AssetPart[] }> {
  const audio = await decodeAudio(blob);
  const samples = audio.getChannelData(0);
  const peaks = Array.from({ length: 64 }, (_, i) => {
    const start = Math.floor((i * samples.length) / 64),
      end = Math.floor(((i + 1) * samples.length) / 64);
    let peak = 0;
    for (let j = start; j < end; j++) peak = Math.max(peak, Math.abs(samples[j]!));
    return Math.round(peak * 1000) / 1000;
  });
  const id = newId();
  const parts = await encodeAsset(blob, id);
  return {
    media: {
      id,
      kind: 'audio',
      mime: blob.type || 'audio/mpeg',
      parts: parts.length,
      duration: audio.duration,
      peaks,
      segments: [],
    },
    parts,
  };
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
