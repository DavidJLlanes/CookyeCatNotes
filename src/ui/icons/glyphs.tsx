import type { ReactNode } from 'react';

/**
 * Hand-drawn glyph set on a 24×24 grid, 2px round strokes.
 * `fill="currentColor"` parts are explicit; everything else is stroked.
 */
export const glyphs = {
  profile: <path d="M15.8 7.6a3.8 3.8 0 1 1-7.6 0 3.8 3.8 0 1 1 7.6 0ZM4 20c.7-3.8 3.6-6 8-6s7.3 2.2 8 6ZM9 14.6l3 3 3-3" />,
  motion: <path d="M2 7h6M1.5 12h4M2 17h6M14 2.5c1.2 6 2.3 7.7 8.5 9.5-6.2 1.8-7.3 3.5-8.5 9.5C12.8 15.5 11.7 13.8 6.5 12 11.7 10.2 12.8 8.5 14 2.5Z" />,
  sound: <path d="M9 16.8V5.5L20 3v11M9 9l11-2.5M9 16.8c0 3.7-7 5-7 1.4 0-3.2 7-4.6 7-1.4Zm11-2.8c0 3.7-7 5-7 1.4 0-3.2 7-4.6 7-1.4Z" />,
  soundOn: <path d="M3 9h4l6-5v16l-6-5H3ZM7 9v6M16.5 9q2.5 3 0 6M19 6q5.5 6 0 12" />,
  vibration: <path d="M9 4h6q1 0 1 1v14q0 1-1 1H9q-1 0-1-1V5q0-1 1-1ZM11 17h2M5 8q-2 4 0 8M19 8q2 4 0 8M2.5 5.5q-3 6.5 0 13M21.5 5.5q3 6.5 0 13" />,
  heart: <path d="M12 21 3.8 13C-2 7 6 .2 12 6.5 18 .2 26 7 20.2 13Z" />,
  heartFilled: <path fill="currentColor" d="M12 21 3.8 13C-2 7 6 .2 12 6.5 18 .2 26 7 20.2 13Z" />,
  play: <path d="m8 5 11 7-11 7z" fill="currentColor" stroke="none" />,
  pause: <path d="M8 5v14M16 5v14" strokeWidth="3" />,
  camera: (
    <>
      <path d="M3 8h4l2-3h6l2 3h4v11H3z" />
      <circle cx="12" cy="13" r="3.3" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <circle cx="8" cy="9" r="1" />
      <path d="m4 18 5-5 3 3 4-6 4 6" />
    </>
  ),
  mic: (
    <>
      <rect x="9" y="3" width="6" height="12" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0m-7 7v3m-4 0h8" />
    </>
  ),
  stack: (
    <>
      <path d="m3 8 9-5 9 5-9 5zm0 5 9 5 9-5m-18 5 9 5 9-5" />
    </>
  ),
  selectNotes: (
    <>
      <rect x="3" y="4" width="17" height="16" rx="4" />
      <path d="m7 12 3 3 6-7" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  sliders: (
    <>
      <path d="M4 7h9m4 0h3M4 17h3m4 0h9" />
      <circle cx="15" cy="7" r="2.2" />
      <circle cx="9" cy="17" r="2.2" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.2-4.2" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6 6 18" />,
  menu: <path d="M4 7h16M4 12h10M4 17h16" />,
  back: <path d="M15 5l-7 7 7 7" />,
  more: (
    <>
      <circle cx="12" cy="5.5" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="12" cy="18.5" r="1.4" fill="currentColor" stroke="none" />
    </>
  ),
  check: <path d="M3 12.5 9 18 21 5" />,
  note: <path d="M6 3h13v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM8 3v18M11 8h5M11 12h4M4 17h4" />,
  pin: (
    <>
      <path d="M9 3.5h6l-1 5.5 3.5 3.5v1.5h-11v-1.5L10 9 9 3.5Z" />
      <path d="M12 14v6.5" />
    </>
  ),
  pinFilled: (
    <>
      <path d="M9 3.5h6l-1 5.5 3.5 3.5v1.5h-11v-1.5L10 9 9 3.5Z" fill="currentColor" />
      <path d="M12 14v6.5" />
    </>
  ),
  bell: <path d="M3 18c5-5 0-12 9-13 9 1 4 8 9 13ZM10 5V4a2 2 0 0 1 4 0v1M9.5 20q2.5 4 5 0M6 15h12" />,
  bellPlus: <path d="M14 5C3 3 9 13 3 18h18q-3-3-3-7M9.5 20q2.5 4 5 0M19 2v6M16 5h6M6 15h12" />,
  binder: (
    <>
      <path d="M20 9V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4M2 7h5M2 12h5M2 17h5" />
      <path d="M21 9h-4a3 3 0 0 0 0 6h4Z" />
      <circle cx="17.5" cy="12" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  palette: (
    <>
      <path d="M12 3C6.5 3 2 7 2 12.5 2 17 6.5 21 11 21c3 0 3-2 2.3-3.5-.9-2 .4-3 2.5-3h2.5C25 14.5 22 3 12 3Z" />
      <circle cx="6.5" cy="12" r="1.35" fill="currentColor" stroke="none" />
      <circle cx="10" cy="7.8" r="1.35" fill="currentColor" stroke="none" />
      <circle cx="15" cy="7.5" r="1.35" fill="currentColor" stroke="none" />
      <circle cx="18" cy="10.8" r="1.35" fill="currentColor" stroke="none" />
    </>
  ),
  archive: <path d="M4 4h16v16H4ZM4 12h16M10 7.5h4M10 15.5h4M6 20v1.5M18 20v1.5" />,
  unarchive: (
    <>
      <rect x="3.5" y="4" width="17" height="4.5" rx="1.3" />
      <path d="M5 8.5V18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5M12 17.5v-5.5M9.5 14.5 12 12l2.5 2.5" />
    </>
  ),
  trash: <path d="M3 6h18M5 6l1.5 15h11L19 6M8 6l1-3h6l1 3M9 10l.5 7M15 10l-.5 7" />,
  restore: <path d="M4 11a8 8 0 1 1 2 7M3 5v6h6M12 8v5l3 2" />,
  label: (
    <>
      <path d="M3 4h9l9 9-8 8L3 11ZM10 14l4-4" />
      <circle cx="7.5" cy="8" r="1.35" fill="currentColor" stroke="none" />
    </>
  ),
  edit: <path d="M3 21 16 8M6 18l1-8 9-7 5 5-7 9ZM10 14l1.5 1.5M16 3l-1 4 2 2 4-1M15 21h6" />,
  settings: <path d="M10 2h4l.6 3 2 .9 2.6-1.5 2 3.4-2.3 2 .2 2.2-.2 2.2 2.3 2-2 3.4-2.6-1.5-2 .9-.6 3h-4l-.6-3-2-.9-2.6 1.5-2-3.4 2.3-2L5 12l.1-2.2-2.3-2 2-3.4 2.6 1.5 2-.9ZM15.6 12a3.6 3.6 0 1 1-7.2 0 3.6 3.6 0 1 1 7.2 0Z" />,
  sun: <path d="M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0ZM12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" />,
  moon: <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />,
  masonry: (
    <>
      <rect x="3.5" y="3.5" width="7.5" height="10" rx="2" />
      <rect x="13" y="3.5" width="7.5" height="6" rx="2" />
      <rect x="3.5" y="15.5" width="7.5" height="5" rx="2" />
      <rect x="13" y="11.5" width="7.5" height="9" rx="2" />
    </>
  ),
  grid: (
    <>
      <rect x="3.5" y="3.5" width="7.5" height="7.5" rx="2" />
      <rect x="13" y="3.5" width="7.5" height="7.5" rx="2" />
      <rect x="3.5" y="13" width="7.5" height="7.5" rx="2" />
      <rect x="13" y="13" width="7.5" height="7.5" rx="2" />
    </>
  ),
  list: (
    <>
      <rect x="3.5" y="4" width="17" height="6.5" rx="2" />
      <rect x="3.5" y="13.5" width="17" height="6.5" rx="2" />
    </>
  ),
  timeline: (
    <>
      <path d="M6 3.5v17" />
      <circle cx="6" cy="7" r="2" fill="currentColor" />
      <circle cx="6" cy="16" r="2" fill="currentColor" />
      <path d="M11 7h9M11 16h6" />
    </>
  ),
  clock: <path d="M20 14a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM12 9v5l3 1.5M10 2h4M12 2v4M5 5l1.5 2M19 5l-1.5 2" />,
  repeat: (
    <>
      <path d="M4 11V9.5A3.5 3.5 0 0 1 7.5 6H19m-3-3 3 3-3 3" />
      <path d="M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H5m3 3-3-3 3-3" />
    </>
  ),
  basket: <path d="M2 10h20l-3 10H5ZM5 10l5-7M19 10l-5-7M8 13l.6 4M12 13v4M16 13l-.6 4" />,
  calendar: <path d="M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM3 10h18M8 3v4M16 3v4M9 14l2 1.8 4-3.3" />,
  copy: (
    <>
      <rect x="8" y="8" width="12.5" height="12.5" rx="2.5" />
      <path d="M16 8V5.5A2 2 0 0 0 14 3.5H5.5a2 2 0 0 0-2 2V14a2 2 0 0 0 2 2H8" />
    </>
  ),
  download: <path d="M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5" />,
  upload: <path d="M12 15V3m-5 5 5-5 5 5M3 15v5h18v-5" />,
  format: (
    <>
      <path d="M3.5 18.5 8 6h1l4.5 12.5M5.2 14h6.6" />
      <path d="M15.5 12.5c.6-1 1.6-1.5 2.7-1.5 1.6 0 2.3 1 2.3 2.4v5.1M20.5 15.5c-3.6 0-5.2.6-5.2 1.9 0 .9.7 1.4 1.7 1.4 1.6 0 3.5-1 3.5-3.3" />
    </>
  ),
  bold: <path d="M7 4.5h6a3.75 3.75 0 0 1 0 7.5H7zM7 12h7a3.75 3.75 0 0 1 0 7.5H7z" strokeWidth={2.4} />,
  italic: <path d="M10 4.5h8M6 19.5h8M14.5 4.5l-5 15" />,
  underline: <path d="M7 4v7a5 5 0 0 0 10 0V4M5 20.5h14" />,
  strike: (
    <path d="M16.5 6.5C15.8 5 14.2 4 12 4 9.5 4 7.5 5.4 7.5 7.6c0 1.6 1 2.6 3 3.2M4 12h16M8 17.2C8.8 19 10.3 20 12.4 20c2.6 0 4.6-1.3 4.6-3.6 0-.8-.2-1.4-.6-1.9" />
  ),
  highlight: (
    <>
      <path d="m9 14.5-3 3 1.5 1.5H11l1.5-1.5" />
      <path d="m8 12.5 7.8-7.8a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.8L11.5 16Z" />
      <path d="M4 21h16" strokeWidth={2.5} />
    </>
  ),
  h1: (
    <>
      <path d="M4 5v14M13 5v14M4 12h9" />
      <path d="M17 9.5 19.5 8v11" />
    </>
  ),
  h2: (
    <>
      <path d="M4 5v14M12 5v14M4 12h8" />
      <path d="M16 10a2.3 2.3 0 0 1 4.3 1c0 2-4.3 4.2-4.3 8h4.5" />
    </>
  ),
  alignLeft: <path d="M4 6h16M4 10h10M4 14h16M4 18h8" />,
  alignCenter: <path d="M4 6h16M7 10h10M4 14h16M8 18h8" />,
  alignRight: <path d="M4 6h16M10 10h10M4 14h16M12 18h8" />,
  bulletList: (
    <>
      <circle cx="5" cy="6.5" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="5" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="5" cy="17.5" r="1.3" fill="currentColor" stroke="none" />
      <path d="M9.5 6.5h10.5M9.5 12h10.5M9.5 17.5h10.5" />
    </>
  ),
  orderedList: (
    <>
      <path d="M10 6.5h10M10 12h10M10 17.5h10" />
      <path d="M4 5l1.5-1v5M3.8 14.3a1.4 1.4 0 0 1 2.6.6c0 1.1-2.6 2.2-2.6 3.6h2.8" strokeWidth={1.6} />
    </>
  ),
  taskList: (
    <>
      <rect x="3.5" y="4" width="6" height="6" rx="1.6" />
      <path d="m4.8 7 1.4 1.4L8.6 6" strokeWidth={1.6} />
      <rect x="3.5" y="14" width="6" height="6" rx="1.6" />
      <path d="M13 7h7.5M13 17h7.5" />
    </>
  ),
  quote: (
    <>
      <path d="M4 18.5c0-5 1.5-8.5 5.5-10.5M13 18.5c0-5 1.5-8.5 5.5-10.5" />
      <circle cx="6.5" cy="16" r="2.5" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="16" r="2.5" fill="currentColor" stroke="none" />
    </>
  ),
  code: <path d="m8.5 7-5 5 5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15" />,
  eraser: <path d="M9 20 3.8 14.8a2 2 0 0 1 0-2.8L12 3.8a2 2 0 0 1 2.8 0l5.4 5.4a2 2 0 0 1 0 2.8L12.2 20H9ZM8 7.8l8.2 8.2M12.2 20H21" />,
  undo: <path d="M8.5 5 4 9.5 8.5 14M4.5 9.5H14a6 6 0 0 1 0 12h-3" />,
  redo: <path d="M15.5 5 20 9.5 15.5 14M19.5 9.5H10a6 6 0 0 0 0 12h3" />,
  sparkle: (
    <path d="M12 3c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7ZM19 15.5c.25 1.8.95 2.5 2.75 2.75-1.8.25-2.5.95-2.75 2.75-.25-1.8-.95-2.5-2.75-2.75 1.8-.25 2.5-.95 2.75-2.75Z" />
  ),
  cloud: <path d="M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.6 4.5 4.5 0 0 0 7 18.5Z" />,
  cloudOff: (
    <>
      <path d="M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.6 4.5 4.5 0 0 0 7 18.5Z" />
      <path d="M4 4l16 16" />
    </>
  ),
  sync: (
    <>
      <path d="M19.5 11a7.5 7.5 0 0 0-13.4-4.1L4.5 8.5" />
      <path d="M4.5 4.5v4h4" />
      <path d="M4.5 13a7.5 7.5 0 0 0 13.4 4.1l1.6-1.6" />
      <path d="M19.5 19.5v-4h-4" />
    </>
  ),
  lock: (
    <>
      <path d="M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2ZM7 10V7a5 5 0 0 1 10 0v3M12 15v2.5" />
      <circle cx="12" cy="14.4" r="1.35" fill="currentColor" stroke="none" />
    </>
  ),
  lockOpen: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="3" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 6.8-1.2M12 14.5v2" />
    </>
  ),
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  merge: (
    <path d="M7 4.5v4a5 5 0 0 0 5 5 5 5 0 0 1 5 5v1M17 4.5v4a5 5 0 0 1-2 4M8.5 16.5 7 19.5M4 7l3-3 3 3M14 7l3-3 3 3" />
  ),
  focus: (
    <path d="M4.5 9V6.5a2 2 0 0 1 2-2H9M15 4.5h2.5a2 2 0 0 1 2 2V9M19.5 15v2.5a2 2 0 0 1-2 2H15M9 19.5H6.5a2 2 0 0 1-2-2V15" />
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M9.9 5.8A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16.6 16.6 0 0 1-2.6 3.4M6.6 6.9C4 8.6 2.5 12 2.5 12s3.5 6.5 9.5 6.5a9.3 9.3 0 0 0 5.2-1.6" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3.5 3.5l17 17" />
    </>
  ),
  arrowRight: <path d="M3 12h17m-6-6 6 6-6 6M6 9l3 3-3 3" />,
  faceId: (
    <>
      <path d="M4 8.5V6.5a2.5 2.5 0 0 1 2.5-2.5h2M15.5 4h2A2.5 2.5 0 0 1 20 6.5v2M20 15.5v2a2.5 2.5 0 0 1-2.5 2.5h-2M8.5 20h-2A2.5 2.5 0 0 1 4 17.5v-2" />
      <path d="M9 9.5v1M15 9.5v1M12 9.5v3.5h-1M9.5 15.5c1.4 1.2 3.6 1.2 5 0" />
    </>
  ),
  noColor: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M6.5 17.5 17.5 6.5" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type GlyphName = keyof typeof glyphs;
