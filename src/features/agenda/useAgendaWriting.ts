import { useLayoutEffect, type RefObject } from 'react';
import { flushNotes } from '@/features/notes/notesStore';

type Mode = 'activity' | 'journal';

interface Session {
  mode: Mode;
  page: HTMLElement;
  target: HTMLElement;
  scroll: number;
  y: number;
}

// Keep native scrolling on the sheet. Scrolling the document would make iOS
// chase the caret and shift the entire keyboard accessory bar.
function revealSelection(host: HTMLElement, session: Session) {
  const { page, mode, target } = session;
  if (mode === 'activity') {
    const bounds = page.getBoundingClientRect();
    const row = (target.closest('form') ?? target).getBoundingClientRect();
    const form = row.height > bounds.height - 16 ? target.getBoundingClientRect() : row;
    if (form.bottom > bounds.bottom - 8) page.scrollTop += form.bottom - bounds.bottom + 8;
    else if (form.top < bounds.top + 8) page.scrollTop += form.top - bounds.top - 8;
    return;
  }
  const scroller = target.closest<HTMLElement>('[data-writing-scroll]');
  if (!scroller) return;
  // Compact only once per session so a line at the threshold cannot oscillate.
  if (!host.hasAttribute('data-long') && scroller.scrollHeight > scroller.clientHeight + 4) {
    host.dataset.long = '';
  }
  const selection = window.getSelection();
  if (!selection?.focusNode || !target.contains(selection.focusNode) || !selection.isCollapsed) return;
  const range = document.createRange();
  range.setStart(selection.focusNode, selection.focusOffset);
  range.collapse(true);
  const caret = range.getBoundingClientRect();
  const node = selection.focusNode;
  const line = caret.height ? caret : (node instanceof Element ? node : node.parentElement)?.getBoundingClientRect();
  if (!line) return;
  const box = scroller.getBoundingClientRect();
  const gap = Math.min(22, box.height / 5);
  if (line.bottom > box.bottom - gap) scroller.scrollTop += line.bottom - box.bottom + gap;
  else if (line.top < box.top + gap) scroller.scrollTop += line.top - box.top - gap;
}

// Move the existing sheet, never the focused node. Remounting it dismisses
// the iOS keyboard and breaks composition and the current selection.
export function useAgendaWriting(stage: RefObject<HTMLDivElement | null>, active: boolean, reduced: boolean) {
  useLayoutEffect(() => {
    const host = stage.current;
    if (!active || !host) return;
    const root = document.documentElement;
    const viewport = window.visualViewport;
    let session: Session | null = null;
    let frame = 0;
    let closeTimer = 0;
    let animation: Animation | undefined;
    // Some browsers remove the editing input on Enter without firing focusout.
    const removed = new MutationObserver(() => {
      if (session && !host.contains(session.target)) finish();
    });

    function animate(from: DOMRect, to: DOMRect) {
      animation?.cancel();
      if (reduced || !host?.animate || !to.width) return;
      const shift = Math.max(-180, Math.min(180, from.top - to.top));
      const scale = Math.max(0.9, Math.min(1.08, from.width / to.width));
      animation = host.animate([
        { transform: `translateY(${shift}px) scale(${scale})`, opacity: 0.84 },
        { transform: 'none', opacity: 1 },
      ], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }

    // Write only viewport geometry, never React state, while Safari pans.
    const size = () => {
      const height = viewport?.height ?? window.innerHeight;
      const top = viewport?.offsetTop ?? 0;
      host.style.setProperty('--writing-height', height + 'px');
      host.style.setProperty('--writing-top', top + 'px');
      host.toggleAttribute('data-short', height < 320);
    };

    const reveal = () => {
      frame = 0;
      if (!session) return;
      revealSelection(host, session);
    };
    const schedule = () => {
      if (session && !frame) frame = requestAnimationFrame(reveal);
    };
    const resize = () => {
      if (!session) return;
      size();
      schedule();
    };
    const finish = (leaving = false) => {
      window.clearTimeout(closeTimer);
      cancelAnimationFrame(frame);
      frame = 0;
      if (!session) return;
      const { page, scroll, y, mode } = session;
      session = null;
      removed.disconnect();
      const from = host.getBoundingClientRect();
      delete page.dataset.writingPage;
      delete root.dataset.agendaWriting;
      delete host.dataset.writing;
      delete host.dataset.short;
      delete host.dataset.long;
      host.style.removeProperty('--writing-height');
      host.style.removeProperty('--writing-top');
      if (mode === 'journal') void flushNotes();
      if (!leaving) {
        page.scrollTop = scroll;
        window.scrollTo({ top: y, behavior: 'instant' });
        animate(from, host.getBoundingClientRect());
      }
    };
    const focus = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      const page = target.closest<HTMLElement>('[data-agenda-day]');
      if (!page) return;
      const mode = target.isContentEditable ? 'journal' : 'activity';
      if (mode === 'activity' && !target.matches('input:not([type]), input[type="text"]')) return;
      // Desktop activities keep their normal spread when there is no soft keyboard.
      if (mode === 'activity' && !window.matchMedia('(pointer: coarse), (max-width: 720px), (max-height: 700px)').matches) {
        target.scrollIntoView({ block: 'nearest' });
        return;
      }
      window.clearTimeout(closeTimer);
      if (session && session.page !== page) finish();
      const from = host.getBoundingClientRect();
      const changed = session?.mode !== mode;
      session = { mode, page, target, scroll: session?.scroll ?? page.scrollTop, y: session?.y ?? window.scrollY };
      removed.disconnect();
      // Observe structural changes, not every text mutation in the editor.
      if (mode === 'activity') removed.observe(page, { childList: true, subtree: true });
      else if (page.parentElement) removed.observe(page.parentElement, { childList: true });
      size();
      page.dataset.writingPage = '';
      root.dataset.agendaWriting = mode;
      host.dataset.writing = mode;
      if (changed) animate(from, host.getBoundingClientRect());
      schedule();
    };
    const blur = (event: FocusEvent) => {
      if (event.target !== session?.target) return;
      // Give a tapped submit button or time picker its click before restoring the book.
      closeTimer = window.setTimeout(() => finish(), 180);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.isComposing && session?.mode === 'journal') {
        event.preventDefault();
        session.target.blur();
        finish();
      }
    };
    host.addEventListener('keydown', escape);
    host.addEventListener('focusin', focus);
    host.addEventListener('focusout', blur);
    host.addEventListener('input', schedule);
    document.addEventListener('selectionchange', schedule);
    viewport?.addEventListener('resize', resize);
    viewport?.addEventListener('scroll', resize);
    window.addEventListener('resize', resize);
    return () => {
      animation?.cancel();
      finish(true);
      host.removeEventListener('keydown', escape);
      host.removeEventListener('focusin', focus);
      host.removeEventListener('focusout', blur);
      host.removeEventListener('input', schedule);
      document.removeEventListener('selectionchange', schedule);
      viewport?.removeEventListener('resize', resize);
      viewport?.removeEventListener('scroll', resize);
      window.removeEventListener('resize', resize);
    };
  }, [active, reduced, stage]);
}
