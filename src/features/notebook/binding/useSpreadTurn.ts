import { useLayoutEffect, useRef } from 'react';

/** The two sides of the hinged board must share the same pivot. Keep the
 * real editor mounted on the table and use an inert impression of the left
 * page for the inside face, only while the board is turning. */
export function useSpreadTurn(turning: boolean) {
  const pages = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const sheet = pages.current;
    const book = sheet?.parentElement;
    const front = book?.querySelector<HTMLElement>('[data-book-front]');
    if (!turning || !sheet || !book || !front) return;

    const ratio = 2 * front.offsetWidth / sheet.offsetWidth;
    book.style.setProperty('--fold-ratio', String(ratio));
    const reverse = sheet.cloneNode(true) as HTMLDivElement;
    reverse.removeAttribute('data-book-spread');
    reverse.setAttribute('data-book-reverse', '');
    reverse.setAttribute('aria-hidden', 'true');
    reverse.inert = true;
    // SVG paint references resolve to the original definitions.
    reverse.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
    book.insertBefore(reverse, front);
    return () => {
      reverse.remove();
      book.style.removeProperty('--fold-ratio');
    };
  }, [turning]);
  return pages;
}
