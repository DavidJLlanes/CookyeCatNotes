import { useId } from 'react';
import styles from './Notebook.module.css';

/** Hardware and tooling stay inside the original leather silhouette. */
export function Leatherwork({ front = false, initials }: { front?: boolean; initials?: string }) {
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
        {front && initials && <strong className={styles.monogram}>{initials}</strong>}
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
