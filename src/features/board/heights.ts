/**
 * Height guesses for cards that have not been measured yet.
 *
 * A flat guess makes every first measurement a layout jump. A guess that is
 * close to the truth (within a line or two) makes it nearly invisible. The
 * real measurement always wins as soon as the card is mounted.
 */
import type { LayoutMode } from './layout';

export interface CardShape {
  /** Characters of the title shown on the card. */
  titleChars: number;
  /** Characters of the body preview. */
  bodyChars: number;
  /** Blocks (paragraphs, list items) in the body preview. */
  blocks: number;
  /** Width / height of the first photo, if any. */
  photoAspect?: number;
  audios: number;
  /** A pen drawing under the text. */
  handwriting?: boolean;
  /** A reminder, label or time line under the content. */
  meta: boolean;
  /** Private note while locked: a fixed placeholder. */
  hidden: boolean;
  list: boolean;
}

const PAD_X = 36;
const PAD_Y = 31;
const TITLE_LINE = 22.6;
const BODY_LINE = 22.5;
const GAP = 6;
const META = 30;
const AUDIO = 66;
const BODY_MAX_EM: Record<LayoutMode, { text: number; list: number }> = {
  masonry: { text: 16.5, list: 26 },
  grid: { text: 9, list: 12 },
  list: { text: 20, list: 20 },
};

export function estimateCardHeight(shape: CardShape, columnWidth: number, mode: LayoutMode): number {
  const inner = Math.max(80, columnWidth - PAD_X);
  if (shape.hidden) return 96;
  let h = PAD_Y;
  let parts = 0;
  if (shape.photoAspect) {
    h += mode === 'grid' ? columnWidth / 1.6 : columnWidth / Math.min(2, Math.max(1, shape.photoAspect));
    parts++;
  }
  h += shape.audios * AUDIO;
  parts += shape.audios;
  if (shape.titleChars) {
    h += Math.max(1, Math.ceil(shape.titleChars / (inner / 9.6))) * TITLE_LINE;
    parts++;
  }
  if (shape.bodyChars || shape.blocks) {
    const lines = Math.max(
      shape.blocks,
      Math.ceil(shape.bodyChars / (inner / 7.4)) + Math.max(0, shape.blocks - 1) * 0.4,
    );
    const cap = BODY_MAX_EM[mode][shape.list ? 'list' : 'text'] * 15;
    h += Math.min(cap, Math.max(1, lines) * BODY_LINE);
    parts++;
  }
  if (shape.handwriting) {
    h += (inner * 300) / 640;
    parts++;
  }
  if (shape.meta) {
    h += META;
    parts++;
  }
  h += Math.max(0, parts - 1) * GAP;
  return Math.round(Math.max(72, h));
}
