import type { RichNode } from './note';

/** How a paragraph or heading sits on the page. Left is the default and is never stored. */
export type Align = 'left' | 'center' | 'right';

/** The alignment a stored block asks for; anything unknown reads as left. */
export function alignOf(node: RichNode | undefined): Align {
  const value = node?.attrs?.textAlign;
  return value === 'center' || value === 'right' ? value : 'left';
}
