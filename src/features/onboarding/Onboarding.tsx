import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useNotes } from '@/features/notes/notesStore';
import { useSettings } from '@/features/settings/settingsStore';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { CookieCat } from '@/ui/brand/CookieCat';
import { Button } from '@/ui/Controls';
import { Icon } from '@/ui/icons/Icon';
import { spring } from '@/ui/motion';
import { useMediaQuery } from '@/ui/useMediaQuery';
import { Sheet, SheetActions } from '@/ui/Sheet';
import styles from './Onboarding.module.css';

type StepKey = keyof typeof t.onboarding.steps;
const TOUCH_STEPS: StepKey[] = ['swipe', 'hold', 'pinch', 'notebook'];
const DESK_STEPS: StepKey[] = ['drag', 'keys', 'notebook'];

/** Shows after the splash has gone, so the first impression is the board. */
const SHOW_AFTER_MS = 1600;

/** First-run tour: the cat demonstrates the three gestures on tiny animated cards. */
export function Onboarding() {
  const onboarded = useSettings((s) => s.onboarded);
  const hydrated = useNotes((s) => s.hydrated);
  const [ready, setReady] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (!hydrated || onboarded) return;
    const id = setTimeout(() => setReady(true), SHOW_AFTER_MS);
    return () => clearTimeout(id);
  }, [hydrated, onboarded]);

  const finish = (): void => {
    useSettings.getState().set('onboarded', true);
  };
  // A computer has no swipe or pinch: it gets the mouse and the keyboard instead.
  const touch = useMediaQuery('(pointer: coarse)');
  const steps = touch ? TOUCH_STEPS : DESK_STEPS;
  const key = steps[Math.min(step, steps.length - 1)]!;
  const last = step >= steps.length - 1;
  const current = t.onboarding.steps[key];

  return (
    <Sheet open={ready && !onboarded} onClose={() => useSettings.getState().set('onboarded', true)} title={t.onboarding.title} width={420}>
      <div className={styles.wrap}>
        <div className={styles.stage}>
          <div className={styles.cat}>
            <CookieCat size={64} interactive={false} />
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={step}
              className={styles.demo}
              initial={{ opacity: 0, x: 40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -40 }}
              transition={spring.smooth}
            >
              {key === 'swipe' && <SwipeDemo />}
              {(key === 'hold' || key === 'drag') && <MergeDemo />}
              {key === 'pinch' && <PinchDemo />}
              {key === 'keys' && <KeysDemo />}
              {key === 'notebook' && <NotebookDemo />}
            </motion.div>
          </AnimatePresence>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step}
            className={styles.copy}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
          >
            <h3>{current.title}</h3>
            <p>{current.text}</p>
          </motion.div>
        </AnimatePresence>

        <div className={styles.dots} aria-hidden="true">
          {steps.map((_, i) => (
            <motion.span key={i} animate={{ width: i === step ? 22 : 7, opacity: i === step ? 1 : 0.35 }} transition={spring.snappy} />
          ))}
        </div>

        <SheetActions>
          <Button variant="ghost" onClick={() => useSettings.getState().set('onboarded', true)}>
            {t.onboarding.skip}
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              if (last) finish();
              else {
                feedback('pick');
                setStep(step + 1);
              }
            }}
          >
            {last ? t.onboarding.start : t.onboarding.next}
          </Button>
        </SheetActions>
      </div>
    </Sheet>
  );
}

const loop = { repeat: Infinity, repeatDelay: 0.5 };

function MiniCard({ tone, lines = 3 }: { tone: string; lines?: number }) {
  return (
    <div className={styles.card} style={{ background: `var(--note-${tone})` }}>
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} style={{ width: `${88 - i * 18}%` }} />
      ))}
    </div>
  );
}

function SwipeDemo() {
  return (
    <div className={styles.swipe}>
      <div className={styles.revealRight}>
        <Icon name="archive" size={20} />
      </div>
      <div className={styles.revealLeft}>
        <Icon name="trash" size={20} />
      </div>
      <motion.div
        animate={{ x: [0, 0, 92, 92, 0, 0, -92, -92, 0] }}
        transition={{ duration: 3.6, times: [0, 0.08, 0.25, 0.35, 0.48, 0.56, 0.73, 0.83, 1], ease: 'easeInOut', ...loop }}
      >
        <MiniCard tone="butter" />
      </motion.div>
    </div>
  );
}

function MergeDemo() {
  return (
    <div className={styles.merge}>
      <motion.div
        className={styles.mergeTarget}
        animate={{ scale: [1, 1, 1.06, 1.06, 1] }}
        transition={{ duration: 3, times: [0, 0.45, 0.55, 0.85, 1], ...loop }}
      >
        <MiniCard tone="sky" lines={4} />
      </motion.div>
      <motion.div
        className={styles.mergeSource}
        animate={{ x: [0, 0, -96, -96, -96], y: [0, 0, -6, -6, -6], scale: [1, 1.08, 0.78, 0.3, 0.3], opacity: [1, 1, 1, 0, 0] }}
        transition={{ duration: 3, times: [0, 0.15, 0.5, 0.8, 1], ease: 'easeInOut', ...loop }}
      >
        <MiniCard tone="rose" lines={2} />
      </motion.div>
    </div>
  );
}

function PinchDemo() {
  return (
    <div className={styles.pinch}>
      <motion.div
        className={styles.pinchGrid}
        animate={{ gridTemplateColumns: ['1fr 1fr 1fr', '1fr 1fr 1fr', '1fr', '1fr', '1fr 1fr 1fr'] }}
        transition={{ duration: 3.4, times: [0, 0.3, 0.45, 0.8, 1], ...loop }}
      >
        {['butter', 'mint', 'lavender'].map((c) => (
          <div key={c} className={styles.pinchCell} style={{ background: `var(--note-${c})` }} />
        ))}
      </motion.div>
      {[-1, 1].map((d) => (
        <motion.span
          key={d}
          className={styles.finger}
          animate={{ x: [d * 18, d * 18, d * 70, d * 70, d * 18], opacity: [0, 1, 1, 0, 0] }}
          transition={{ duration: 3.4, times: [0, 0.1, 0.45, 0.6, 1], ease: 'easeInOut', ...loop }}
        />
      ))}
    </div>
  );
}

function KeysDemo() {
  return (
    <div className={styles.keys}>
      {['C', '/', 'Esc'].map((k, i) => (
        <motion.kbd
          key={k}
          className={styles.key}
          animate={{ y: [0, 0, 3, 0, 0], boxShadow: ['var(--key-up)', 'var(--key-up)', 'var(--key-down)', 'var(--key-up)', 'var(--key-up)'] }}
          transition={{ duration: 2.4, times: [0, 0.1 + i * 0.25, 0.16 + i * 0.25, 0.24 + i * 0.25, 1], ...loop }}
        >
          {k}
        </motion.kbd>
      ))}
    </div>
  );
}

function NotebookDemo() {
  return (
    <div className={styles.book}>
      <div className={styles.bookCover}>
        <div className={styles.bookPage}>
          <motion.div
            className={styles.bookLines}
            animate={{ opacity: [1, 1, 0, 0, 1], x: [0, 0, -14, 14, 0] }}
            transition={{ duration: 3.6, times: [0, 0.4, 0.5, 0.6, 0.7], ease: 'easeInOut', ...loop }}
          >
            <span />
            <span />
            <span />
          </motion.div>
        </div>
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className={styles.bookTab}
            style={{ top: 14 + i * 26 }}
            animate={{ x: i === 1 ? [0, 0, 6, 6, 0] : 0 }}
            transition={{ duration: 3.6, times: [0, 0.4, 0.5, 0.9, 1], ...loop }}
          />
        ))}
      </div>
    </div>
  );
}
