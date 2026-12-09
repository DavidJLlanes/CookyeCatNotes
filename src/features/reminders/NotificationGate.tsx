import { useState } from 'react';
import { t } from '@/i18n';
import { Button } from '@/ui/Controls';
import { Icon3D } from '@/ui/icons/Icon3D';
import { notificationStatus, requestNotificationPermission, type NotificationStatus } from './notifications';
import styles from './NotificationGate.module.css';

/** Inline banner that explains and requests notification permission when needed. */
export function NotificationGate() {
  const [status, setStatus] = useState<NotificationStatus>(() => notificationStatus());
  if (status === 'granted' || status === 'unsupported') return null;

  const message =
    status === 'denied' ? t.reminder.permissionDenied : status === 'ios-needs-install' ? t.reminder.iosInstall : t.reminder.permissionBody;

  return (
    <div className={styles.gate}>
      <Icon3D name="bell" tone="violet" size={40} />
      <div className={styles.text}>
        <strong>{t.reminder.permissionTitle}</strong>
        <span>{message}</span>
      </div>
      {status === 'default' && (
        <Button variant="primary" onClick={() => void requestNotificationPermission().then(setStatus)}>
          {t.reminder.allow}
        </Button>
      )}
    </div>
  );
}
