import type { Note } from '@/core/note';
import type { Writing } from '@/core/writing';
import './stationery.css';

const dateFormat = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });

export function Inscription({ note }: { note?: Note }) {
  if (!note?.dateInscription) return null;
  const date = new Date(note.createdAt);
  return <time data-inscription="" data-writing-ink={note.writingInk} dateTime={date.toISOString()}>
    {dateFormat.format(date)}
  </time>;
}

export function manuscript(note?: Writing) {
  return {
    'data-manuscript': '',
    'data-writing-ink': note?.writingInk ?? undefined,
    'data-face': note?.typeface ?? undefined,
    'data-ruling': note?.ruling ?? undefined,
    'data-watermark': note?.watermark ?? undefined,
    'data-cap': note?.dropCap || undefined,
  };
}

export function styledBody(note: Writing) {
  return !!(note.dropCap || note.typeface || note.writingInk || note.ruling || note.watermark);
}
