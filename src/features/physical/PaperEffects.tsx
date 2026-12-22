import { useLayoutEffect, useRef } from 'react';
import { useReducedEffects } from '@/ui/useReducedEffects';
import type { NoteColor } from '@/core/note';
import css from './PaperEffects.module.css';

/** Cover the old tone only while the new wash spreads. The editor stays mounted. */
export function Pigment({ color }: { color: NoteColor }) {
  const prior = useRef(color);
  const surface = useRef<HTMLSpanElement>(null);
  const reduced = useReducedEffects();
  useLayoutEffect(() => {
    const from = prior.current;
    prior.current = color;
    const el = surface.current;
    if (!el || from === color || reduced || !el.animate) return;
    el.style.backgroundColor = 'var(--note-' + from + ')';
    const drop = el.firstElementChild!;
    const ink = drop.animate([
      { transform: 'scale(.001)', opacity:.74 },
      { transform: 'scale(.52)', opacity:1, offset:.44 },
      { transform: 'scale(1)' },
    ], { duration:520, easing:'cubic-bezier(.23,.62,.35,1)' });
    const veil = el.animate([{opacity:.92},{opacity:.85,offset:.62},{opacity:0}], {duration:580});
    return () => { ink.cancel(); veil.cancel(); };
  }, [color,reduced]);
  return <span aria-hidden="true" ref={surface} className={css.wash} data-pigment="">
    <i style={{ backgroundColor: 'var(--note-' + color + ')' }} />
  </span>;
}

/** Decorative, blank paper only. Mounted inside the authenticated editor. */
export function Envelope() {
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = el.current;
    if (!node) return;
    const timer = window.setTimeout(() => { node.hidden = true; }, 960);
    return () => clearTimeout(timer);
  }, []);
  return <div ref={el} className={css.envelope} aria-hidden="true" data-envelope="">
    <div><i/><b/><span/></div>
  </div>;
}
