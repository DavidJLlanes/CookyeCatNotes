import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import styles from './LockedPreview.module.css';

/** What a private note shows on the board while locked: a closed envelope. */
export function LockedPreview() {
  return (
    <div className={styles.locked}>
      <span className={styles.badge}>
        <span className={styles.seal} aria-hidden="true">
          <Icon name="lock" size={12} strokeWidth={2.6} />
        </span>
        {t.privacy.locked}
      </span>
    </div>
  );
}
