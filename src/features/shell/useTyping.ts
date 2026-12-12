import { useEffect, useState } from 'react';

/** Fields that bring up the on-screen keyboard (not checkboxes, buttons or pickers). */
function isTextField(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly;
  if (el instanceof HTMLInputElement) {
    return !el.readOnly && ['text', 'search', 'email', 'url', 'tel', 'password', 'number', ''].includes(el.type);
  }
  return (el as HTMLElement).isContentEditable;
}

/**
 * Whether the person is typing in a field somewhere in the page. On phones the
 * floating bottom bar would ride up on the keyboard and sit on top of what is
 * being written, so it steps aside meanwhile. Moving from one field to the
 * next does not make it flicker back in between.
 */
export function useTyping(): boolean {
  const [typing, setTyping] = useState(() => isTextField(document.activeElement));
  useEffect(() => {
    let timer: number | undefined;
    const update = (): void => {
      window.clearTimeout(timer);
      // Focus moves out of one field before it lands in the next: wait a moment.
      timer = window.setTimeout(() => setTyping(isTextField(document.activeElement)), 120);
    };
    const onIn = (e: FocusEvent): void => {
      if (isTextField(e.target as Element)) {
        window.clearTimeout(timer);
        setTyping(true);
      }
    };
    document.addEventListener('focusin', onIn);
    document.addEventListener('focusout', update);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('focusin', onIn);
      document.removeEventListener('focusout', update);
    };
  }, []);
  return typing;
}
