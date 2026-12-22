import type { Note } from '@/core/note';
import { displayTitle } from '@/core/content';

export const alphabet = Array.from('ABCDEFGHIJKLMNÑOPQRSTUVWXYZ#');
export const drawers = ['A–F','G–L','M–Q','R–Z','#'];
const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true });

export function initial(title: string) {
  const first = title.trim().toLocaleUpperCase('es').normalize('NFC')[0] ?? '#';
  const letter = first === 'Ñ' ? first : first.normalize('NFD')[0]!;
  return alphabet.includes(letter) ? letter : '#';
}

export function records(notes: Note[], unlocked: boolean) {
  return notes.map(note => {
    const hidden = !!note.locked && !unlocked;
    const title = hidden ? 'Nota privada' : displayTitle(note, unlocked);
    const letter = hidden ? '#' : initial(title);
    const drawer = letter === '#' ? '#' : letter <= 'F' ? drawers[0] : letter <= 'L' ? drawers[1] :
      letter <= 'Q' || letter === 'Ñ' ? drawers[2] : drawers[3];
    return { note, title, hidden, letter, drawer };
  }).sort((a,b) => collator.compare(a.title, b.title));
}
