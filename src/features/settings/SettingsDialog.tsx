import { type ReactNode } from 'react';
import { NotificationSettings } from '@/features/reminders/NotificationSettings';
import { useUi } from '@/features/shell/uiStore';
import { lockEnabled, useLock } from '@/features/lock/lockStore';
import { switchTheme } from '@/features/theme/theme';
import { fmt, t } from '@/i18n';
import { GlassTilt } from '@/features/theme/GlassEffects';
import { Button, Segmented, Switch } from '@/ui/Controls';
import { Icon3D, type IconTone } from '@/ui/icons/Icon3D';
import type { GlyphName } from '@/ui/icons/glyphs';
import { Sheet } from '@/ui/Sheet';
import { PetSettings } from '@/features/pet/Companion';
import { InstallApp } from './InstallApp';
import { DataSettings } from './DataSettings';
import { PhotoSettings } from '@/features/media/PhotoSettings';
import { FeedbackSettings } from './FeedbackSettings';
import { FontSettings } from './FontSettings';
import { useFont } from '@/features/theme/fonts';
import { WeatherSettings } from '@/features/weather/WeatherSettings';
import { ACCENTS, useSettings, type ThemePreference } from './settingsStore';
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
  const font = useFont('settings');
  const close = (): void => useUi.getState().openDialog(null);
  const lockOn = open && lockEnabled();

  return (
    <Sheet open={open} onClose={close} title={t.settings.title} width={480} paper font={font}>
      {open && <InstallApp />}
      <section className={styles.group}>
        <h3>{t.settings.profile}</h3>
        <Row icon="profile" tone="amber" label={t.settings.name}>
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
        <h3>El tiempo</h3>
        {open && <WeatherSettings />}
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
        <Row icon="sparkle" tone="gold" label="Cristal líquido">
          <Switch label="Cristal líquido" checked={s.liquidGlass} onChange={(on) => s.set('liquidGlass', on)} />
        </Row>
        {s.liquidGlass && <GlassTilt />}
        <Row icon="palette" tone="amber" label={t.settings.accent}>
          <div className={styles.accents} role="radiogroup" aria-label={t.settings.accent}>
            {ACCENTS.map((a) => (
              <button
                key={a}
                type="button"
                role="radio"
                aria-checked={s.accent === a}
                aria-label={t.settings.accents[a]}
                title={t.settings.accents[a]}
                className={styles.swatch}
                data-accent={a}
                onClick={() => s.set('accent', a)}
              />
            ))}
          </div>
        </Row>
        <Row icon="motion" tone="pink" label={t.settings.motion}>
          <Segmented
            label={t.settings.motion}
            value={s.reducedMotion ? 'reduced' : 'full'}
            onChange={(v) => s.set('reducedMotion', v === 'reduced')}
            options={(['full', 'reduced'] as const).map((v) => ({ value: v, label: t.settings.motions[v] }))}
          />
        </Row>
      </section>

      <section className={styles.group}>
        <h3>Tipografía</h3>
        {open && <FontSettings />}
      </section>

      <section className={styles.group}>
        <h3>CookyeCat</h3>
        {open && <PetSettings />}
      </section>

      <section className={styles.group}>
        <h3>{t.settings.feedback}</h3>
        {open && <FeedbackSettings />}
      </section>

      <section className={styles.group}>
        <h3>{t.settings.notifications}</h3>
        {open && <NotificationSettings />}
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
              options={(['-1', '1440', '60', '5', '0'] as const).map((v) => ({
                value: v,
                label: t.lock.lockAfterOptions[v],
              }))}
            />
          </Row>
        )}
      </section>

      <section className={styles.group}>
        <h3>Fotos</h3>
        {open && <PhotoSettings />}
      </section>

      <section className={styles.group}>
        <h3>{t.settings.data}</h3>
        {open && <DataSettings />}
      </section>

      <p className={styles.about}>{fmt(t.settings.about, { version: __APP_VERSION__ })}</p>
    </Sheet>
  );
}
