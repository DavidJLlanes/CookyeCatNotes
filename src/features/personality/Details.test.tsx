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

it('hides the clip without leaving a gap or removing other details', () => {
  const note = { id: 'a', pinned: true };
  expect(renderToStaticMarkup(<Details note={note} />)).toContain('data-metal="brass"');
  const plain = { ...note, clip: 'none' as const };
  expect(renderToStaticMarkup(<Details note={plain} />)).toBe('');
  const tagged = renderToStaticMarkup(<Details note={{ ...plain, tag: 'Viajes' }} />);
  expect(tagged).toContain('Viajes');
  expect(tagged).not.toContain('data-metal');
});
