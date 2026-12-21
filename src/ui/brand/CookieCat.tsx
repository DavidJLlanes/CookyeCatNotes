import { usePet } from '@/features/pet/petStore';
import { motion, useAnimationControls, useInView } from 'motion/react';
import { useEffect, useId, useRef, useState } from 'react';
import { feedback } from '@/features/sound/feedback';
import { useReducedEffects } from '@/ui/useReducedEffects';
import cat from './art/cat.webp';
// Closed-eye art ships only as the strip the eyelid mask reveals (viewBox x112–400, y218–326).
import asleep from './art/cat-sleep.webp';
import delighted from './art/cat-happy.webp';
import { CatAccessories } from './CatAccessories';

export type CatScene = 'idle' | 'sleep' | 'search' | 'clock' | 'clean' | 'tag';
interface CookieCatProps {
  size?: number;
  scene?: CatScene;
  interactive?: boolean;
  float?: boolean;
}

/** The approved portrait, with independently articulated ears and eyelid overlays. */
export function CookieCat(props: CookieCatProps) {
  const quiet = usePet((s) => s.quiet);
  const size = props.size ?? 120;
  if (quiet) return <div aria-hidden style={{ width: size, height: size }} />;
  return <Portrait {...props} />;
}

function Portrait({ size = 120, scene = 'idle', interactive = true, float = true }: CookieCatProps) {
  const id = useId().replace(/:/g, '');
  const root = useRef<HTMLDivElement>(null);
  const inView = useInView(root);
  const reduced = useReducedEffects();
  const [visible, setVisible] = useState(!document.hidden);
  const [happy, setHappy] = useState(false);
  const eyes = useAnimationControls();
  const leftEar = useAnimationControls();
  const rightEar = useAnimationControls();
  const body = useAnimationControls();
  const busy = useRef(false);
  const alive = useRef(true);
  const happyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const running = inView && visible && !reduced;
  const cheerful = happy || scene === 'clean';
  const closed = cheerful || scene === 'sleep';
  const closedRef = useRef(closed);
  closedRef.current = closed;

  useEffect(() => {
    alive.current = true;
    const update = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', update);
    return () => {
      alive.current = false;
      clearTimeout(happyTimer.current);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    if (!running) {
      eyes.set({ opacity: 0 }); leftEar.set({ rotate: 0 }); rightEar.set({ rotate: 0 }); body.set({ y: 0, scaleX: 1, scaleY: 1 });
      return;
    }
    const loop = () => {
      timer = setTimeout(async () => {
        if (cancelled) return;
        if (!busy.current) {
          const random = Math.random();
          if (random < 0.65 && !closedRef.current) {
            await eyes.start({ opacity: [0, 1, 1, 0], transition: { duration: 0.24, times: [0, 0.35, 0.6, 1] } });
            if (!cancelled && Math.random() < 0.3) await eyes.start({ opacity: [0, 1, 0], transition: { duration: 0.2 } });
          } else {
            const ear = random < 0.82 ? leftEar : rightEar;
            const sign = random < 0.82 ? -1 : 1;
            await ear.start({ rotate: [0, sign * 6, 0, sign * 3, 0], transition: { duration: 0.5 } });
          }
        }
        if (!cancelled) loop();
      }, 1800 + Math.random() * 2600);
    };
    loop();
    return () => { cancelled = true; clearTimeout(timer); eyes.stop(); leftEar.stop(); rightEar.stop(); body.stop(); };
  }, [running, eyes, leftEar, rightEar, body]);

  const onTap = async () => {
    if (!interactive || busy.current) return;
    busy.current = true;
    feedback('purr');
    setHappy(true);
    clearTimeout(happyTimer.current);
    // Schedule before awaiting Motion so interrupted animations cannot leave a stuck expression.
    happyTimer.current = setTimeout(() => { if (alive.current) setHappy(false); busy.current = false; }, 1300);
    if (running) {
      void leftEar.start({ rotate: [0, -6, 0], transition: { duration: 0.45 } });
      void rightEar.start({ rotate: [0, 6, 0], transition: { duration: 0.45 } });
      await body.start({ y: [0, -26, 0], scaleY: [1, 1.06, 0.94, 1], scaleX: [1, 0.96, 1.06, 1], transition: { duration: 0.6, ease: 'easeOut' } });
    }
  };

  return (
    <motion.div ref={root} role={interactive ? 'button' : undefined} tabIndex={interactive ? 0 : undefined}
      aria-label={interactive ? 'Acariciar a CookyeCat' : undefined}
      data-cat-scene={scene} data-cat-happy={happy || undefined}
      onKeyDown={(e) => { if (interactive && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); void onTap(); } }}
      onClick={() => void onTap()}
      style={{ width: size, height: size, display: 'inline-block', cursor: interactive ? 'pointer' : undefined }}
      animate={float && running ? { y: [0, -8, 0] } : { y: 0 }}
      transition={float && running ? { duration: 4.2, repeat: Infinity, ease: 'easeInOut' } : { duration: 0 }}
      whileTap={interactive && !reduced ? { scale: 0.94 } : undefined}>
      <motion.svg viewBox="0 0 512 512" width={size} height={size} animate={body} style={{ originY: 1, overflow: 'visible' }} aria-hidden="true">
        <defs>
          {/* Ears overlap the fixed face below their pivot, preventing cracks during rotation. */}
          <clipPath id={`${id}-left`}><path d="M0 0H224V105L66 221H0Z" /></clipPath>
          <clipPath id={`${id}-right`}><path d="M288 0H512V221H446L288 105Z" /></clipPath>
          <mask id={`${id}-face`} maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">
            <rect width="512" height="512" fill="white" />
            <path d="M0 0H218V94L66 204H0Z M294 0H512V204H446L294 94Z" fill="black" />
          </mask>
          <filter id={`${id}-soft`}><feGaussianBlur stdDeviation="3" /></filter>
          <mask id={`${id}-lids`} maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">
            <g fill="white" filter={`url(#${id}-soft)`}><ellipse cx="176" cy="272" rx="48" ry="40" /><ellipse cx="337" cy="272" rx="48" ry="40" /></g>
          </mask>
        </defs>
        <motion.g animate={leftEar} style={{ originX: '119px', originY: '163px', transformBox: 'view-box' }}>
          <image href={cat} width="512" height="468" y="22" clipPath={`url(#${id}-left)`} />
        </motion.g>
        <motion.g animate={rightEar} style={{ originX: '393px', originY: '163px', transformBox: 'view-box' }}>
          <image href={cat} width="512" height="468" y="22" clipPath={`url(#${id}-right)`} />
        </motion.g>
        <image href={cat} width="512" height="468" y="22" mask={`url(#${id}-face)`} />
        <motion.g animate={eyes} initial={{ opacity: 0 }} mask={`url(#${id}-lids)`}>
          <image href={asleep} x="112" y="218" width="288" height="108" />
        </motion.g>
        {closed && <image href={cheerful ? delighted : asleep} x="112" y="218" width="288" height="108" mask={`url(#${id}-lids)`} />}
        <CatAccessories scene={scene} running={running} id={id} />
      </motion.svg>
    </motion.div>
  );
}
