export interface Stroke {
  color: string;
  width: number;
  points: [number, number][];
}

interface Asset {
  id: string;
  mime: string;
  parts: number;
}

export interface Photo extends Asset {
  kind: 'photo';
  width: number;
  height: number;
  caption: string;
  strokes: Stroke[];
}

export interface Segment {
  start: number;
  text: string;
}

export interface Recording extends Asset {
  kind: 'audio';
  duration: number;
  peaks: number[];
  segments: Segment[];
}

export type Attachment = Photo | Recording;

export interface AssetPart {
  id: string;
  assetId: string;
  index: number;
  data: string;
}

export interface NoteStack {
  id: string;
  name: string;
  coverId: string;
}

/** Longest side kept for a photo: enough for a phone screen, a fraction of a camera original. */
export const PHOTO_MAX_EDGE = 1200;
/** WebP quality for stored photos (David's choice: 1200 px, WebP 70 %). */
export const PHOTO_QUALITY = 0.7;
/** Longest side of the small copy shown on the wall. */
export const THUMB_MAX_EDGE = 640;

/** Scales `width`×`height` down (never up) so its longest side fits `max`. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const w = Math.max(1, width || 1),
    h = Math.max(1, height || 1);
  const scale = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

/**
 * Width / height of a photo's frame on a card: tall shots are cropped to a
 * square and panoramas to 2:1, so one photo never turns a card into a poster
 * (the whole photo is one tap away, in the note).
 */
export function cardAspect(width: number, height: number): number {
  const ratio = (width || 1) / (height || 1);
  return Math.min(2, Math.max(1, ratio));
}
