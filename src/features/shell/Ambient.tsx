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
  // The light is a pair of huge layers. Pausing it while the wall scrolls
  // keeps that frame budget for the cards.
  useEffect(() => {
    let timer = 0;
    const onScroll = (): void => {
      document.documentElement.dataset.scrolling = '';
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        delete document.documentElement.dataset.scrolling;
      }, 180);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.clearTimeout(timer);
      delete document.documentElement.dataset.scrolling;
    };
  }, []);
  return (
    <>
      <div className={styles.ambient} aria-hidden="true">
        <div className={styles.blobA} />
        <div className={styles.blobB} />
      </div>
      <div className={styles.statusCap} aria-hidden="true" />
    </>
  );
}
