import { useEffect, useState } from 'react';
import { newId } from '@/core/id';
import type { AssetPart, Attachment, Photo, Recording } from '@/core/media';
import { repository } from '@/data';

export function useAssetUrl(media: Attachment): string | null {
  const [value, setValue] = useState<{ id: string; url: string } | null>(null);
  const { id, mime, parts } = media;
  useEffect(() => {
    let url = '';
    const stop = repository.watchAsset(media, (blob) => {
      if (url) URL.revokeObjectURL(url);
      url = blob ? URL.createObjectURL(blob) : '';
      setValue(url ? { id, url } : null);
    });
    return () => {
      stop();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, mime, parts]);
  return value?.id === id ? value.url : null;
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

export async function preparePhoto(file: File): Promise<{ media: Photo; parts: AssetPart[] }> {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const scale = Math.min(1, 2400 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Imagen ilegible'))), 'image/webp', 0.9),
    );
    const id = newId();
    const parts = await encodeAsset(blob, id);
    return {
      media: {
        id,
        kind: 'photo',
        mime: blob.type,
        parts: parts.length,
        width: canvas.width,
        height: canvas.height,
        strokes: [],
        caption: '',
      },
      parts,
    };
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
