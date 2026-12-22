import { Mark } from '@tiptap/core';
import { isInk } from '@/core/writing';

// A fixed palette keeps pasted HTML and synced mark attributes out of CSS.
export const InkMark = Mark.create({
  name: 'classicInk',
  addAttributes() {
    return { shade: {
      default: null,
      parseHTML: el => el.getAttribute('data-writing-ink'),
      renderHTML: attrs => isInk(attrs.shade) ? { 'data-writing-ink': attrs.shade } : {},
    } };
  },
  parseHTML() { return [{ tag: 'span[data-writing-ink]' }]; },
  renderHTML({ HTMLAttributes }) { return ['span', HTMLAttributes, 0]; },
});
