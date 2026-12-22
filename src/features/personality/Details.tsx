import './Prints.module.css';
import { useId } from 'react';
import { reference, type Personality } from '@/core/personality';
import styles from './Details.module.css';

type Sheet = Personality & { pinned: boolean; id: string };

export function sheetAttributes(note: Personality) {
  return {
    'data-frame': note.frame || undefined,
    'data-torn': note.torn || undefined,
  };
}

function Postmark() {
  return (
    <span className={styles.postmark} aria-hidden="true">
      <span>POSTAL</span>
      <svg viewBox="0 0 84 54" width="84" height="54" fill="none" stroke="currentColor">
        <path fill="#f3deb1" stroke="#fff4d8" strokeWidth="4" strokeDasharray="2 2" d="M47 5h31v43H47z" />
        <path fill="#547669" d="M50 33V10h25v23z" />
        <circle cx="67" cy="16" r="4" fill="#ffdf92" />
        <path fill="#eddaa9" d="M50 31l9-13 6 8 4-4 6 9z" />
        <text x="62" y="43" fontSize="9" stroke="none" fill="#633627" textAnchor="middle">
          15 c
        </text>
        <g transform="rotate(-14 29 30)" stroke="#623527" opacity=".8">
          <circle cx="31" cy="30" r="17" />
          <circle cx="31" cy="30" r="14" />
          {[26, 30, 34].map((y) => (
            <path key={y} d={`M3 ${y}q7 -4 14 0t14 0t14 0t14 0`} />
          ))}
          <text x="31" y="23" stroke="none" fill="#623527" fontSize="6" textAnchor="middle">
            CORREOS
          </text>
        </g>
      </svg>
    </span>
  );
}

function Clip({ metal }: { metal: Personality['clip'] }) {
  const gradient = useId();
  return (
    <svg
      className={styles.clip}
      data-metal={metal ?? 'brass'}
      role="img"
      aria-label="Nota fijada"
      viewBox="0 0 20 40"
    >
      <defs>
        <linearGradient id={gradient} x2="95%" y2="22%">
          <stop stopColor="var(--dark)" />
          <stop offset=".23" stopColor="var(--mid)" />
          <stop offset=".36" stopColor="#fffce1" />
          <stop offset=".64" stopColor="var(--dark)" />
          <stop offset=".86" stopColor="var(--mid)" />
          <stop offset="1" stopColor="#fff" />
        </linearGradient>
      </defs>
      <path
        d="M17 13v16a7.5 7.5 0 0 1-15 0V8a5.6 5.6 0 0 1 11.2 0v20a3.5 3.5 0 0 1-7 0V12"
        stroke={`url(#${gradient})`}
        strokeWidth="2.8"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
}

function showsClip(note: Sheet) {
  return note.pinned && note.clip !== 'none';
}

function hasHeader(note: Sheet) {
  return Boolean(showsClip(note) || note.tack || note.tag?.trim() || note.tape || note.postcard);
}

export function canBleedPhoto(note: Sheet) {
  return !hasHeader(note) && !note.frame && !note.folded && note.numbered === false;
}

export function Details({ note }: { note: Sheet }) {
  const tag = note.tag?.trim();
  if (!hasHeader(note)) return null;
  return (
    <div className={styles.details}>
      {note.tape && <i aria-hidden="true" className={styles.tape} />}
      {note.tack && <i aria-hidden="true" className={styles.tack} data-material={note.tack} />}
      {tag && <span className={styles.tag}>{tag}</span>}
      {showsClip(note) && <Clip metal={note.clip} />}
      {note.postcard && <Postmark />}
    </div>
  );
}

export function Fold() {
  return <i className={styles.fold} aria-hidden="true" />;
}

export function Folio({ note }: { note: Sheet }) {
  if (note.numbered === false) return null;
  return (
    <div className={styles.folio}>
      <small>Ref. {reference(note.id)}</small>
    </div>
  );
}
