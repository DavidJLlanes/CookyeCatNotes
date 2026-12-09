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
