// @vitest-environment jsdom
import { Editor } from '@tiptap/core';
import { afterEach, describe, expect, it } from 'vitest';
import type { RichNode } from '@/core/note';
import { documentSnapshot } from './documentSnapshot';
import { createExtensions } from './extensions';

let editor: Editor;
const open = (content: string | object): Editor => (editor = new Editor({ extensions: createExtensions(''), content }));
const blocks = (): RichNode[] => documentSnapshot(editor.state.doc).content!;
afterEach(() => editor.destroy());

describe('text alignment', () => {
  it('aligns every paragraph and heading in the selection, and stores nothing for left', () => {
    open('<h1>Uno</h1><p>Dos</p><p>Tres</p>');
    editor.commands.setTextSelection({ from: 2, to: 8 });
    editor.commands.setAlign('center');
    expect(blocks().map((b) => b.attrs?.textAlign)).toEqual(['center', 'center', undefined]);
    editor.commands.setAlign('left');
    expect(blocks().map((b) => b.attrs)).toEqual([{ level: 1 }, undefined, undefined]);
  });

  it('keeps the alignment on a new line, when turned into a heading or a list, and after reloading', () => {
    open('<p>Uno</p>');
    editor.commands.setTextSelection(4);
    editor.commands.setAlign('right');
    editor.commands.splitBlock();
    editor.commands.insertContent('Dos');
    editor.commands.toggleHeading({ level: 2 });
    expect(blocks().slice(0, 2).map((b) => [b.type, b.attrs?.textAlign])).toEqual([['paragraph', 'right'], ['heading', 'right']]);
    editor.commands.toggleHeading({ level: 2 });
    editor.commands.toggleTaskList();
    const saved = documentSnapshot(editor.state.doc);
    expect(saved.content![1]!.content![0]!.content![0]!.attrs?.textAlign).toBe('right');
    editor.destroy();
    open(saved);
    expect(documentSnapshot(editor.state.doc)).toEqual(saved);
  });
});
