import { useId } from 'react';
import { pad } from './calendarModel';
import css from './PocketWatch.module.css';

export function PocketWatch({ time }: { time: string }) {
  const brass = useId();
  if (!time) return null;
  const h = Number(time.slice(0,2)), m = Number(time.slice(3,5));
  return <figure className={css.watch}>
    <svg viewBox="0 0 124 146" role="img" aria-label={'Reloj de bolsillo · ' + time}>
      <defs>
        <linearGradient id={brass} x2=".8" y2="1">
          {['#6f3a12','#fff5bf','#ad7229','#f7dc91','#71411c','#d7a348'].map((color,i) =>
            <stop key={color} offset={i / 5} stopColor={color}/>)}
        </linearGradient>
      </defs>
      <g stroke="#583315" fill={'url(#' + brass + ')'}>
        <circle cx="62" cy="12" r="9" strokeWidth="4" fill="none" stroke={'url(#' + brass + ')'}/>
        <rect x="54" y="13" width="16" height="13" rx="4"/>
        <circle cx="62" cy="83" r="60"/>
        <circle cx="62" cy="83" r="53" fill="#fff2d6" strokeWidth="2"/>
      </g>
      <g transform="translate(62 83)" fill="#372013">
        {Array.from({ length: 60 }, (_,i) => <path key={i} transform={'rotate(' + i*6 + ')'}
          stroke="currentColor" strokeWidth={i%5 ? .6 : 1.5} d={i%5 ? 'M0 -50v2' : 'M0 -50v5'} />)}
        {['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'].map((v,i) =>
          <text key={v} x={38*Math.sin(i*Math.PI/6)} y={4-38*Math.cos(i*Math.PI/6)}
            textAnchor="middle" fontFamily="Georgia,serif" fontSize="11">{v}</text>)}
        <path transform={'rotate(' + (30*h+.5*m) + ')'} d="M0 -29L3 -18 1.4 7H-1.4L-3 -18Z"/>
        <path transform={'rotate(' + 6*m + ')'} fill="#812638" d="M0 -44L1.7 -28 1 9H-1L-1.7 -28Z"/>
        <circle r="3.5" fill={'url(#' + brass + ')'} stroke="#44230c"/>
      </g>
    </svg>
    <figcaption>{pad(h)}:{pad(m)}</figcaption>
  </figure>;
}
