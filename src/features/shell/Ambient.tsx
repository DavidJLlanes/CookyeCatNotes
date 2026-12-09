import { useEffect } from 'react';
import { useDaypart } from './daypart';
import styles from './Ambient.module.css';

/**
 * Soft, slowly drifting light behind the app whose warmth follows the time
 * of day (dawn peach, golden afternoon, lavender dusk, deep-blue night).
 * Pure CSS transforms on two blurred layers: effectively free to animate.
 */
export function Ambient() {
  const part = useDaypart();
  useEffect(() => {
    document.documentElement.dataset.daypart = part;
  }, [part]);
  return (
    <div className={styles.ambient} aria-hidden="true">
      <div className={styles.blobA} />
      <div className={styles.blobB} />
    </div>
  );
}
