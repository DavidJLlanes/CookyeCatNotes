import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AREAS, FONT_GROUPS, fontOf, sharedFont, withFont, type FontId } from './fonts';

describe('typeface of each part', () => {
  it('changes one part and leaves the rest', () => {
    const fonts = withFont({ agenda: 'lora' }, 'shopping', 'caveat');
    expect(fontOf(fonts, 'shopping')).toBe('caveat');
    expect(fontOf(fonts, 'agenda')).toBe('lora');
    expect(fontOf(fonts, 'notes')).toBe('original');
    expect(sharedFont(fonts)).toBeNull();
  });

  it('changes every part at once', () => {
    const fonts = withFont({ agenda: 'lora' }, 'all', 'inter');
    expect(AREAS.every((a) => fontOf(fonts, a) === 'inter')).toBe(true);
    expect(sharedFont(fonts)).toBe('inter');
  });

  it('falls back to the original design for an unknown typeface', () => {
    expect(fontOf({ notes: 'comic' as FontId }, 'notes')).toBe('original');
    expect(sharedFont({})).toBe('original');
  });

  it('has styles for every typeface on offer', () => {
    const css = readFileSync('src/styles/fonts.css', 'utf8');
    for (const id of FONT_GROUPS.flatMap((g) => Object.keys(g.fonts))) expect(css).toContain(`[data-font='${id}']`);
  });
});
