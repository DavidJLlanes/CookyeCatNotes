import { useRef, useState, type ReactNode } from 'react';
import { repository, type BackupFile } from '@/data';
import { notificationStatus, requestNotificationPermission } from '@/features/reminders/notifications';
import { useUi } from '@/features/shell/uiStore';
import { requestTiltPermission, tiltSupported } from '@/features/board/deviceTilt';
import { useLock } from '@/features/lock/lockStore';
import { passwordState } from '@/features/lock/password';
import { SyncSection } from '@/features/sync/SyncSection';
import { switchTheme } from '@/features/theme/theme';
import { fmt, t } from '@/i18n';
import { Button, Segmented, Switch } from '@/ui/Controls';
import { Icon3D, type IconTone } from '@/ui/icons/Icon3D';
import type { GlyphName } from '@/ui/icons/glyphs';
import { Sheet } from '@/ui/Sheet';
import { useSettings, type ThemePreference } from './settingsStore';
import styles from './SettingsDialog.module.css';

function Row({ icon, tone, label, children }: { icon: GlyphName; tone: IconTone; label: string; children: ReactNode }) {
  return (
    <div className={styles.row}>
      <Icon3D name={icon} tone={tone} size={34} />
      <span className={styles.label}>{label}</span>
      {children}
    </div>
  );
}

export function SettingsDialog() {
  const open = useUi((s) => s.dialog === 'settings');
  const s = useSettings();
  const fileRef = useRef<HTMLInputElement>(null);
  const [perm, setPerm] = useState(() => notificationStatus());
  const close = (): void => useUi.getState().openDialog(null);
  const lockOn = open && passwordState() === 'on';

  const exportBackup = async (): Promise<void> => {
    const backup = await repository.exportAll();
    const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `cookyecat-notas-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    useUi.getState().toast(t.toast.exported);
  };

  const importBackup = async (file: File): Promise<void> => {
    try {
      const data = JSON.parse(await file.text()) as BackupFile;
      await repository.importAll(data);
      useUi.getState().toast(t.toast.imported);
    } catch {
      useUi.getState().toast(t.toast.importFailed);
    }
  };

  return (
    <Sheet open={open} onClose={close} title={t.settings.title} width={480}>
      <section className={styles.group}>
        <h3>{t.settings.profile}</h3>
        <Row icon="sparkle" tone="amber" label={t.settings.name}>
          <input
            className={styles.input}
            value={s.name}
            maxLength={40}
            placeholder={t.settings.namePlaceholder}
            onChange={(e) => s.set('name', e.target.value)}
          />
        </Row>
      </section>

      <section className={styles.group}>
        <h3>{t.settings.appearance}</h3>
        <Row icon="sun" tone="gold" label={t.settings.theme}>
          <Segmented<ThemePreference>
            label={t.settings.theme}
            value={s.theme}
            onChange={(v) => switchTheme(v)}
            options={(['system', 'light', 'dark'] as const).map((v) => ({ value: v, label: t.settings.themes[v] }))}
          />
        </Row>
        <Row icon="sparkle" tone="pink" label={t.settings.motion}>
          <Segmented
            label={t.settings.motion}
            value={s.reducedMotion ? 'reduced' : 'full'}
            onChange={(v) => s.set('reducedMotion', v === 'reduced')}
            options={(['full', 'reduced'] as const).map((v) => ({ value: v, label: t.settings.motions[v] }))}
          />
        </Row>
      </section>

      <section className={styles.group}>
        <h3>{t.settings.feedback}</h3>
        <Row icon="bell" tone="amber" label={t.settings.sounds}>
          <Switch label={t.settings.sounds} checked={s.sounds} onChange={(v) => s.set('sounds', v)} />
        </Row>
        <Row icon="sparkle" tone="violet" label={t.settings.haptics}>
          <Switch label={t.settings.haptics} checked={s.haptics} onChange={(v) => s.set('haptics', v)} />
        </Row>
        {tiltSupported && (
          <Row icon="sparkle" tone="teal" label={t.settings.tilt}>
            <Switch
              label={t.settings.tilt}
              checked={s.tilt}
              onChange={(v) => {
                if (!v) return s.set('tilt', false);
                void requestTiltPermission().then((ok) => s.set('tilt', ok));
              }}
            />
          </Row>
        )}
      </section>

      <section className={styles.group}>
        <h3>{t.settings.notifications}</h3>
        <Row icon="bellPlus" tone="violet" label={perm === 'granted' ? t.settings.notificationsOn : t.settings.notificationsOff}>
          {perm === 'default' && (
            <Button variant="primary" onClick={() => void requestNotificationPermission().then(setPerm)}>
              {t.settings.enable}
            </Button>
          )}
        </Row>
        {perm === 'ios-needs-install' && <p className={styles.hint}>{t.reminder.iosInstall}</p>}
        {perm === 'denied' && <p className={styles.hint}>{t.reminder.permissionDenied}</p>}
      </section>

      <section className={styles.group}>
        <h3>{t.lock.settingsTitle}</h3>
        <Row icon="lock" tone="rose" label={lockOn ? t.lock.settingsOn : t.lock.settingsOff}>
          {lockOn ? (
            <div className={styles.actions}>
              <Button onClick={() => (close(), useLock.getState().go('locked'))}>{t.lock.lockNow}</Button>
              <Button onClick={() => (close(), useLock.getState().go('change', true))}>{t.lock.change}</Button>
              <Button variant="ghost" onClick={() => (close(), useLock.getState().go('remove', true))}>
                {t.lock.remove}
              </Button>
            </div>
          ) : (
            <Button variant="primary" onClick={() => (close(), useLock.getState().go('setup', true))}>
              {t.lock.enable}
            </Button>
          )}
        </Row>
        {lockOn && (
          <Row icon="clock" tone="violet" label={t.lock.lockAfter}>
            <Segmented
              label={t.lock.lockAfter}
              value={String(s.lockAfterMin) as keyof typeof t.lock.lockAfterOptions}
              onChange={(v) => s.set('lockAfterMin', Number(v))}
              options={(['0', '1', '5', '15', '60'] as const).map((v) => ({ value: v, label: t.lock.lockAfterOptions[v] }))}
            />
          </Row>
        )}
      </section>

      <section className={styles.group}>
        <h3>{t.sync.title}</h3>
        <SyncSection />
      </section>

      <section className={styles.group}>
        <h3>{t.settings.data}</h3>
        <div className={styles.actions}>
          <Button icon="download" onClick={() => void exportBackup()}>
            {t.settings.export}
          </Button>
          <Button icon="upload" onClick={() => fileRef.current?.click()}>
            {t.settings.import}
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importBackup(f);
              e.target.value = '';
            }}
          />
        </div>
      </section>

      <p className={styles.about}>{fmt(t.settings.about, { version: __APP_VERSION__ })}</p>
    </Sheet>
  );
}
