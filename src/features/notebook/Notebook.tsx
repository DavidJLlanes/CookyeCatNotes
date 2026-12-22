import { inNotebook, useUi } from '@/features/shell/uiStore';
import { type ReactNode } from 'react';
import { bindingStyle, GiltEdges, Ribbon, type PlannerBinding } from './binding/BindingDetails';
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
  const still = useUi((s) => inNotebook(s.previous) && inNotebook(s.section.kind));
  const cover = useCover(planner?.preferences.startClosed ?? false, still);
  const tabs = sideTabs && (spread || planner);
  return (
    <div
      className={styles.book}
      style={planner && bindingStyle(planner)}
      data-binding={planner ? cover.state : undefined}
      data-still={still || undefined}
      data-spread={spread || undefined}
      data-top-tabs={topTabs ? '' : undefined}
      data-side-tabs={sideTabs && spread ? '' : undefined}
      data-opening={cover.state === 'opening' || undefined}
    >
      <div className={styles.cover}>
        <Leatherwork />
        <div className={styles.inner} inert={cover.closed || cover.moving}>
          {planner && <GiltEdges spread={spread} />}
          {spread && <span className={styles.leaf} data-side="left" aria-hidden="true" />}
          <span className={styles.leaf} data-side="right" aria-hidden="true" />
          <div className={styles.pages}>{children}</div>
          <Rings spread={spread} />
          {topTabs}
          {tabs && sideTabs}
          {planner?.preferences.ribbon && <Ribbon planner={planner} />}
        </div>
        {cover.state !== 'open' && (
          <span className={styles.flap} aria-hidden="true"
            onAnimationEnd={event => { if (event.target === event.currentTarget) cover.settle(); }}>
            <Leatherwork front initials={planner?.initials} />
          </span>
        )}
      </div>
      {planner ? (
        <button type="button" className={styles.strap} aria-expanded={!cover.closed}
          aria-label={cover.closed ? 'Abrir agenda' : 'Cerrar agenda'} onClick={cover.toggle}>
          <span className={styles.snap} />
        </button>
      ) : <span className={styles.strap} aria-hidden="true"><span className={styles.snap} /></span>}
    </div>
  );
}
