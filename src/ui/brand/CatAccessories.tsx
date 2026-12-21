import { motion } from 'motion/react';
import type { CatScene } from './CookieCat';

/** Small brass-and-ivory props, mounted only for the corresponding empty state. */
export function CatAccessories({ scene, running, id }: { scene: CatScene; running: boolean; id: string }) {
  return <>
    <defs>
      <linearGradient id={`${id}-brass`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="var(--metal-light)" /><stop offset="0.3" stopColor="var(--champagne)" /><stop offset="0.6" stopColor="var(--metal-shade)" /><stop offset="0.82" stopColor="var(--metal-glint)" /><stop offset="1" stopColor="var(--metal-shade)" /></linearGradient>
    </defs>
    {scene === 'clock' && <motion.g data-cat-accessory="clock" style={{ originX: '418px', originY: '408px', transformBox: 'view-box' }}
      animate={running ? { rotate: [0, -8, 8, -5, 5, 0] } : { rotate: 0 }} transition={{ duration: 0.65, repeat: Infinity, repeatDelay: 3.5 }}>
      <circle cx="420" cy="338" r="16" fill="none" stroke={`url(#${id}-brass)`} strokeWidth="9" />
      <rect x="412" y="350" width="16" height="12" rx="4" fill="var(--metal-shade)" />
      <circle cx="420" cy="414" r="60" fill={`url(#${id}-brass)`} stroke="var(--metal-shade)" strokeWidth="3" />
      <circle cx="420" cy="414" r="49" fill="var(--ivory)" stroke="#b68c4d" strokeWidth="3" />
      {Array.from({ length: 12 }, (_, i) => <path key={i} d="M420 371v6" stroke="var(--leather)" strokeWidth="2.5" transform={`rotate(${i * 30} 420 414)`} />)}
      <motion.path d="M420 414v-31" stroke="var(--leather)" strokeWidth="4" strokeLinecap="round" style={{ originX: '420px', originY: '414px', transformBox: 'view-box' }} animate={{ rotate: running ? [0, 360] : 0 }} transition={{ duration: 60, repeat: Infinity, ease: 'linear' }} />
      <path d="M420 414l-18 -14" stroke="var(--leather)" strokeWidth="5" strokeLinecap="round" />
      <circle cx="420" cy="414" r="4" fill="var(--metal-shade)" />
    </motion.g>}
    {scene === 'search' && <motion.g data-cat-accessory="search" animate={running ? { x: [0, -22, 8, 0], y: [0, 6, -4, 0], rotate: [0, -6, 4, 0] } : { x: 0, y: 0, rotate: 0 }} transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }} style={{ originX: '380px', originY: '380px', transformBox: 'view-box' }}>
      <path d="M414 415l49 49" stroke="var(--leather)" strokeWidth="24" strokeLinecap="round" />
      <circle cx="380" cy="380" r="54" fill="#fff5de55" stroke={`url(#${id}-brass)`} strokeWidth="13" />
      <path d="M350 360q15 -20 36 -15" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity="0.8" />
    </motion.g>}
    {scene === 'tag' && <motion.g data-cat-accessory="tag" style={{ originX: '380px', originY: '115px', transformBox: 'view-box' }} animate={running ? { rotate: [-7, 9, -7] } : { rotate: 0 }} transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}>
      <path d="M380 115l38 57" stroke="#8b6441" strokeWidth="4" />
      <path d="M405 160l44 -6 33 49 -46 34 -35 -42z" fill="var(--ivory)" stroke={`url(#${id}-brass)`} strokeWidth="5" />
      <circle cx="416" cy="174" r="5" fill="#8b6441" /><path d="M425 194l22 10m-15 -1 13 6" stroke="#9c784e" strokeWidth="3" strokeLinecap="round" />
    </motion.g>}
    {scene === 'sleep' && <g fill="var(--metal-shade)" fontFamily="Georgia, serif" fontWeight="700">
      {[0, 1, 2].map(i => <motion.g key={i} initial={false} animate={running ? { opacity: [0, 1, 0], y: [15, -5, -20] } : { opacity: 0.7, y: 0 }} transition={{ duration: 3, repeat: Infinity, delay: i * 0.8 }}><text x={405 + i * 25} y={82 - i * 26} fontSize={30 + i * 8}>z</text></motion.g>)}
    </g>}
    {scene === 'clean' && <g fill={`url(#${id}-brass)`}>
      {[[65, 160], [450, 155], [465, 425], [65, 425]].map(([x = 0, y = 0], i) => <motion.path key={i} d={`M${x} ${y - 19}Q${x + 3} ${y - 3} ${x + 19} ${y}Q${x + 3} ${y + 3} ${x} ${y + 19}Q${x - 3} ${y + 3} ${x - 19} ${y}Q${x - 3} ${y - 3} ${x} ${y - 19}`} style={{ originX: `${x}px`, originY: `${y}px`, transformBox: 'view-box' }} animate={running ? { scale: [0.4, 1, 0.4], opacity: [0.3, 1, 0.3] } : { scale: 1, opacity: 0.8 }} transition={{ duration: 2, repeat: Infinity, delay: i * 0.6 }} />)}
    </g>}
  </>;
}
