import type { Note, RichNode } from '@/core/note';
import type { Photo } from '@/core/media';
import { alignOf, type Align } from '@/core/align';
import { repository } from '@/data';
import type { InkName, PenStroke } from '@/core/writing';
import { nibPath, PEN_HEIGHT, PEN_WIDTH } from '@/features/writing/nib';
import { loadImage } from '@/features/media/assets';

const WIDTH = 1200,
  HEIGHT = 1697,
  MARGIN = 70,
  GAP = 50;
const COLUMN = (WIDTH - MARGIN * 2 - GAP) / 2;
const BOTTOM = HEIGHT - MARGIN;
/** The light-paper inks of stationery.css: an export is always on light paper. */
const INKS: Record<InkName, string> = {
  royal: '#193e93', sepia: '#704020', charcoal: '#242323', bottle: '#125039', burgundy: '#811936',
};
interface TextBlock {
  text: string;
  heading: boolean;
  indent: number;
  align: Align;
}

function blocks(node: RichNode, indent = 0): TextBlock[] {
  const inline = (n: RichNode): string =>
    n.type === 'hardBreak' ? '\n' : (n.text ?? n.content?.map(inline).join('') ?? '');
  if (node.type === 'taskItem')
    return [{ text: (node.attrs?.checked ? '☑ ' : '☐ ') + inline(node), heading: false, indent, align: alignOf(node.content?.[0]) }];
  if (node.type === 'listItem') return [{ text: '• ' + inline(node), heading: false, indent, align: alignOf(node.content?.[0]) }];
  if (['paragraph', 'heading', 'blockquote', 'codeBlock'].includes(node.type))
    return [{ text: inline(node), heading: node.type === 'heading', indent, align: alignOf(node.type === 'blockquote' ? node.content?.[0] : node) }];
  return (
    node.content?.flatMap((n) =>
      blocks(n, indent + (node.type === 'bulletList' || node.type === 'orderedList' ? 12 : 0)),
    ) ?? []
  );
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      if (line && ctx.measureText(line + ' ' + word).width > width) {
        lines.push(line);
        line = '';
      }
      let chunk = word;
      // URLs and long words must fit too.
      while (ctx.measureText(chunk).width > width) {
        let fit = '';
        for (const char of chunk) {
          if (ctx.measureText(fit + char).width > width) break;
          fit += char;
        }
        if (!fit) break;
        if (line) {
          lines.push(line);
          line = '';
        }
        lines.push(fit);
        chunk = chunk.slice(fit.length);
      }
      line += (line ? ' ' : '') + chunk;
    }
    lines.push(line);
  }
  return lines;
}

export async function renderComposition(notes: Note[], title: string): Promise<HTMLCanvasElement[]> {
  await document.fonts.ready;
  // The same typeface the notes are being read in.
  const family = getComputedStyle(document.documentElement).fontFamily;
  const pages: HTMLCanvasElement[] = [];
  let bottoms = [0, 0];
  let canvas: HTMLCanvasElement,
    ctx!: CanvasRenderingContext2D,
    column = 0,
    y = 0,
    top = 170;
  const x = () => MARGIN + column * (COLUMN + GAP);
  function newPage() {
    canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fafaf7';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = '#172032';
    ctx.font = '600 30px ' + family;
    const head = wrap(ctx, title || 'Mis notas', WIDTH - 2 * MARGIN);
    head.forEach((line, i) => ctx.fillText(line, MARGIN, 70 + i * 36));
    top = 110 + head.length * 36;
    ctx.strokeStyle = '#d5d9df';
    ctx.beginPath();
    ctx.moveTo(MARGIN, top - 24);
    ctx.lineTo(WIDTH - MARGIN, top - 24);
    ctx.stroke();
    ctx.fillStyle = '#697180';
    ctx.font = '18px ' + family;
    ctx.fillText(String(pages.length + 1), WIDTH - MARGIN - 20, HEIGHT - 30);
    column = 0;
    y = top;
    bottoms = [top, top];
    pages.push(canvas);
  }
  function space(height: number) {
    if (y + height <= BOTTOM) return;
    bottoms[column] = y;
    const other = 1 - column;
    if (bottoms[other]! + height <= BOTTOM) {
      column = other;
      y = bottoms[other]!;
    } else newPage();
  }
  function text(value: string, size = 25, weight = 400, color = '#283244', indent = 0, align: Align = 'left') {
    ctx.font = weight + ' ' + size + 'px ' + family;
    const lines = wrap(ctx, value, COLUMN - indent),
      lineHeight = size * 1.48;
    for (const line of lines) {
      space(lineHeight);
      ctx.font = weight + ' ' + size + 'px ' + family;
      ctx.fillStyle = color;
      const free = COLUMN - indent - ctx.measureText(line).width;
      ctx.fillText(line, x() + indent + (align === 'center' ? free / 2 : align === 'right' ? free : 0), y + size);
      y += lineHeight;
    }
    y += 10;
  }
  async function photo(photo: Photo, hero: boolean) {
    const blob = await repository.readAsset(photo);
    if (!blob) throw new Error('Una foto todavía está sincronizándose. Vuelve a exportar cuando esté disponible.');
    const url = URL.createObjectURL(blob);
    try {
      const image = await loadImage(url);
      const width = hero ? WIDTH - MARGIN * 2 : COLUMN;
      const scale = Math.min(width / photo.width, (hero ? 570 : 600) / photo.height);
      const w = photo.width * scale,
        h = photo.height * scale;
      if (!hero) space(h + 24);
      const left = hero ? MARGIN + (width - w) / 2 : x() + (width - w) / 2;
      ctx.drawImage(image, left, y, w, h);
      for (const stroke of photo.strokes) {
        ctx.beginPath();
        ctx.strokeStyle = stroke.color;
        ctx.lineWidth = stroke.width * Math.min(w, h);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        stroke.points.forEach(([px, py], i) => {
          if (!i) ctx.moveTo(left + px * w, y + py * h);
          else ctx.lineTo(left + px * w, y + py * h);
        });
        ctx.stroke();
      }
      y += h + 18;
      if (hero) top = y;
      if (photo.caption) text(photo.caption, 20, 400, '#667083');
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  function handwriting(strokes: PenStroke[]) {
    const scale = COLUMN / PEN_WIDTH;
    const height = PEN_HEIGHT * scale;
    space(height);
    ctx.save();
    ctx.translate(x(), y);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.rect(0, 0, PEN_WIDTH, PEN_HEIGHT);
    ctx.clip();
    for (const stroke of strokes) {
      ctx.fillStyle = INKS[stroke.ink] ?? INKS.charcoal;
      ctx.fill(new Path2D(nibPath(stroke.points)));
    }
    ctx.restore();
    y += height + 10;
  }
  newPage();
  const firstPhoto = notes[0]?.media?.find((m): m is Photo => m.kind === 'photo');
  if (firstPhoto) {
    await photo(firstPhoto, true);
    top = y + 20;
    y = top;
    bottoms = [top, top];
  }
  for (const [index, note] of notes.entries()) {
    space(110);
    if (note.title.trim()) text(note.title.trim(), 34, 600, '#172032');
    const body = blocks(note.doc);
    for (const b of body) text(b.text, b.heading ? 29 : 25, b.heading ? 600 : 400, '#283244', b.indent, b.align);
    for (const media of note.media ?? []) {
      if (media.kind === 'photo') {
        if (index !== 0 || media.id !== firstPhoto?.id) await photo(media, false);
      } else {
        for (const segment of media.segments) text(segment.text);
        if (!media.segments.length) text('Nota de voz · ' + Math.round(media.duration) + ' s', 20, 400, '#667083');
      }
    }
    if (note.handwriting?.length) handwriting(note.handwriting);
    y += 22;
    space(12);
    ctx.fillStyle = '#d5d9df';
    ctx.fillRect(x(), y, 42, 2);
    y += 30;
    bottoms[column] = y;
    column = bottoms[0]! <= bottoms[1]! ? 0 : 1;
    y = bottoms[column]!;
  }
  return pages;
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
