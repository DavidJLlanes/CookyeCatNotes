/**
 * Why a card is leaving the board, so its exit animation can tell the story:
 * crumple and fall into the trash, or fly up into the archive.
 */
export type ExitKind = 'trash' | 'archive' | 'merge';

export const exitHints = new Map<string, ExitKind>();

export function hintExit(id: string, kind: ExitKind): void {
  exitHints.set(id, kind);
  setTimeout(() => exitHints.delete(id), 1500);
}
