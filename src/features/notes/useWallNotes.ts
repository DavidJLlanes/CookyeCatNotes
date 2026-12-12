import { useRef } from 'react';
import type { Note } from '@/core/note';
import { useUi } from '@/features/shell/uiStore';
import { useNotes } from './notesStore';

/**
 * The notes the wall is drawn from.
 *
 * While a note is open the wall sits behind it, covered and untouchable, and
 * the open note's own card is hidden. Re-laying it out on every keystroke
 * (thousands of cards' worth of work, many times a second) is what made typing
 * stutter in a big library. So for as long as the editor is open the wall keeps
 * the notes it had, without even re-rendering, and catches up in one pass the
 * moment the editor starts to close.
 */
export function useWallNotes(): Record<string, Note> {
  const held = useRef<Record<string, Note> | null>(null);
  // Re-render when the editor opens or starts leaving, so the choice below is re-made.
  useUi((s) => Boolean(s.editor && !s.editor.leaving));
  return useNotes((s) => {
    const editor = useUi.getState().editor;
    if (editor && !editor.leaving) return (held.current ??= s.notes);
    held.current = null;
    return s.notes;
  });
}
