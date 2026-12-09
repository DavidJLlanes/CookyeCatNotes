import { useCallback, useEffect, useState } from 'react';
import { formatRelative, formatWhen, t } from '@/i18n';
import { Button } from '@/ui/Controls';
import { Icon3D } from '@/ui/icons/Icon3D';
import {
  isIos,
  isStandalone,
  notificationStatus,
  requestNotificationPermission,
  showLocalTestNotification,
  type NotificationStatus,
} from './notifications';
import {
  endpointHost,
  ensureSubscription,
  pushEnabled,
  pushSupported,
  sendTestPush,
  serverStatus,
  syncReminders,
  usePushSync,
  type ServerPushStatus,
} from './pushSync';
import styles from './NotificationSettings.module.css';

type Level = 'ok' | 'warn' | 'bad';
interface Check {
  label: string;
  value: string;
  level: Level;
}

const PUSH_HOSTS: [RegExp, string][] = [
  [/apple\.com$/, 'Apple'],
  [/googleapis\.com$/, 'Google'],
  [/mozilla\.com$/, 'Mozilla'],
  [/windows\.com$|microsoft/, 'Microsoft'],
];
const pushProvider = (host: string): string => PUSH_HOSTS.find(([re]) => re.test(host))?.[1] ?? host;

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * Ajustes → Notificaciones: permission, plus an end-to-end diagnosis of the
 * reminder pipeline (service worker → push subscription → server → push
 * service) and a test button, so a failure on the iPhone or the VPS shows
 * exactly which link is broken.
 */
export function NotificationSettings() {
  const [perm, setPerm] = useState<NotificationStatus>(() => notificationStatus());
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ level: Level; text: string } | null>(null);
  const upload = usePushSync();

  const diagnose = useCallback(async (): Promise<void> => {
    const list: Check[] = [];
    const p = notificationStatus();
    setPerm(p);
    list.push({
      label: d.permission,
      value: d.permissionValues[p],
      level: p === 'granted' ? 'ok' : p === 'default' ? 'warn' : 'bad',
    });
    if (isIos()) {
      list.push({ label: d.installed, value: isStandalone() ? d.yes : d.iosOpenFromIcon, level: isStandalone() ? 'ok' : 'bad' });
    }
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    list.push({ label: d.worker, value: reg?.active ? d.active : d.inactive, level: reg?.active ? 'ok' : 'bad' });

    if (!pushEnabled) {
      list.push({ label: d.server, value: d.noServer, level: 'warn' });
      return setChecks(list);
    }
    if (!pushSupported()) {
      list.push({ label: d.subscription, value: d.unsupported, level: 'bad' });
      return setChecks(list);
    }
    let sub: PushSubscription | null = null;
    try {
      sub = p === 'granted' ? await ensureSubscription() : ((await reg?.pushManager.getSubscription()) ?? null);
      const host = endpointHost(sub?.endpoint);
      list.push({
        label: d.subscription,
        value: host ? `${d.active} · ${pushProvider(host)}` : p === 'granted' ? d.none : d.needsPermission,
        level: host ? 'ok' : 'bad',
      });
    } catch (e) {
      list.push({ label: d.subscription, value: errorText(e), level: 'bad' });
    }

    if (sub) {
      await syncReminders();
      let st: ServerPushStatus | null = null;
      try {
        st = await serverStatus();
      } catch (e) {
        list.push({ label: d.server, value: errorText(e), level: 'bad' });
      }
      if (st) {
        const next = st.next ? ` · ${d.next} ${formatWhen(st.next).toLowerCase()}` : '';
        list.push({
          label: d.server,
          value: st.expired ? d.expired : st.known ? `${d.connected} · ${st.count} ${d.pending}${next}` : d.notRegistered,
          level: st.expired || !st.known ? 'bad' : 'ok',
        });
        const skew = Math.abs(st.serverTime - Date.now());
        list.push({
          label: d.clock,
          value: `${st.timeZone}${skew > 120_000 ? ` · ${d.clockSkew} ${Math.round(skew / 60_000)} min` : ''}`,
          level: skew > 120_000 ? 'warn' : 'ok',
        });
        list.push({
          label: d.lastDelivery,
          value: st.lastOkAt ? formatRelative(st.lastOkAt) : d.never,
          level: st.lastOkAt ? 'ok' : 'warn',
        });
        if (st.lastError && (!st.lastOkAt || st.lastError.at > st.lastOkAt)) {
          list.push({
            label: d.lastError,
            value: `${st.lastError.status ?? ''} ${st.lastError.message} · ${formatRelative(st.lastError.at)}`.trim(),
            level: 'bad',
          });
        }
      }
    }
    setChecks(list);
  }, []);

  useEffect(() => {
    void diagnose();
  }, [diagnose]);

  const enable = async (): Promise<void> => {
    setPerm(await requestNotificationPermission());
    void diagnose();
  };

  const test = async (delayMs = 0): Promise<void> => {
    setBusy(true);
    setResult(null);
    try {
      if (delayMs === 0) await showLocalTestNotification(d.localBody);
      if (pushEnabled) {
        await sendTestPush(d.pushBody, delayMs);
        setResult({ level: 'ok', text: delayMs ? d.laterSent : d.testSent });
      } else setResult({ level: 'ok', text: d.localOnly });
    } catch (e) {
      setResult({ level: 'bad', text: `${d.testFailed}: ${errorText(e)}` });
    } finally {
      setBusy(false);
      void diagnose();
    }
  };

  return (
    <div className={styles.wrap}>
      <div className={styles.row}>
        <Icon3D name="bellPlus" tone="violet" size={34} />
        <span className={styles.label}>{perm === 'granted' ? t.settings.notificationsOn : t.settings.notificationsOff}</span>
        {perm === 'default' && (
          <Button variant="primary" onClick={() => void enable()}>
            {t.settings.enable}
          </Button>
        )}
      </div>
      {perm === 'ios-needs-install' && <p className={styles.hint}>{t.reminder.iosInstall}</p>}
      {perm === 'denied' && <p className={styles.hint}>{t.reminder.permissionDenied}</p>}

      <ul className={styles.checks} aria-label={d.title}>
        {(checks ?? []).map((c) => (
          <li key={c.label} data-level={c.level}>
            <span className={styles.dot} aria-hidden />
            <span className={styles.checkLabel}>{c.label}</span>
            <span className={styles.checkValue}>{c.value}</span>
          </li>
        ))}
        {upload.lastError && (
          <li data-level="bad">
            <span className={styles.dot} aria-hidden />
            <span className={styles.checkLabel}>{d.upload}</span>
            <span className={styles.checkValue}>{upload.lastError}</span>
          </li>
        )}
        {!checks && <li className={styles.loading}>{d.checking}</li>}
      </ul>

      <div className={styles.actions}>
        <Button variant="primary" icon="bell" disabled={busy || perm !== 'granted'} onClick={() => void test()}>
          {d.test}
        </Button>
        {pushEnabled && (
          <Button disabled={busy || perm !== 'granted'} onClick={() => void test(60_000)}>
            {d.testLater}
          </Button>
        )}
      </div>
      {result && (
        <p className={styles.result} data-level={result.level} role="status">
          {result.text}
        </p>
      )}
    </div>
  );
}

const d = {
  title: 'Diagnóstico de avisos',
  permission: 'Permiso',
  permissionValues: {
    granted: 'Concedido',
    denied: 'Bloqueado',
    default: 'Sin pedir',
    unsupported: 'No disponible en este navegador',
    'ios-needs-install': 'Hay que añadir la app a inicio',
  } satisfies Record<NotificationStatus, string>,
  installed: 'App en pantalla de inicio',
  iosOpenFromIcon: 'No: ábrela desde su icono',
  yes: 'Sí',
  worker: 'Service worker',
  active: 'Activo',
  inactive: 'No activo (recarga la app)',
  subscription: 'Suscripción push',
  none: 'No se pudo crear',
  needsPermission: 'Falta el permiso',
  unsupported: 'Este navegador no admite push',
  server: 'Servidor de avisos',
  noServer: 'Esta versión no lo usa',
  connected: 'Conectado',
  pending: 'pendientes',
  next: 'próximo',
  expired: 'Suscripción caducada (se renueva sola)',
  notRegistered: 'Este dispositivo no está registrado',
  clock: 'Zona horaria del servidor',
  clockSkew: 'reloj desfasado',
  lastDelivery: 'Último aviso entregado',
  never: 'Nunca',
  lastError: 'Último fallo',
  upload: 'Subida de recordatorios',
  checking: 'Comprobando…',
  test: 'Probar notificación',
  testLater: 'Probar con la app cerrada',
  localBody: 'Así se ven los avisos en este dispositivo.',
  pushBody: 'Llegó desde el servidor: los recordatorios funcionan con la app cerrada.',
  testSent: 'Deberías ver dos avisos: uno al momento y otro desde el servidor en unos segundos.',
  laterSent: 'En 1 minuto llegará un aviso del servidor. Cierra la app (o bloquea el móvil) y espera.',
  localOnly: 'Aviso local mostrado.',
  testFailed: 'No se pudo enviar',
};
