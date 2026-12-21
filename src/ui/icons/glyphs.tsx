import type { ReactNode } from 'react';

/**
 * Hand-drawn glyph set on a 24×24 grid, 2px round strokes.
 * `fill="currentColor"` parts are explicit; everything else is stroked.
 */
export const glyphs = {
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
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  note: (
    <>
      <path d="M6 3.5h9l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19V5a1.5 1.5 0 0 1 1-1.5Z" />
      <path d="M14.5 3.5V8h4.5M8.5 12h7M8.5 15.5h5" />
    </>
  ),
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
  bell: (
    <>
      <path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15l1.5-2Z" />
      <path d="M10 20.5a2.2 2.2 0 0 0 4 0" />
    </>
  ),
  bellPlus: (
    <>
      <path d="M6 16.5V11a6 6 0 0 1 8.5-5.45M18 11v5.5l1.5 2h-15" />
      <path d="M10 20.5a2.2 2.2 0 0 0 4 0M19 3v5M16.5 5.5h5" />
    </>
  ),
  palette: (
    <>
      <path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 1.9-1 1.6-2.1-.4-1.3.4-2.4 1.8-2.4h1.8c1.9 0 3.3-1.5 3.3-3.6C20.5 7.4 16.7 3.5 12 3.5Z" />
      <circle cx="7.5" cy="11" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="10.5" cy="7.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15" cy="7.8" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  archive: (
    <>
      <rect x="3.5" y="4" width="17" height="4.5" rx="1.3" />
      <path d="M5 8.5V18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5M10 12.5h4" />
    </>
  ),
  unarchive: (
    <>
      <rect x="3.5" y="4" width="17" height="4.5" rx="1.3" />
      <path d="M5 8.5V18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5M12 17.5v-5.5M9.5 14.5 12 12l2.5 2.5" />
    </>
  ),
  trash: (
    <>
      <path data-lid="" d="M4 6.5h16M9.5 6.5V4.8c0-.7.5-1.3 1.2-1.3h2.6c.7 0 1.2.6 1.2 1.3v1.7" />
      <path d="M6 6.5 7 19a1.8 1.8 0 0 0 1.8 1.5h6.4A1.8 1.8 0 0 0 17 19l1-12.5M10 10.5v6M14 10.5v6" />
    </>
  ),
  restore: (
    <>
      <path d="M4.5 12a7.5 7.5 0 1 0 2.3-5.4" />
      <path d="M4 4v4.5h4.5M12 8v4.2l3 1.8" />
    </>
  ),
  label: (
    <>
      <path d="M3.5 12.2V5a1.5 1.5 0 0 1 1.5-1.5h7.2c.4 0 .8.2 1.1.4l7.2 7.3a1.5 1.5 0 0 1 0 2.1l-7.2 7.2a1.5 1.5 0 0 1-2.1 0l-7.3-7.2a1.5 1.5 0 0 1-.4-1.1Z" />
      <circle cx="8.3" cy="8.3" r="1.5" fill="currentColor" stroke="none" />
    </>
  ),
  edit: (
    <>
      <path d="M4 20h4l10.5-10.5a2.8 2.8 0 0 0-4-4L4 16v4Z" />
      <path d="m13.5 6.5 4 4" />
    </>
  ),
  settings: (
    <>
      <path d="M12 2.8l2 1.9 2.7-.4.9 2.6 2.4 1.3-.6 2.7 1.4 2.4-1.9 2-.1 2.7-2.7.6-1.4 2.4-2.6-.8L12 21.2l-2-1.9-2.7.4-.9-2.6L4 15.8l.6-2.7L3.2 10.7 5.1 8.7l.1-2.7 2.7-.6L9.4 3z" />
      <circle cx="12" cy="12" r="3.2" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
    </>
  ),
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
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  repeat: (
    <>
      <path d="M4 11V9.5A3.5 3.5 0 0 1 7.5 6H19m-3-3 3 3-3 3" />
      <path d="M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H5m3 3-3-3 3-3" />
    </>
  ),
  basket: (
    <>
      <path d="M3 10h18l-1.8 9.2a2 2 0 0 1-2 1.6H6.8a2 2 0 0 1-2-1.6z" />
      <path d="M8 10 11 4M16 10 13 4M8.5 14v3M12 14v3M15.5 14v3" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="12.5" height="12.5" rx="2.5" />
      <path d="M16 8V5.5A2 2 0 0 0 14 3.5H5.5a2 2 0 0 0-2 2V14a2 2 0 0 0 2 2H8" />
    </>
  ),
  download: <path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19.5h14" />,
  upload: <path d="M12 15.5V4.5M7.5 9 12 4.5 16.5 9M5 19.5h14" />,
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
      <rect x="5" y="10.5" width="14" height="10" rx="3" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5M12 14.5v2" />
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
  arrowRight: <path d="M5 12h14M13.5 6.5 19 12l-5.5 5.5" />,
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
