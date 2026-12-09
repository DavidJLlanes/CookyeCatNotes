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
 * happily when tapped. An illustration of David's ginger-and-white exotic
 * shorthair; same artwork as the app icon (cookie-cat.svg).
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
          <linearGradient id={id('fur')} x1="256" y1="120" x2="256" y2="460" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#FFFFFF" />
            <stop offset="1" stopColor="#F1E4D8" />
          </linearGradient>
          <linearGradient id={id('ginger')} x1="150" y1="100" x2="360" y2="360" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#F4A75A" />
            <stop offset="0.6" stopColor="#E3893A" />
            <stop offset="1" stopColor="#C96E26" />
          </linearGradient>
          <radialGradient id={id('iris')} cx="0.45" cy="0.38" r="0.62">
            <stop offset="0" stopColor="#FFD57A" />
            <stop offset="0.55" stopColor="#F0A43A" />
            <stop offset="1" stopColor="#B96A1C" />
          </radialGradient>
          <radialGradient id={id('shine')} cx="196" cy="190" r="200" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.55" />
            <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={id('rim')} cx="256" cy="270" r="215" gradientUnits="userSpaceOnUse">
            <stop offset="0.7" stopColor="#7A4A22" stopOpacity="0" />
            <stop offset="1" stopColor="#7A4A22" stopOpacity="0.22" />
          </radialGradient>
          <clipPath id={id('head')}>
            <ellipse cx="256" cy="290" rx="182" ry="160" />
          </clipPath>
          <filter id={id('drop')} x="-20%" y="-20%" width="140%" height="150%">
            <feDropShadow dx="0" dy="14" stdDeviation="14" floodColor="#7A3E10" floodOpacity="0.28" />
          </filter>
        </defs>

        <g filter={`url(#${id('drop')})`}>
          {/* Small, rounded ears set wide, like an exotic shorthair's */}
          <motion.g animate={leftEar} style={{ originX: '150px', originY: '200px', transformBox: 'view-box' }}>
            <path d="M100 222 L122 128 L204 168 Z" fill={`url(#${id('ginger')})`} stroke={`url(#${id('ginger')})`} strokeWidth="44" strokeLinejoin="round" />
            <path d="M128 196 L136 146 L180 170 Z" fill="#F6B9AE" stroke="#F6B9AE" strokeWidth="14" strokeLinejoin="round" />
            <path d="M140 190 l8 -20 M148 194 l12 -16" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity="0.9" />
          </motion.g>
          <motion.g animate={rightEar} style={{ originX: '362px', originY: '200px', transformBox: 'view-box' }}>
            <path d="M412 222 L390 128 L308 168 Z" fill={`url(#${id('ginger')})`} stroke={`url(#${id('ginger')})`} strokeWidth="44" strokeLinejoin="round" />
            <path d="M384 196 L376 146 L332 170 Z" fill="#F6B9AE" stroke="#F6B9AE" strokeWidth="14" strokeLinejoin="round" />
            <path d="M372 190 l-8 -20 M364 194 l-12 -16" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity="0.9" />
          </motion.g>
          <ellipse cx="256" cy="290" rx="182" ry="160" fill={`url(#${id('fur')})`} />
          <g clipPath={`url(#${id('head')})`}>
            {/* Ginger cap with the white blaze down the forehead */}
            <path
              fill={`url(#${id('ginger')})`}
              d="M40 120 H472 V352 C440 346 404 340 372 330 C346 322 326 306 312 286 C298 266 284 240 274 210 C268 190 264 176 256 168 C248 176 244 190 238 210 C228 240 214 266 200 286 C186 306 166 322 140 330 C108 340 72 346 40 352 Z"
            />
            <g fill="none" stroke="#C96E26" strokeWidth="9" strokeLinecap="round" opacity="0.55">
              <path d="M214 150 q-8 22 -2 44 M188 160 q-12 22 -8 46 M298 150 q8 22 2 44 M324 160 q12 22 8 46" />
            </g>
            <rect width="512" height="512" fill={`url(#${id('shine')})`} />
            <rect width="512" height="512" fill={`url(#${id('rim')})`} />
          </g>
        </g>

        {scene === 'sleep' && !happy ? (
          <g fill="none" stroke="#6A3812" strokeWidth="9" strokeLinecap="round">
            <path d="M162 292 q28 18 56 0" />
            <path d="M294 292 q28 18 56 0" />
          </g>
        ) : happy || scene === 'clean' ? (
          <g fill="none" stroke="#6A3812" strokeWidth="10" strokeLinecap="round">
            <path d="M164 296 q26 -30 52 0" />
            <path d="M296 296 q26 -30 52 0" />
          </g>
        ) : (
          <motion.g animate={eyes} style={{ originY: '286px', transformBox: 'view-box' }}>
            <circle cx="190" cy="286" r="38" fill="#6A3812" />
            <circle cx="322" cy="286" r="38" fill="#6A3812" />
            <circle cx="190" cy="286" r="34" fill={`url(#${id('iris')})`} />
            <circle cx="322" cy="286" r="34" fill={`url(#${id('iris')})`} />
            <ellipse cx="192" cy="289" rx="14" ry="20" fill="#1E1008" />
            <ellipse cx="320" cy="289" rx="14" ry="20" fill="#1E1008" />
            <circle cx="202" cy="274" r="9" fill="#fff" />
            <circle cx="332" cy="274" r="9" fill="#fff" />
            <circle cx="180" cy="300" r="4" fill="#fff" opacity="0.7" />
            <circle cx="312" cy="300" r="4" fill="#fff" opacity="0.7" />
          </motion.g>
        )}

        {/* Flat face: little nose high between the eyes, puffy muzzle */}
        <ellipse cx="232" cy="346" rx="28" ry="22" fill="#fff" />
        <ellipse cx="280" cy="346" rx="28" ry="22" fill="#fff" />
        <ellipse cx="256" cy="372" rx="22" ry="9" fill="#EBD9CC" opacity="0.6" />
        <path d="M242 316 q14 -6 28 0 q2 8 -14 16 q-16 -8 -14 -16z" fill="#EFA2A8" stroke="#D9878F" strokeWidth="3" strokeLinejoin="round" />
        <path d="M256 332 v12 M238 350 q9 8 18 -6 q9 14 18 6" fill="none" stroke="#9A6A55" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <g fill="#FF9FA8" opacity="0.4">
          <ellipse cx="150" cy="350" rx="24" ry="13" />
          <ellipse cx="362" cy="350" rx="24" ry="13" />
        </g>
        <g fill="#C9A898">
          <circle cx="222" cy="340" r="2.6" />
          <circle cx="214" cy="350" r="2.6" />
          <circle cx="226" cy="354" r="2.6" />
          <circle cx="290" cy="340" r="2.6" />
          <circle cx="298" cy="350" r="2.6" />
          <circle cx="286" cy="354" r="2.6" />
        </g>
        <path
          d="M200 344 q-56 -12 -114 -6 M202 354 q-56 0 -110 14 M312 344 q56 -12 114 -6 M310 354 q56 0 110 14"
          stroke="#D7C7BC"
          strokeWidth="3.5"
          strokeLinecap="round"
          fill="none"
        />
        <SceneProps scene={scene} />
      </motion.svg>
    </motion.div>
  );
}


function SceneProps({ scene }: { scene: CatScene }) {
  switch (scene) {
    case 'sleep':
      return (
        <g fill="#e3893a" fontFamily="Fraunces Variable, Georgia, serif" fontWeight="700">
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
          style={{ originX: '380px', originY: '380px', transformBox: 'view-box' }}
        >
          <line x1="410" y1="410" x2="470" y2="470" stroke="#6b4a2f" strokeWidth="26" strokeLinecap="round" />
          <circle cx="372" cy="372" r="62" fill="rgba(255,236,210,0.4)" stroke="#8a6040" strokeWidth="16" />
          <path d="M340 345 q14 -18 36 -16" stroke="#fff" strokeWidth="9" strokeLinecap="round" fill="none" opacity="0.8" />
        </motion.g>
      );
    case 'clock':
      return (
        <motion.g
          animate={{ rotate: [0, -10, 10, -10, 10, 0, 0, 0, 0] }}
          transition={{ duration: 2.4, repeat: Infinity }}
          style={{ originX: '420px', originY: '400px', transformBox: 'view-box' }}
        >
          <circle cx="388" cy="368" r="18" fill="#ffc58a" />
          <circle cx="452" cy="368" r="18" fill="#ffc58a" />
          <circle cx="420" cy="410" r="58" fill="#f0782f" />
          <circle cx="420" cy="410" r="44" fill="#fff" />
          <path d="M420 382 v30 l18 12" stroke="#8a3d12" strokeWidth="9" strokeLinecap="round" fill="none" />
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
              style={{ originX: `${x}px`, originY: `${y}px`, transformBox: 'view-box' }}
            />
          ))}
        </g>
      );
    case 'tag':
      return (
        <motion.g
          animate={{ rotate: [-8, 10, -8] }}
          transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
          style={{ originX: '362px', originY: '100px', transformBox: 'view-box' }}
        >
          <line x1="362" y1="100" x2="408" y2="170" stroke="#8a6040" strokeWidth="5" />
          <path d="M392 160 l58 -10 l34 50 l-46 38 l-40 -28 z" fill="#f0782f" />
          <circle cx="410" cy="172" r="7" fill="#fff" />
        </motion.g>
      );
    default:
      return null;
  }
}
