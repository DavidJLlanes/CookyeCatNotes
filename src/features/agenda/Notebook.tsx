import type { ReactNode } from 'react';
import { Rings } from './Rings';
import styles from './Notebook.module.css';

interface NotebookProps {
  /** Two pages side by side with the coils over the spine; otherwise one page bound on its left edge. */
  spread: boolean;
  children: ReactNode;
}

/**
 * The spiral-bound libreta: paper with its fold, coils, the sheets beneath and a
 * satin ribbon marker. Pages go inside as children. Everything here is static
 * and lives on its own layers, so writing on a page never repaints it.
 */
export function Notebook({ spread, children }: NotebookProps) {
  return (
    <div className={styles.book} data-spread={spread || undefined}>
      <div className={styles.paper}>
        <span className={styles.sheet} aria-hidden="true" />
        <span className={styles.fold} aria-hidden="true" />
        <div className={styles.pages}>{children}</div>
        <Rings spread={spread} />
      </div>
      <span className={styles.ribbon} aria-hidden="true" />
    </div>
  );
}
