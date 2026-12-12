import type { ReactNode } from 'react';
import { Rings } from './Rings';
import styles from './Notebook.module.css';

interface NotebookProps {
  /** Open flat on two pages with the ring rail between them; otherwise one page with the rail at its left. */
  spread: boolean;
  children: ReactNode;
  /** Index tabs on the page edge (see IndexTabs). */
  tabs?: ReactNode;
}

/**
 * A leather ring-binder planner: stitched cover with a snap strap, aged pages
 * framed with fine rules and corner flourishes, the page block's edges, the
 * pages curving down into the rings, and six gold rings on a rail.
 * Everything here is static and on its own layers: writing on a page only
 * repaints the letters.
 */
export function Notebook({ spread, children, tabs }: NotebookProps) {
  return (
    <div className={styles.book} data-spread={spread || undefined} data-tabs={tabs ? '' : undefined}>
      <div className={styles.cover}>
        <span className={styles.stitch} aria-hidden="true" />
        <div className={styles.inner}>
          {spread ? (
            <>
              <span className={styles.leaf} data-side="left" aria-hidden="true" />
              <span className={styles.leaf} data-side="right" aria-hidden="true" />
            </>
          ) : (
            <span className={styles.leaf} data-side="right" aria-hidden="true" />
          )}
          <div className={styles.pages}>{children}</div>
          <Rings spread={spread} />
          {tabs}
        </div>
      </div>
      <span className={styles.strap} aria-hidden="true">
        <span className={styles.snap} />
      </span>
    </div>
  );
}
