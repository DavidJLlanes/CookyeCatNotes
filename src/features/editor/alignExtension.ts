import { Extension } from '@tiptap/core';
import type { Align } from '@/core/align';

const TYPES = ['paragraph', 'heading'];

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    textAlign: {
      /** Aligns every paragraph and heading the selection touches. */
      setAlign: (align: Align) => ReturnType;
    };
  }
}

/** Text alignment for paragraphs and headings. A new line keeps the alignment of the one above. */
export const TextAlign = Extension.create({
  name: 'textAlign',

  addGlobalAttributes() {
    return [
      {
        types: TYPES,
        attributes: {
          textAlign: {
            default: null,
            parseHTML: (el) => (el.style.textAlign === 'center' || el.style.textAlign === 'right' ? el.style.textAlign : null),
            renderHTML: ({ textAlign }) =>
              textAlign === 'center' || textAlign === 'right' ? { style: `text-align: ${textAlign}` } : {},
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setAlign:
        (align) =>
        ({ chain }) => {
          const textAlign = align === 'left' ? null : align;
          return TYPES.reduce((c, type) => c.updateAttributes(type, { textAlign }), chain()).run();
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      'Mod-Shift-l': () => this.editor.commands.setAlign('left'),
      'Mod-Shift-e': () => this.editor.commands.setAlign('center'),
      'Mod-Shift-r': () => this.editor.commands.setAlign('right'),
    };
  },
});
