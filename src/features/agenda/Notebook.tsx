import type { ReactNode } from 'react';
import { Rings } from './Rings';
import styles from './Notebook.module.css';

interface NotebookProps {
  /** Two pages side by side with the coils over the spine; otherwise one page bound on its left edge. */
  spread: boolean;
  children: ReactNode;
}

/** The spiral-bound libreta: coils, paper and the edges of the pages beneath. Pages go inside as children. */
export function Notebook({ spread, children }: NotebookProps) {
  return (
    <div className={styles.book} data-spread={spread || undefined}>
      <div className={styles.paper}>
        <span className={styles.sheet} aria-hidden="true" />
        <div className={styles.pages}>{children}</div>
        <Rings spread={spread} />
      </div>
    </div>
  );
}
