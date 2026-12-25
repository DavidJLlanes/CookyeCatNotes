import { AnimatePresence, motion, useAnimationControls } from 'motion/react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { verifyPasskey, platformAuthAvailable } from '@/features/privacy/passkey';
import { usePrivacy } from '@/features/privacy/privacyStore';
import { useUi } from '@/features/shell/uiStore';
import { feedback } from '@/features/sound/feedback';
import { useFont } from '@/features/theme/fonts';
import { fmt, t } from '@/i18n';
import { CookieCat } from '@/ui/brand/CookieCat';
import { Icon } from '@/ui/icons/Icon';
import { spring } from '@/ui/motion';
import { resolveStart, useLock } from './lockStore';
import { AuthFailure, probeDetail, probeProblem, resumeSession, type AuthError } from './serverAuth';
import { cancelChange, change, create, isChanging, isServerConfigured, remove, unlock, verifyCurrent } from './authFlow';
import { syncAdapter } from '@/data';
import { eraseDevice } from './password';
import styles from './LockScreen.module.css';

/**
 * The password unlocks the sync code, and so every note: with a copy of the
 * server's data, a short one falls to a GPU in minutes. Older, shorter
 * passwords still open; the app asks to change them.
 */
const MIN_LENGTH = 12;
const MAX_TRIES = 5;
const COOLDOWN_S = 30;

/** What to run on the VPS for each kind of server problem. */
const SERVER_FIX = {
  down: 'sudo systemctl restart cookyecat-push',
  old: 'curl -fsSL https://raw.githubusercontent.com/DavidJLlanes/CookyeCatNotes/main/server/install.sh | sudo bash',
  route: 'curl -fsSL https://raw.githubusercontent.com/DavidJLlanes/CookyeCatNotes/main/scripts/vps/nginx-route.sh | sudo bash',
} as const;

/** Full-screen password gate in the app's own style: glass card, the cat, springy feedback. */
export function LockScreen() {
  const font = useFont('lock');
  const mode = useLock((s) => s.mode);
  const cancellable = useLock((s) => s.cancellable);
  const notice = useLock((s) => s.notice);
  const setup = mode === 'setup';
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [reveal, setReveal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tries, setTries] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [forgot, setForgot] = useState(false);
  /** Changes on this device the server doesn't have yet: erasing would lose them. */
  const [unsynced, setUnsynced] = useState(0);
  useEffect(() => {
    if (forgot) void syncAdapter.pendingCount().then(setUnsynced, () => setUnsynced(0));
  }, [forgot]);
  const [eraseArmed, setEraseArmed] = useState(false);
  const [happy, setHappy] = useState(false);
  const [bio, setBio] = useState(false);
  const shake = useAnimationControls();
  const inputRef = useRef<HTMLInputElement>(null);
  const credentialId = usePrivacy((s) => s.credentialId);

  useEffect(() => {
    setPw('');
    setPw2('');
    setError(null);
    setForgot(false);
    requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
  }, [mode]);

  useEffect(() => {
    if (mode !== 'locked' || !credentialId) return setBio(false);
    void platformAuthAvailable().then(setBio);
  }, [mode, credentialId]);

  // «No llego al servidor»: keep trying by itself (a restart after an update
  // takes a few seconds), and at once when the connection comes back.
  const [problem, setProblem] = useState(probeProblem());
  useEffect(() => {
    if (mode !== 'offline' && mode !== 'lost') return;
    setProblem(probeProblem());
    const retry = (): void => {
      const m = useLock.getState().mode;
      if (document.visibilityState !== 'visible' || (m !== 'offline' && m !== 'lost')) return;
      resolveStart();
      setTimeout(() => setProblem(probeProblem()), 9000);
    };
    const id = setInterval(retry, 30_000);
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', retry);
    return () => {
      clearInterval(id);
      window.removeEventListener('online', retry);
      document.removeEventListener('visibilitychange', retry);
    };
  }, [mode]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const fail = (message: string): void => {
    setError(message);
    feedback('soft');
    if ('vibrate' in navigator) navigator.vibrate([12, 40, 12]);
    void shake.start({ x: [0, -14, 12, -8, 6, -3, 0], transition: { duration: 0.45 } });
  };

  const succeed = (after: () => void): void => {
    setHappy(true);
    feedback('chime');
    setTimeout(after, 380);
  };

  const explain = (reason: AuthError): void => {
    if (reason === 'wrong') {
      const n = tries + 1;
      setTries(n);
      if (n >= MAX_TRIES) {
        setTries(0);
        setCooldown(COOLDOWN_S);
      }
      setPw('');
      return fail(t.lock.wrong);
    }
    if (reason === 'offline') return fail(t.lock.offline);
    if (reason === 'needs-server') return fail(t.lock.needsServer);
    if (reason === 'conflict') {
      fail(t.lock.conflict);
      return useLock.getState().go('locked');
    }
    setCooldown(reason.wait);
    fail(fmt(t.lock.wait, { s: reason.wait }));
  };

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (busy || cooldown > 0) return;
    if (setup) {
      if (pw.length < MIN_LENGTH) return fail(t.lock.tooShort);
      if (pw !== pw2) return fail(t.lock.mismatch);
    }
    setBusy(true);
    try {
      if (setup) {
        await (isChanging() ? change(pw) : create(pw));
        return succeed(() => {
          useLock.getState().go('open');
          useUi.getState().toast(t.lock.saved);
        });
      }
      if (mode === 'change') {
        await verifyCurrent(pw);
        feedback('pick');
        return useLock.getState().go('setup', true);
      }
      if (mode === 'remove') {
        await remove(pw);
        return succeed(() => {
          useLock.getState().go('open');
          useUi.getState().toast(t.lock.removed);
        });
      }
      await unlock(pw);
      setTries(0);
      // A password from before the 12-character minimum: suggest changing it
      // with a notice that can be dismissed («Cambiar» opens the usual flow).
      const weak = pw.length < MIN_LENGTH;
      succeed(() => {
        useLock.getState().go('open');
        if (weak)
          useUi.getState().toast(t.lock.weak, { label: t.lock.changeNow, run: () => useLock.getState().go('change', true) }, 15_000);
      });
    } catch (err) {
      if (err instanceof AuthFailure) explain(err.reason);
      else {
        console.error('[lock]', err);
        fail(t.lock.offline);
      }
    } finally {
      setBusy(false);
    }
  };

  const useBiometric = async (): Promise<void> => {
    if (!credentialId) return;
    if (await verifyPasskey(credentialId)) {
      // Signed back in to the server with the session kept when it was locked.
      resumeSession();
      succeed(() => useLock.getState().go('open'));
    } else fail(t.privacy.failed);
  };

  if (mode === 'checking') {
    return (
      <motion.div className={styles.screen} data-font={font} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.25 } }}>
        <div className={styles.checking} aria-live="polite">
          <CookieCat size={92} interactive={false} />
          <span>{t.lock.checking}</span>
        </div>
      </motion.div>
    );
  }

  if (mode === 'offline' || mode === 'lost') {
    const lost = mode === 'lost';
    return (
      <motion.div className={styles.screen} data-font={font} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.25 } }}>
        <motion.div
          className={styles.card}
          initial={{ y: 30, scale: 0.94, opacity: 0 }}
          animate={{ y: 0, scale: 1, opacity: 1 }}
          transition={{ ...spring.bouncy, delay: 0.05 }}
        >
          <div className={styles.cat}>
            <CookieCat size={92} scene="sleep" interactive={false} />
          </div>
          <h1 className={styles.title}>{lost ? t.lock.lostTitle : t.lock.offlineTitle}</h1>
          <p className={styles.subtitle}>{lost ? t.lock.lostText : t.lock.unreachable[problem ?? 'network']}</p>
          {!lost && problem && problem !== 'network' && (
            <div className={styles.fix}>
              <span>{t.lock.fixOnServer}</span>
              <code>{SERVER_FIX[problem]}</code>
            </div>
          )}
          {!lost && probeDetail() && <p className={styles.detail}>{fmt(t.lock.serverSaid, { d: probeDetail() })}</p>}
          <motion.button
            type="button"
            className={styles.submit}
            whileTap={{ scale: 0.96 }}
            transition={spring.snappy}
            onClick={() => {
              useLock.getState().go('checking');
              resolveStart();
            }}
          >
            {t.lock.retry}
          </motion.button>
          <button type="button" className={styles.link} onClick={() => useLock.getState().go('setup')}>
            {lost ? t.lock.lostStartOver : t.lock.localOnly}
          </button>
        </motion.div>
      </motion.div>
    );
  }

  const title =
    mode === 'locked' ? t.lock.lockedTitle : setup ? t.lock.setupTitle : mode === 'remove' ? t.lock.removeTitle : t.lock.changeTitle;
  const action = setup ? t.lock.save : mode === 'remove' ? t.lock.remove : t.lock.unlock;

  return (
    <motion.div
      className={styles.screen}
      data-font={font}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.04, filter: 'blur(10px)', transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] } }}
    >
      <motion.form
        className={styles.card}
        onSubmit={(e) => void submit(e)}
        initial={{ y: 30, scale: 0.94, opacity: 0 }}
        animate={{ y: 0, scale: 1, opacity: 1 }}
        transition={{ ...spring.bouncy, delay: 0.05 }}
      >
        <motion.div className={styles.cat} animate={happy ? { y: [0, -18, 0], rotate: [0, -8, 0] } : {}} transition={{ duration: 0.4 }}>
          <CookieCat size={92} scene={mode === 'locked' && !happy ? 'sleep' : 'idle'} interactive={false} />
          <motion.span
            className={styles.lockBadge}
            animate={{ rotate: happy ? -20 : 0, y: happy ? -4 : 0 }}
            transition={spring.jelly}
          >
            <Icon name={happy ? 'lockOpen' : 'lock'} size={16} strokeWidth={2.4} />
          </motion.span>
        </motion.div>

        <h1 className={styles.title}>{title}</h1>
        <p className={styles.subtitle}>{setup ? (!cancellable && isServerConfigured() === false ? t.lock.setupFirstText : t.lock.setupText) : notice === 'migrate' ? t.lock.migrateText : notice === 'sync' ? t.lock.syncText : notice === 'changed' ? t.lock.changedText : t.lock.welcome}</p>

        <motion.div className={styles.fields} animate={shake}>
          <label className={styles.field} data-error={error ? '' : undefined}>
            <Icon name="lock" size={18} className={styles.fieldIcon} />
            <span className="visually-hidden">{setup ? t.lock.newPassword : t.lock.password}</span>
            <input
              ref={inputRef}
              type={reveal ? 'text' : 'password'}
              value={pw}
              autoComplete={setup ? 'new-password' : 'current-password'}
              placeholder={setup ? t.lock.newPassword : t.lock.password}
              disabled={cooldown > 0}
              onChange={(e) => {
                setPw(e.target.value);
                setError(null);
              }}
            />
            <button
              type="button"
              className={styles.eye}
              aria-label={reveal ? t.lock.hide : t.lock.show}
              onClick={() => {
                setReveal((r) => !r);
                inputRef.current?.focus();
              }}
            >
              <Icon name={reveal ? 'eyeOff' : 'eye'} size={19} />
            </button>
          </label>
          <AnimatePresence initial={false}>
            {setup && (
              <motion.label
                className={styles.field}
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 54, opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={spring.smooth}
              >
                <Icon name="check" size={18} className={styles.fieldIcon} />
                <span className="visually-hidden">{t.lock.repeat}</span>
                <input
                  type={reveal ? 'text' : 'password'}
                  value={pw2}
                  autoComplete="new-password"
                  placeholder={t.lock.repeat}
                  onChange={(e) => {
                    setPw2(e.target.value);
                    setError(null);
                  }}
                />
              </motion.label>
            )}
          </AnimatePresence>
        </motion.div>

        <div className={styles.message} aria-live="polite">
          <AnimatePresence mode="wait">
            {(error || cooldown > 0) && (
              <motion.span key={cooldown > 0 ? 'wait' : error} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                {cooldown > 0 ? fmt(t.lock.wait, { s: cooldown }) : error}
              </motion.span>
            )}
          </AnimatePresence>
        </div>

        <motion.button
          type="submit"
          className={styles.submit}
          disabled={busy || cooldown > 0 || !pw}
          whileTap={{ scale: 0.96 }}
          transition={spring.snappy}
        >
          <span>{action}</span>
          {busy ? (
            <motion.span key="busy" className={styles.icon} animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 0.8, ease: 'linear' }}>
              <Icon name="sync" size={19} strokeWidth={2.4} />
            </motion.span>
          ) : (
            <motion.span key="go" className={styles.icon} animate={{ x: [0, 3, 0] }} transition={{ duration: 1.6, repeat: Infinity }}>
              <Icon name="arrowRight" size={19} strokeWidth={2.4} />
            </motion.span>
          )}
        </motion.button>

        {bio && (
          <button type="button" className={styles.secondary} onClick={() => void useBiometric()}>
            <Icon name="faceId" size={19} /> {t.lock.biometric}
          </button>
        )}

        {cancellable && (
          <button
            type="button"
            className={styles.secondary}
            onClick={() => {
              cancelChange();
              useLock.getState().go('open');
            }}
          >
            {t.lock.cancel}
          </button>
        )}

        {mode === 'locked' && (
          <div className={styles.forgot}>
            <button type="button" className={styles.link} onClick={() => setForgot((f) => !f)}>
              {t.lock.forgot}
            </button>
            <AnimatePresence initial={false}>
              {forgot && (
                <motion.div
                  className={styles.forgotBody}
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={spring.smooth}
                >
                  <p>{t.lock.forgotText}</p>
                  {unsynced > 0 && <p role="alert">{fmt(t.lock.unsynced, { n: unsynced })}</p>}
                  <button
                    type="button"
                    className={styles.danger}
                    data-armed={eraseArmed || undefined}
                    onClick={() => {
                      if (!eraseArmed) {
                        setEraseArmed(true);
                        feedback('toggle');
                        setTimeout(() => setEraseArmed(false), 4000);
                      } else void eraseDevice();
                    }}
                  >
                    <Icon name="trash" size={17} /> {eraseArmed ? t.lock.eraseConfirm : t.lock.erase}
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </motion.form>
    </motion.div>
  );
}
