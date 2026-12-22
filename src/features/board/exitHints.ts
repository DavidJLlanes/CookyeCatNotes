/**
 * Why a card is leaving the board, so its exit animation can tell the story:
 * crumple and fall into the trash, or fly up into the archive.
 */
export type ExitKind = 'trash' | 'archive' | 'merge';

export const exitHints = new Map<string, ExitKind>();

const expiry = new Map<string, number>();
export function hintExit(id: string, kind: ExitKind): void {
  exitHints.set(id, kind);
  window.clearTimeout(expiry.get(id));
  expiry.set(id, window.setTimeout(() => {
    exitHints.delete(id);
    expiry.delete(id);
  }, 1500));
}

/**
 * Cards that were swiped away: they already sit this far (px) off to the side,
 * so their exit only has to let them go instead of replaying a story.
 */
export const swipedOut = new Map<string, number>();

export function hintSwipe(id: string, offset: number): void {
  swipedOut.set(id, offset);
  setTimeout(() => swipedOut.delete(id), 1500);
}
