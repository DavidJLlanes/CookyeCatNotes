import { inNotebook, useUi } from '@/features/shell/uiStore';
import { useState, type ReactNode } from 'react';
import { Rings } from './Rings';
import styles from './Notebook.module.css';

interface NotebookProps {
  /** Open flat on two pages with the ring rail between them; otherwise one page with the rail at its left. */
  spread: boolean;
  children: ReactNode;
  /** Index tabs standing up from the top edge of the (right) page. */
  topTabs?: ReactNode;
  /** Divider tabs down the right edge (wide screens), as on a ring binder's sections. */
  sideTabs?: ReactNode;
}

const OPENED_KEY = 'ccn.notebook.opened';

/** The very first time the planner is shown on a device, its cover opens; never again after that. */
function useFirstOpening(): [boolean, () => void] {
  const [opening, setOpening] = useState(() => {
    try {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
      if (document.documentElement.dataset.motion === 'reduced') return false;
      return !localStorage.getItem(OPENED_KEY);
    } catch {
      return false;
    }
  });
  const done = (): void => {
    try {
      localStorage.setItem(OPENED_KEY, '1');
    } catch {
      /* storage unavailable: it simply opens again next time */
    }
    setOpening(false);
  };
  return [opening, done];
}

/**
 * A leather ring-binder planner: stitched cover with a snap strap, aged pages
 * framed with fine rules and corner flourishes, the page block's edges, the
 * pages curving down into the rings, and six gold rings on a rail.
 * Everything here is static and on its own layers: writing on a page only
 * repaints the letters.
 */
export function Notebook({ spread, children, topTabs, sideTabs }: NotebookProps) {
  const [opening, opened] = useFirstOpening();
  // Turned here from the other divider: the binder never left, so it doesn't arrive again.
  const still = useUi((s) => inNotebook(s.previous) && inNotebook(s.section.kind));
  return (
    <div
      className={styles.book}
      data-still={still || undefined}
      data-spread={spread || undefined}
      data-top-tabs={topTabs ? '' : undefined}
      data-side-tabs={sideTabs && spread ? '' : undefined}
      data-opening={opening || undefined}
    >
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
          {topTabs}
          {spread && sideTabs}
          {opening && (
            /* The front cover, closed over the pages, swinging open on its hinge by the rings. */
            <span className={styles.flap} aria-hidden="true" onAnimationEnd={(e) => e.target === e.currentTarget && opened()}>
              <span className={styles.flapStitch} />
            </span>
          )}
        </div>
      </div>
      <span className={styles.strap} aria-hidden="true">
        <span className={styles.snap} />
      </span>
    </div>
  );
}
