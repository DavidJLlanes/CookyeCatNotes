import { inNotebook, useUi } from '@/features/shell/uiStore';
import { useId, useCallback, useEffect, useState, type ReactNode } from 'react';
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

/** Whether this session plays the first opening: decided once, then never again once that binder goes. */
let firstOpening: 'unknown' | 'opening' | 'done' = 'unknown';

/** The very first time the planner is shown on a device, its cover opens; never again after that. */
function useFirstOpening(): [boolean, () => void] {
  const [opening, setOpening] = useState(() => {
    if (firstOpening === 'unknown') {
      firstOpening = 'done';
      try {
        const reduced =
          window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduced';
        if (!reduced && !localStorage.getItem(OPENED_KEY)) {
          // Marked now, not when the cover finishes: turning to the other divider (or
          // leaving) mid-way used to close the binder and play the whole opening again.
          localStorage.setItem(OPENED_KEY, '1');
          firstOpening = 'opening';
        }
      } catch {
        /* storage unavailable: no opening */
      }
    }
    return firstOpening === 'opening';
  });
  useEffect(
    () => () => {
      firstOpening = 'done';
    },
    [],
  );
  const done = useCallback(() => {
    firstOpening = 'done';
    setOpening(false);
  }, []);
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
  // Turned here from the other divider: the binder never left, so it doesn't arrive again.
  const still = useUi((s) => inNotebook(s.previous) && inNotebook(s.section.kind));
  const [firstOpening, opened] = useFirstOpening();
  const opening = firstOpening && !still;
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
        <Leatherwork />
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
              <Leatherwork front />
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

/** Hardware and tooling stay inside the original leather silhouette. */
function Leatherwork({ front = false }: { front?: boolean }) {
  const brass = 'corner' + useId().replace(/:/g, '');
  return (
    <span className={styles.work} data-front={front || undefined} aria-hidden="true">
      <span className={styles.seam}>
        <svg width="100%" height="100%" fill="none" strokeLinecap="round">
          <rect width="100%" height="100%" stroke="#230e07" strokeWidth="2.8" opacity=".8" />
          <rect width="100%" height="100%" stroke="#170902" strokeWidth="2.5" strokeDasharray=".2 7.8" />
          <rect width="100%" height="100%" stroke="#9e622e" strokeWidth="1.85" strokeDasharray="4.6 3.4" strokeDashoffset="-1.7" />
          <rect width="100%" height="100%" stroke="var(--stitch)" strokeWidth="1.15" strokeDasharray="4.4 3.6" strokeDashoffset="-1.8" transform="translate(0 -.32)" />
        </svg>
      </span>
      <span className={styles.imprint}>
        {front && <svg viewBox="0 0 80 80" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
          <circle cx="40" cy="40" r="37" />
          <circle cx="40" cy="40" r="33" strokeWidth=".8" />
          <path d="M18 45Q18 38 22 34L21 19 34 28Q40 26 46 28L59 19 58 34Q62 38 62 45C62 66 18 66 18 45Z" />
          <path d="M26 41Q30 36 34 41M46 41Q50 36 54 41M37 45H43L40 48ZM40 48Q37 54 33 50M40 48Q43 54 47 50M29 46L13 43M29 49L14 52M51 46L67 43M51 49L66 52" />
        </svg>}
        CookyeCat Notes
      </span>
      {(front ? [1, 3] : [0, 1, 2, 3]).map((i) => (
        <svg key={i} className={styles.guard} data-corner={i} viewBox="0 0 44 44">
          <defs>
            <linearGradient id={brass + i} x1="0" x2="1" y1="1" y2="0">
              {['#573217','#d09b4f','#fff1b7','#b47a34','#744118','#e5b967','#fff8d9','#aa722d','#553015'].map((stopColor, j) =>
                <stop key={j} offset={j / 8} stopColor={stopColor} />)}
            </linearGradient>
          </defs>
          <path d="M1 43V21Q1 1 21 1H43L38 8Q36 11 32 10C18 8 8 18 10 32Q11 36 8 38Z"
            fill={'url(#' + brass + i + ')'} stroke="#43240f" strokeWidth="1.2" />
          <path d="M2.5 39V22Q2.5 2.5 22 2.5H39M8 35C5 18 18 5 35 8" stroke="#fff4c0" strokeWidth="1.1" fill="none" />
          <path d="M6 36C3 15 15 3 36 6" fill="none" stroke="#69380e" strokeWidth="1.1" />
          {[[5,30],[30,5]].map(([x,y]) => <g key={x} transform={`translate(${x} ${y})`}>
            <circle r="2.4" fill="#542e14" /><circle r="1.75" fill="#dca553" />
            <circle r=".94" cx="-.48" cy="-.58" fill="#fff5c8" />
          </g>)}
        </svg>
      ))}
    </span>
  );
}
