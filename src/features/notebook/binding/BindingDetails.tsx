import { useLayoutEffect, useRef } from 'react';
import { useReducedEffects } from '@/ui/useReducedEffects';
import { useSettings } from '@/features/settings/settingsStore';
import { todayKey } from '@/core/agenda';
import type { CSSProperties } from 'react';
import type { DayKey } from '@/core/agenda';
import { leathers, metals, pageDepth, type Binding } from './binding';
import styles from './BindingDetails.module.css';

export interface PlannerBinding {
  day: DayKey;
  bookmarkLabel: string;
  ribbonLeft: boolean;
  jump(): void;
}

export function bindingStyle(preferences: Binding, day: DayKey): CSSProperties {
  const depth = pageDepth(day);
  return {
    '--leather': leathers[preferences.leather][1],
    '--leather-wash': 'color-mix(in srgb, var(--leather) 76%, transparent)',
    '--hardware': metals[preferences.metal][2],
    '--left-depth': depth.left + 'px',
    '--right-depth': depth.right + 'px',
  } as CSSProperties;
}

export function Ribbon({ planner }: { planner: PlannerBinding }) {
  const ref = useRef<HTMLButtonElement>(null);
  const reduced = useReducedEffects();
  const bookmark = useSettings(s => s.binding.bookmark);
  const marked = bookmark ?? todayKey();
  const prev = useRef({marked, day:planner.day, left:planner.ribbonLeft});
  useLayoutEffect(() => {
    const old = prev.current;
    prev.current = {marked, day:planner.day, left:planner.ribbonLeft};
    const button = ref.current;
    if (!button || reduced || (old.left === planner.ribbonLeft && old.marked === marked && (old.day === planner.day || planner.day !== marked))) return;
    const width = button.parentElement!.clientWidth;
    const dx = old.left === planner.ribbonLeft ? 0 : width * (old.left ? -.60 : .60);
    const drift = dx ? dx*.43 : width*(planner.ribbonLeft ? .21 : -.21);
    const move = button.animate([
      {transform:'translateX('+dx+'px) rotate(-4deg)'},
      {transform:'translate('+dx+'px,-28px) rotate(9deg)',offset:.17},
      {transform:'translate('+drift+'px,-46px) rotate(-17deg)',offset:.4},
      {transform:'translateY(3px) rotate(10deg)',offset:.74},
      {transform:'rotate(-8deg)',offset:.88},
      {transform:'rotate(-4deg)'},
    ],{duration:960,easing:'ease-in-out'});
    return () => move.cancel();
  },[marked,planner.day,planner.ribbonLeft,reduced]);
  return (
    <button ref={ref} data-ribbon="" style={{right:planner.ribbonLeft ? '77%' : '17%'}} className={styles.ribbon} type="button" aria-label={planner.bookmarkLabel}
      title={planner.bookmarkLabel} onClick={planner.jump}>
      <span aria-hidden="true" />
    </button>
  );
}

export function GiltEdges({ spread }: { spread: boolean }) {
  return <>
    {spread && <span className={styles.edge} data-block="left" aria-hidden="true" />}
    <span className={styles.edge} data-block="right" aria-hidden="true" />
  </>;
}
