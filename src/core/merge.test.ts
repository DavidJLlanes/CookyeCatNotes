import { describe, expect, it } from 'vitest';
import { docToText, mergeDocs, type RichDoc } from './note';

const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });

describe('mergeDocs', () => {
  it('appends the source title in bold and its blocks', () => {
    const a: RichDoc = { type: 'doc', content: [p('uno'), { type: 'paragraph' }] };
    const b: RichDoc = { type: 'doc', content: [p('dos')] };
    const merged = mergeDocs(a, 'Lista', b);
    expect(docToText(merged)).toBe('uno\nLista\ndos');
    expect(merged.content?.[1]?.content?.[0]?.marks).toEqual([{ type: 'bold' }]);
  });

  it('skips the title line when there is none', () => {
    const merged = mergeDocs({ type: 'doc', content: [p('a')] }, '  ', { type: 'doc', content: [p('b')] });
    expect(docToText(merged)).toBe('a\nb');
  });
});
