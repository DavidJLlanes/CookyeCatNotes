import { useTilt } from '@/features/physical/tilt';
import { todayKey } from '@/core/agenda';
import { useSettings } from '@/features/settings/settingsStore';
import { monogram } from './binding/binding';
import { inNotebook, useUi } from '@/features/shell/uiStore';
import { type ReactNode } from 'react';
import { bindingStyle, GiltEdges, Ribbon, type PlannerBinding } from './binding/BindingDetails';
import { useSpreadTurn } from './binding/useSpreadTurn';
import { useCover } from './binding/useCover';
import { Leatherwork } from './Leatherwork';
import { Rings } from './Rings';
import styles from './Notebook.module.css';

interface NotebookProps {
  /** Open flat on two pages with the ring rail between them; otherwise one page with the rail at its left. */
  spread: boolean;
  planner?: PlannerBinding;
  children: ReactNode;
  /** Index tabs standing up from the top edge of the (right) page. */
  topTabs?: ReactNode;
  /** Divider tabs down the right edge (wide screens), as on a ring binder's sections. */
  sideTabs?: ReactNode;
}

/** The same stationery shell is used for shopping and the dated planner. */
export function Notebook({ spread, children, topTabs, sideTabs, planner }: NotebookProps) {
  useTilt();
  const still = useUi((s) => inNotebook(s.previous) && inNotebook(s.section.kind));
  const binding = useSettings(s => s.binding);
  const owner = useSettings(s => s.name);
  const cover = useCover(!!planner && binding.startClosed, still);
  const pages = useSpreadTurn(spread && cover.moving);
  const front = cover.state !== 'open' && (
    <span className={styles.flap} data-book-front="" aria-hidden="true"
      onAnimationEnd={event => { if (event.target === event.currentTarget) cover.settle(); }}>
      <Leatherwork front initials={monogram(owner, binding.initials)} />
    </span>
  );
  return (
    <div
      className={styles.book}
      style={bindingStyle(binding, planner?.day ?? todayKey())}
      data-binding={cover.state}
      data-still={still || undefined}
      data-spread={spread || undefined}
      data-top-tabs={topTabs ? '' : undefined}
      data-side-tabs={sideTabs && spread ? '' : undefined}
      data-opening={cover.state === 'opening' || undefined}
    >
      <div ref={pages} className={styles.cover} data-book-spread="">
        <Leatherwork />
        <div className={styles.inner} inert={cover.closed || cover.moving}>
          <GiltEdges spread={spread} />
          {spread && <span className={styles.leaf} data-side="left" aria-hidden="true" />}
          <span className={styles.leaf} data-side="right" aria-hidden="true" />
          <div className={styles.pages} data-paper-controls="">{children}</div>
          <Rings spread={spread} />
          {spread && <div className={styles.pages} data-turn-layer="" data-paper-controls="" aria-hidden="true" inert />}
          {topTabs}
          {sideTabs}
          {planner && binding.ribbon && <Ribbon planner={planner} />}
        </div>
        {!spread && front}
      </div>
      {spread && front}
      <button type="button" className={styles.strap} aria-expanded={!cover.closed}
        aria-label={cover.closed ? 'Abrir agenda' : 'Cerrar agenda'} onClick={cover.toggle}>
        <span className={styles.snap} />
      </button>
    </div>
  );
}
