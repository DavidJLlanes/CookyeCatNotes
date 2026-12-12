import { useLayoutEffect } from 'react';

/**
 * The open note's card has become the editor: its slot waits empty until the
 * editor lands back on it. Done with one style rule keyed on the note id, so
 * opening a note never re-renders the wall (a prop on every card did, in the
 * very frame the open animation starts) and a card that scrolls back into the
 * window while the editor is open is still hidden. `hidden` turns false
 * shortly before the close lands, so the card dissolves in under the panel.
 */
export function useHideOpenCard(noteId: string, hidden = true): void {
  useLayoutEffect(() => {
    if (!hidden) return;
    const style = document.createElement('style');
    style.dataset.openCard = '';
    style.textContent = `[data-note-id="${CSS.escape(noteId)}"] > article { visibility: hidden; }`;
    document.head.appendChild(style);
    return () => style.remove();
  }, [noteId, hidden]);
}
