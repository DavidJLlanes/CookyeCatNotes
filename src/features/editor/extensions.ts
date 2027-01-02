import { InkMark } from '@/features/writing/inkMark';
import Highlight from '@tiptap/extension-highlight';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Placeholder } from '@tiptap/extensions';
import StarterKit from '@tiptap/starter-kit';
import Typography from '@tiptap/extension-typography';
import type { Extensions } from '@tiptap/react';
import { TextAlign } from './alignExtension';
import { Ink } from './inkExtension';

export function createExtensions(placeholder: string): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2] },
      link: { openOnClick: false, autolink: true, linkOnPaste: true },
    }),
    Highlight.configure({ multicolor: false }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Placeholder.configure({ placeholder }),
    // Spanish typographic quotes and dashes as you type: "hola" → «hola», -- → —
    Typography.configure({
      openDoubleQuote: '«',
      closeDoubleQuote: '»',
      openSingleQuote: '“',
      closeSingleQuote: '”',
    }),
    TextAlign,
    Ink,
    InkMark,
  ];
}
