import { motion, useAnimationControls } from 'motion/react';
import { useEffect, useId, useState } from 'react';
import { feedback } from '@/features/sound/feedback';

export type CatScene = 'idle' | 'sleep' | 'search' | 'clock' | 'clean' | 'tag';

interface CookieCatProps {
  size?: number;
  /** Little illustrated story for empty states. */
  scene?: CatScene;
  /** Reacts to taps with a happy hop. */
  interactive?: boolean;
  /** Gentle floating idle motion. */
  float?: boolean;
}

/**
 * The living mascot: blinks at random, flicks an ear now and then and hops
 * happily when tapped. Same artwork as the app icon (cookie-cat.svg).
 */
export function CookieCat({ size = 120, scene = 'idle', interactive = true, float = true }: CookieCatProps) {
  const raw = useId().replace(/:/g, '');
  const id = (name: string): string => `${raw}-${name}`;
  const eyes = useAnimationControls();
  const leftEar = useAnimationControls();
  const rightEar = useAnimationControls();
  const body = useAnimationControls();
  const [happy, setHappy] = useState(false);

  useEffect(() => {
    let alive = true;
    let t: ReturnType<typeof setTimeout>;
    const loop = (): void => {
      t = setTimeout(async () => {
        if (!alive) return;
        const r = Math.random();
        if (r < 0.65) {
          await eyes.start({ scaleY: [1, 0.08, 1], transition: { duration: 0.22, times: [0, 0.45, 1] } });
          if (Math.random() < 0.3) await eyes.start({ scaleY: [1, 0.08, 1], transition: { duration: 0.2 } });
        } else {
          const ear = r < 0.82 ? leftEar : rightEar;
          await ear.start({ rotate: [0, r < 0.82 ? -14 : 14, 0, r < 0.82 ? -8 : 8, 0], transition: { duration: 0.5 } });
        }
        loop();
      }, 1800 + Math.random() * 2600);
    };
    loop();
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [eyes, leftEar, rightEar]);

  const onTap = async (): Promise<void> => {
    if (!interactive) return;
    feedback('pop');
    setHappy(true);
    void leftEar.start({ rotate: [0, -16, 0], transition: { duration: 0.45 } });
    void rightEar.start({ rotate: [0, 16, 0], transition: { duration: 0.45 } });
    await body.start({ y: [0, -26, 0], scaleY: [1, 1.06, 0.94, 1], scaleX: [1, 0.96, 1.06, 1], transition: { duration: 0.6, ease: 'easeOut' } });
    setTimeout(() => setHappy(false), 700);
  };

  return (
    <motion.div
      style={{ width: size, height: size, display: 'inline-block', cursor: interactive ? 'pointer' : undefined }}
      animate={float ? { y: [0, -8, 0] } : undefined}
      transition={float ? { duration: 4.2, repeat: Infinity, ease: 'easeInOut' } : undefined}
      whileTap={interactive ? { scale: 0.94 } : undefined}
      onTap={() => void onTap()}
    >
      <motion.svg viewBox="0 0 512 512" width={size} height={size} animate={body} style={{ originY: 1, overflow: 'visible' }} aria-hidden="true">
        <defs>
          <linearGradient id={id('dough')} x1="120" y1="90" x2="390" y2="450" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#F7C277" />
            <stop offset="0.55" stopColor="#E39445" />
            <stop offset="1" stopColor="#B8652A" />
          </linearGradient>
          <radialGradient id={id('shine')} cx="200" cy="210" r="190" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#FFF3D6" stopOpacity="0.85" />
            <stop offset="0.45" stopColor="#FFE2B0" stopOpacity="0.25" />
            <stop offset="1" stopColor="#FFE2B0" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={id('rim')} cx="256" cy="250" r="235" gradientUnits="userSpaceOnUse">
            <stop offset="0.62" stopColor="#7A3C12" stopOpacity="0" />
            <stop offset="1" stopColor="#7A3C12" stopOpacity="0.35" />
          </radialGradient>
          <linearGradient id={id('chip')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#6E3F22" />
            <stop offset="1" stopColor="#3E2112" />
          </linearGradient>
          <clipPath id={id('head')}>
            <circle cx="256" cy="292" r="166" />
          </clipPath>
          <filter id={id('drop')} x="-20%" y="-20%" width="140%" height="150%">
            <feDropShadow dx="0" dy="14" stdDeviation="14" floodColor="#6B300A" floodOpacity="0.3" />
          </filter>
        </defs>

        <g filter={`url(#${id('drop')})`}>
          <motion.g animate={leftEar} style={{ originX: '183px', originY: '190px' }}>
            <path d="M128 214 L150 92 L238 158 Z" fill={`url(#${id('dough')})`} stroke={`url(#${id('dough')})`} strokeWidth="34" strokeLinejoin="round" />
            <path d="M160 180 L168 128 L208 158 Z" fill="#F9D29A" opacity="0.75" />
          </motion.g>
          <motion.g animate={rightEar} style={{ originX: '329px', originY: '190px' }}>
            <path d="M384 214 L362 92 L274 158 Z" fill={`url(#${id('dough')})`} stroke={`url(#${id('dough')})`} strokeWidth="34" strokeLinejoin="round" />
            <path d="M352 180 L344 128 L304 158 Z" fill="#F9D29A" opacity="0.75" />
          </motion.g>
          <circle cx="256" cy="292" r="166" fill={`url(#${id('dough')})`} />
          <g clipPath={`url(#${id('head')})`}>
            <rect width="512" height="512" fill={`url(#${id('shine')})`} />
            <rect width="512" height="512" fill={`url(#${id('rim')})`} />
          </g>
        </g>

        <g fill={`url(#${id('chip')})`}>
          <path d="M244 196c8-8 22-6 25 4s-5 18-15 18-16-12-10-22z" />
          <path d="M150 262c6-6 18-4 20 4s-5 13-13 12-12-9-7-16z" />
          <path d="M346 258c8-5 19 0 19 9s-9 14-17 11-9-15-2-20z" />
          <path d="M190 378c6-12 24-12 30-2s-2 24-16 24-20-10-14-22z" />
          <path d="M306 384c10-8 26-4 28 8s-10 20-22 18-14-18-6-26z" />
          <path d="M250 412c6-6 18-4 20 4s-6 14-14 13-12-10-6-17z" />
        </g>

        {scene === 'sleep' && !happy ? (
          <g fill="none" stroke="#4A2614" strokeWidth="10" strokeLinecap="round">
            <path d="M198 292 q16 14 32 0" />
            <path d="M282 292 q16 14 32 0" />
          </g>
        ) : happy || scene === 'clean' ? (
          <g fill="none" stroke="#4A2614" strokeWidth="11" strokeLinecap="round">
            <path d="M196 300 q18 -20 36 0" />
            <path d="M280 300 q18 -20 36 0" />
          </g>
        ) : (
          <motion.g animate={eyes} style={{ originY: '294px' }}>
            <ellipse cx="214" cy="294" rx="15" ry="19" fill="#3A1D0E" />
            <ellipse cx="298" cy="294" rx="15" ry="19" fill="#3A1D0E" />
            <circle cx="219" cy="287" r="5.5" fill="#fff" />
            <circle cx="303" cy="287" r="5.5" fill="#fff" />
          </motion.g>
        )}
        <path d="M244 326 h24 l-12 12 z" fill="#F07A88" stroke="#F07A88" strokeWidth="6" strokeLinejoin="round" />
        <path d="M238 346 q9 12 18 0 q9 12 18 0" fill="none" stroke="#4A2614" strokeWidth="9" strokeLinecap="round" />
        <g fill="#FF8FA0" opacity="0.55">
          <ellipse cx="178" cy="336" rx="20" ry="12" />
          <ellipse cx="334" cy="336" rx="20" ry="12" />
        </g>
        <g stroke="#FFF1DC" strokeWidth="5" strokeLinecap="round" opacity="0.85">
          <path d="M140 318 l-42 -8" />
          <path d="M142 340 l-40 6" />
          <path d="M372 318 l42 -8" />
          <path d="M370 340 l40 6" />
        </g>
        <SceneProps scene={scene} />
      </motion.svg>
    </motion.div>
  );
}


function SceneProps({ scene }: { scene: CatScene }) {
  switch (scene) {
    case 'sleep':
      return (
        <g fill="#8d64f5" fontFamily="Fraunces Variable, Georgia, serif" fontWeight="700">
          {[0, 1, 2].map((i) => (
            <motion.text
              key={i}
              x={360 + i * 34}
              y={170 - i * 40}
              fontSize={44 + i * 14}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: [0, 1, 0], y: [20, -10, -30] }}
              transition={{ duration: 3, repeat: Infinity, delay: i * 0.8, ease: 'easeOut' }}
            >
              z
            </motion.text>
          ))}
        </g>
      );
    case 'search':
      return (
        <motion.g
          animate={{ x: [0, -30, 10, 0], y: [0, 10, -6, 0], rotate: [0, -8, 6, 0] }}
          transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
          style={{ originX: '380px', originY: '380px' }}
        >
          <line x1="410" y1="410" x2="470" y2="470" stroke="#6b4a2f" strokeWidth="26" strokeLinecap="round" />
          <circle cx="372" cy="372" r="62" fill="rgba(200,230,255,0.35)" stroke="#8a6040" strokeWidth="16" />
          <path d="M340 345 q14 -18 36 -16" stroke="#fff" strokeWidth="9" strokeLinecap="round" fill="none" opacity="0.8" />
        </motion.g>
      );
    case 'clock':
      return (
        <motion.g
          animate={{ rotate: [0, -10, 10, -10, 10, 0, 0, 0, 0] }}
          transition={{ duration: 2.4, repeat: Infinity }}
          style={{ originX: '420px', originY: '400px' }}
        >
          <circle cx="388" cy="368" r="18" fill="#c3a8ff" />
          <circle cx="452" cy="368" r="18" fill="#c3a8ff" />
          <circle cx="420" cy="410" r="58" fill="#8d64f5" />
          <circle cx="420" cy="410" r="44" fill="#fff" />
          <path d="M420 382 v30 l18 12" stroke="#4a2c8a" strokeWidth="9" strokeLinecap="round" fill="none" />
        </motion.g>
      );
    case 'clean':
      return (
        <g fill="#ffd27d">
          {(
            [
              [96, 160, 0],
              [420, 130, 0.6],
              [440, 420, 1.2],
              [70, 420, 1.8],
            ] as const
          ).map(([x, y, d]) => (
            <motion.path
              key={`${x}-${y}`}
              d={`M${x} ${y - 26} C${x + 4} ${y - 6} ${x + 6} ${y - 4} ${x + 26} ${y} C${x + 6} ${y + 4} ${x + 4} ${y + 6} ${x} ${y + 26} C${x - 4} ${y + 6} ${x - 6} ${y + 4} ${x - 26} ${y} C${x - 6} ${y - 4} ${x - 4} ${y - 6} ${x} ${y - 26}Z`}
              animate={{ scale: [0.3, 1, 0.3], opacity: [0.2, 1, 0.2] }}
              transition={{ duration: 2, repeat: Infinity, delay: d }}
              style={{ originX: `${x}px`, originY: `${y}px` }}
            />
          ))}
        </g>
      );
    case 'tag':
      return (
        <motion.g
          animate={{ rotate: [-8, 10, -8] }}
          transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
          style={{ originX: '362px', originY: '100px' }}
        >
          <line x1="362" y1="100" x2="408" y2="170" stroke="#8a6040" strokeWidth="5" />
          <path d="M392 160 l58 -10 l34 50 l-46 38 l-40 -28 z" fill="#4a9bf5" />
          <circle cx="410" cy="172" r="7" fill="#fff" />
        </motion.g>
      );
    default:
      return null;
  }
}
