import type { WeatherKind } from './weather';
import styles from './Weather.module.css';

const CLOUD = 'M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.6 4.5 4.5 0 0 0 7 18.5Z';

function Sun({ cx = 12, cy = 12, r = 4, ray = 2.6, gap = 2.4 }) {
  const rays = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4;
    const from = r + gap;
    const to = from + ray;
    return `M${(cx + Math.cos(a) * from).toFixed(2)} ${(cy + Math.sin(a) * from).toFixed(2)}L${(cx + Math.cos(a) * to).toFixed(2)} ${(cy + Math.sin(a) * to).toFixed(2)}`;
  }).join('');
  return (
    <g className={styles.warm}>
      <circle cx={cx} cy={cy} r={r} className={styles.sunDisc} />
      <path d={rays} className={styles.rays} />
    </g>
  );
}

function Moon({ dx = 0, dy = 0, s = 1 }) {
  return (
    <path
      className={`${styles.warm} ${styles.moon}`}
      transform={`translate(${dx} ${dy}) scale(${s})`}
      d="M19.5 14.2A7.6 7.6 0 0 1 9.8 4.5a7.6 7.6 0 1 0 9.7 9.7Z"
    />
  );
}

/** Line icon in the app's stroke style: the sun or moon in the accent, clouds and rain in ink. */
export function WeatherIcon({ kind, isDay, size = 22 }: { kind: WeatherKind; isDay: boolean; size?: number }) {
  let body;
  switch (kind) {
    case 'clear':
      body = isDay ? <Sun /> : <Moon />;
      break;
    case 'partly':
      body = (
        <>
          {isDay ? <Sun cx={8.6} cy={8.4} r={3.1} ray={1.7} gap={1.9} /> : <Moon dx={-1.6} dy={-1.4} s={0.72} />}
          <path className={styles.cloudFill} transform="translate(3.2 2.6) scale(0.82)" d={CLOUD} />
        </>
      );
      break;
    case 'fog':
      body = (
        <>
          <path className={styles.cloudFill} transform="translate(0 -3.2)" d={CLOUD} />
          <path d="M5 18.6h14M7.5 21.6h9" />
        </>
      );
      break;
    case 'drizzle':
    case 'rain':
    case 'snow':
    case 'storm':
      body = (
        <>
          <path className={styles.cloudFill} transform="translate(0 -3.6)" d={CLOUD} />
          {kind === 'drizzle' && <path className={styles.drops} d="M8.5 18.6v.01M12 20.6v.01M15.5 18.6v.01" />}
          {kind === 'rain' && <path className={styles.drops} d="M8.6 18 7.6 20.6M12.4 18l-1 2.6M16.2 18l-1 2.6" />}
          {kind === 'snow' && <path className={styles.drops} d="M8.4 18.8v.01M12 21v.01M15.6 18.8v.01M10.2 21.4v.01M13.8 19v.01" />}
          {kind === 'storm' && <path className={`${styles.warm} ${styles.bolt}`} d="m12.6 15.6-2.4 3.6h3l-2 3.4" />}
        </>
      );
      break;
    default:
      body = <path className={styles.cloudFill} d={CLOUD} />;
  }
  return (
    <svg
      className={styles.icon}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {body}
    </svg>
  );
}
