import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import styles from './LockedPreview.module.css';

/** What a private note shows on the board while locked: frosted lines and a lock. */
export function LockedPreview() {
  return (
    <div className={styles.locked}>
      <div className={styles.lines} aria-hidden>
        <span />
        <span />
        <span />
      </div>
      <span className={styles.badge}>
        <Icon name="lock" size={15} strokeWidth={2.2} />
        {t.privacy.locked}
      </span>
    </div>
  );
}
