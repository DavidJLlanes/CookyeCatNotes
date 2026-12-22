import type { CSSProperties } from 'react';
import type { DayKey } from '@/core/agenda';
import { leathers, metals, pageDepth, type Binding } from './binding';
import styles from './BindingDetails.module.css';

export interface PlannerBinding {
  preferences: Binding;
  day: DayKey;
  initials: string;
  bookmarkLabel: string;
  jump(): void;
}

export function bindingStyle({ preferences, day }: PlannerBinding): CSSProperties {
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
  return (
    <button className={styles.ribbon} type="button" aria-label={planner.bookmarkLabel}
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
