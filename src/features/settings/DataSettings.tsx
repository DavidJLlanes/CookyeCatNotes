import { useEffect, useRef, useState } from 'react';
import { todayKey } from '@/core/agenda';
import { repository, syncAdapter, type BackupFile } from '@/data';
import { isIos, isStandalone } from '@/features/reminders/notifications';
import { useUi } from '@/features/shell/uiStore';
import { fetchBackupDays, fetchBackupStatus, loadServerBackup, type BackupStatus } from '@/features/sync/syncEngine';
import { useSync } from '@/features/sync/syncStore';
import { fmt, formatWhen, t } from '@/i18n';
import { Button } from '@/ui/Controls';
import { SheetActions } from '@/ui/Sheet';
import fb from './FeedbackSettings.module.css';
import styles from './DataSettings.module.css';

type Level = 'ok' | 'warn' | 'bad';
const LAST_EXPORT_KEY = 'ccn.lastExport';
const b = t.backup;

const dayFmt = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
const dayLabel = (day: string): string => dayFmt.format(new Date(`${day}T12:00:00`));

function ago(at: number): string {
  const min = Math.round((Date.now() - at) / 60_000);
  if (min < 1) return b.justNow;
  if (min < 60) return fmt(b.minutesAgo, { n: min });
  return formatWhen(at).toLowerCase();
}

function size(bytes: number | undefined): string {
  if (!bytes) return '—';
  return bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`;
}

/**
 * Where the notes are and how safe they are: this device, the server, the
 * daily server copies and the last file export. Also export/import and
 * bringing back notes from a day's server copy.
 */
export function DataSettings() {
  const sync = useSync();
  const fileRef = useRef<HTMLInputElement>(null);
  const [local, setLocal] = useState<{ notes: number; bytes?: number; pending: number } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [server, setServer] = useState<BackupStatus | null | 'loading'>('loading');
  const [days, setDays] = useState<string[] | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ text: string; level: Level } | null>(null);
  const [graves, setGraves] = useState(0);
  const [lastExport, setLastExport] = useState(() => Number(localStorage.getItem(LAST_EXPORT_KEY)) || null);

  useEffect(() => {
    let alive = true;
    const load = async (): Promise<void> => {
      const [notes, pending, est, pers, dead] = await Promise.all([
        repository.countNotes(),
        syncAdapter.pendingCount(),
        navigator.storage?.estimate?.().catch(() => undefined),
        navigator.storage?.persisted?.().catch(() => null) ?? Promise.resolve(null),
        repository.countGraveyard().catch(() => 0),
      ]);
      if (alive) (setLocal({ notes, pending, bytes: est?.usage }), setPersisted(pers), setGraves(dead));
    };
    void load();
    void fetchBackupStatus().then((s) => alive && setServer(s));
    const id = window.setInterval(() => void load(), 3000);
    return () => ((alive = false), window.clearInterval(id));
  }, [sync.status]);

  const protect = async (): Promise<void> => {
    const ok = (await navigator.storage?.persist?.().catch(() => false)) ?? false;
    setPersisted(ok);
    setResult(ok ? { level: 'ok', text: b.protectedNow } : { level: 'warn', text: b.protectRefused });
  };

  const exportBackup = async (): Promise<void> => {
    const backup = await repository.exportAll();
    const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    // The local day (toISOString is UTC: just after midnight it said yesterday).
    a.download = `cookyecat-notas-${todayKey()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    const now = Date.now();
    localStorage.setItem(LAST_EXPORT_KEY, String(now));
    setLastExport(now);
    useUi.getState().toast(t.toast.exported);
  };

  const importBackup = async (file: File): Promise<void> => {
    try {
      const n = await repository.importAll(JSON.parse(await file.text()) as BackupFile);
      useUi.getState().toast(n ? (n === 1 ? b.restoreDoneOne : fmt(b.restoreDone, { n })) : t.toast.imported);
    } catch {
      useUi.getState().toast(t.toast.importFailed);
    }
  };

  const openRestore = async (): Promise<void> => {
    setResult(null);
    try {
      const list = await fetchBackupDays();
      setDays(list);
      setDay(list[1] ?? list[0] ?? null);
    } catch {
      setDays(null);
      setResult({ level: 'bad', text: b.restoreFailed });
    }
  };

  const restore = async (): Promise<void> => {
    if (!day) return;
    setBusy(true);
    try {
      const n = await repository.importAll(await loadServerBackup(day));
      setResult(
        n
          ? { level: 'ok', text: n === 1 ? b.restoreDoneOne : fmt(b.restoreDone, { n }) }
          : { level: 'ok', text: b.restoreNothing },
      );
      if (n) useUi.getState().toast(n === 1 ? b.restoreDoneOne : fmt(b.restoreDone, { n }));
    } catch {
      setResult({ level: 'bad', text: b.restoreFailed });
    } finally {
      setBusy(false);
    }
  };

  const restoreGraves = async (): Promise<void> => {
    setBusy(true);
    try {
      const n = await repository.restoreGraveyard();
      setGraves(0);
      const text = n ? (n === 1 ? b.restoreDoneOne : fmt(b.restoreDone, { n })) : b.restoreNothing;
      setResult({ level: 'ok', text });
      if (n) useUi.getState().toast(text);
    } catch {
      setResult({ level: 'bad', text: b.restoreFailed });
    } finally {
      setBusy(false);
    }
  };

  const ios = isIos() && !isStandalone();
  const checks: { label: string; value: string; level: Level }[] = [
    {
      label: b.device,
      value: local ? fmt(b.deviceValue, { notes: local.notes, size: size(local.bytes) }) : '…',
      level: 'ok',
    },
    {
      label: b.protection,
      value: persisted ? b.persisted : ios ? b.iosInstall : b.notPersisted,
      level: persisted ? 'ok' : ios ? 'bad' : 'warn',
    },
    {
      label: b.server,
      ...(!sync.code
        ? { value: b.serverOff, level: 'bad' as const }
        : sync.retryFrom !== null && sync.unreadable > 0
          ? { value: fmt(b.serverUnreadable, { n: sync.unreadable }), level: 'warn' as const }
          : sync.status === 'error' && sync.refused > 0
            ? { value: fmt(b.serverRefused, { n: sync.refused }), level: 'warn' as const }
            : sync.status === 'error'
              ? { value: b.serverError, level: 'warn' as const }
              : sync.status === 'offline'
                ? { value: b.serverOffline, level: 'warn' as const }
                : local?.pending
                  ? { value: fmt(b.serverPending, { n: local.pending }), level: 'warn' as const }
                  : sync.lastSyncedAt
                    ? { value: fmt(b.serverSynced, { when: ago(sync.lastSyncedAt) }), level: 'ok' as const }
                    : { value: b.serverSyncing, level: 'warn' as const }),
    },
    {
      label: b.daily,
      ...(server === 'loading'
        ? { value: '…', level: 'ok' as const }
        : !server
          ? { value: b.dailyUnknown, level: 'warn' as const }
          : server.count && server.last
            ? {
                value: fmt(b.dailyValue, {
                  when: server.lastAt ? ago(server.lastAt) : dayLabel(server.last),
                }),
                level: 'ok' as const,
              }
            : { value: b.dailyNone, level: 'warn' as const }),
    },
    { label: b.manual, value: lastExport ? ago(lastExport) : b.manualNever, level: 'ok' },
  ];

  return (
    <div className={fb.wrap}>
      <ul className={fb.checks} aria-label={t.settings.data}>
        {checks.map((c) => (
          <li key={c.label} data-level={c.level}>
            <span className={fb.dot} aria-hidden />
            <span className={fb.checkLabel}>{c.label}</span>
            <span className={fb.checkValue}>{c.value}</span>
          </li>
        ))}
      </ul>

      <div className={fb.actions}>
        <Button icon="download" onClick={() => void exportBackup()}>
          {t.settings.export}
        </Button>
        <Button icon="upload" onClick={() => fileRef.current?.click()}>
          {t.settings.import}
        </Button>
        {persisted === false && (
          <Button icon="lock" onClick={() => void protect()}>
            {b.protect}
          </Button>
        )}
        {graves > 0 && (
          <Button icon="restore" disabled={busy} onClick={() => void restoreGraves()}>
            {fmt(b.graveyard, { n: graves })}
          </Button>
        )}
        {sync.code && days === null && (
          <Button icon="restore" onClick={() => void openRestore()}>
            {b.restore}
          </Button>
        )}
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

      {days && (
        <div className={styles.restore}>
          <p className={styles.intro}>{days.length ? b.restoreIntro : b.restoreNone}</p>
          {days.length > 0 && (
            <>
              <div className={styles.days} role="radiogroup" aria-label={b.restore}>
                {days.map((d) => (
                  <button
                    key={d}
                    type="button"
                    role="radio"
                    aria-checked={d === day}
                    className={styles.day}
                    onClick={() => setDay(d)}
                  >
                    {dayLabel(d)}
                  </button>
                ))}
              </div>
              <SheetActions>
                <Button variant="ghost" onClick={() => setDays(null)}>
                  {t.common.close}
                </Button>
                <Button variant="primary" icon="restore" disabled={!day || busy} onClick={() => void restore()}>
                  {day ? fmt(b.restoreAction, { day: dayLabel(day) }) : b.restore}
                </Button>
              </SheetActions>
            </>
          )}
        </div>
      )}

      {result && (
        <p className={fb.result} data-level={result.level} role="status">
          {result.text}
        </p>
      )}
    </div>
  );
}
