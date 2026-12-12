import type { ReactNode } from 'react';
import styles from './Notebook.module.css';

interface NotebookProps {
  /** Two pages side by side with the rings down the middle; otherwise one page with the rings on its left edge. */
  spread: boolean;
  children: ReactNode;
}

/** The spiral-bound libreta: rings, paper and the edges of the pages beneath. Pages go inside as children. */
export function Notebook({ spread, children }: NotebookProps) {
  return (
    <div className={styles.book} data-spread={spread || undefined}>
      <div className={styles.paper}>
        <span className={styles.rings} aria-hidden="true" />
        <div className={styles.pages}>{children}</div>
      </div>
    </div>
  );
}
