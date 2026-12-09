import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { useUi } from '@/features/shell/uiStore';
import { feedback } from '@/features/sound/feedback';
import { fmt, formatRelative, t } from '@/i18n';
import { Button } from '@/ui/Controls';
import { Icon3D } from '@/ui/icons/Icon3D';
import { spring } from '@/ui/motion';
import { formatSyncCode, generateSyncCode, normalizeSyncCode } from './syncCode';
import { syncAvailable, syncLink } from './syncEngine';
import { useSync } from './syncStore';
import { SyncBadge } from './SyncBadge';
import styles from './SyncSection.module.css';

/** Settings block: turn sync on, share the secret code/link, or join with one. */
export function SyncSection() {
  const code = useSync((s) => s.code);
  const status = useSync((s) => s.status);
  const lastSyncedAt = useSync((s) => s.lastSyncedAt);
  const [joining, setJoining] = useState(false);
  const [input, setInput] = useState('');
  const [error, setError] = useState(false);

  const copy = async (text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      feedback('pick');
      useUi.getState().toast(t.sync.copied);
    } catch {
      /* clipboard blocked: the code is still visible and selectable */
    }
  };

  if (!syncAvailable) return <p className={styles.hint}>{t.sync.unavailable}</p>;

  if (!code) {
    return (
      <div className={styles.box}>
        <div className={styles.head}>
          <Icon3D name="cloud" tone="blue" size={34} />
          <p className={styles.intro}>{t.sync.intro}</p>
        </div>
        <div className={styles.actions}>
          <Button variant="primary" icon="sync" onClick={() => useSync.getState().enable(generateSyncCode())}>
            {t.sync.start}
          </Button>
          <Button icon="link" onClick={() => setJoining((v) => !v)}>
            {t.sync.join}
          </Button>
        </div>
        <AnimatePresence initial={false}>
          {joining && (
            <motion.form
              className={styles.join}
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={spring.smooth}
              onSubmit={(e) => {
                e.preventDefault();
                const c = normalizeSyncCode(input);
                if (!c) {
                  setError(true);
                  feedback('soft');
                  return;
                }
                useSync.getState().enable(c);
                useUi.getState().toast(t.sync.joined);
              }}
            >
              <input
                className={styles.input}
                value={input}
                placeholder={t.sync.joinPlaceholder}
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={error || undefined}
                onChange={(e) => {
                  setInput(e.target.value);
                  setError(false);
                }}
              />
              <Button type="submit" variant="primary">
                {t.sync.joinAction}
              </Button>
              {error && <p className={styles.error}>{t.sync.invalidCode}</p>}
            </motion.form>
          )}
        </AnimatePresence>
      </div>
    );
  }

  return (
    <div className={styles.box}>
      <div className={styles.head}>
        <SyncBadge size={34} />
        <div>
          <strong className={styles.status}>{t.sync.status[status]}</strong>
          {lastSyncedAt && (
            <span className={styles.when}>{fmt(t.sync.lastSynced, { when: formatRelative(lastSyncedAt) })}</span>
          )}
        </div>
      </div>
      <span className={styles.caption}>{t.sync.yourCode}</span>
      <code className={styles.code}>{formatSyncCode(code)}</code>
      <p className={styles.hint}>{t.sync.codeHint}</p>
      <div className={styles.actions}>
        <Button icon="link" variant="primary" onClick={() => void copy(syncLink(code))}>
          {t.sync.copyLink}
        </Button>
        <Button icon="copy" onClick={() => void copy(formatSyncCode(code))}>
          {t.sync.copyCode}
        </Button>
        <Button
          icon="cloudOff"
          onClick={() => {
            useSync.getState().disable();
            useUi.getState().toast(t.sync.disabled);
          }}
        >
          {t.sync.disable}
        </Button>
      </div>
    </div>
  );
}
