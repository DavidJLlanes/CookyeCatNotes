import { it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Details, Folio } from './Details';

it('reserves the clip for pinned notes and lets the reference be hidden', () => {
  const note = { id: 'a', pinned: false, clip: 'copper' as const };
  expect(renderToStaticMarkup(<Details note={note} />)).toBe('');
  expect(renderToStaticMarkup(<Details note={{ ...note, pinned: true }} />)).toContain('data-metal="copper"');
  expect(renderToStaticMarkup(<Folio note={note} />)).toContain('Ref.');
  expect(renderToStaticMarkup(<Folio note={{ ...note, numbered: false }} />)).toBe('');
});
