import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import styles from './LockedPreview.module.css';

/** What a private note shows on the board while locked: frosted glass, a fine hatch and a seal. */
export function LockedPreview() {
  return (
    <div className={styles.locked}>
      <div className={styles.lines} aria-hidden>
        <span />
        <span />
        <span />
      </div>
      <span className={styles.badge}>
        <span className={styles.seal} aria-hidden="true">
          <Icon name="lock" size={12} strokeWidth={2.6} />
        </span>
        {t.privacy.locked}
      </span>
    </div>
  );
}
