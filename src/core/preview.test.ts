import { expect, it } from 'vitest';
import { previewDoc } from './preview';
import { toggleTask } from './content';
import type { RichDoc } from './note';

it('bounds long paragraphs and nested checklists without changing their source', () => {
  const doc: RichDoc = {
    type: 'doc',
    content: [
      {
        type: 'taskList',
        content: Array.from({ length: 1000 }, (_, i) => ({
          type: 'taskItem',
          attrs: { checked: false },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Task ' + i }] }],
        })),
      },
    ],
  };
  const before = JSON.stringify(doc);
  const preview = previewDoc(doc);
  expect(preview.truncated).toBe(true);
  expect(preview.doc.content![0]!.content!.length).toBeLessThan(30);
  expect(toggleTask(doc, [0, 2]).content![0]!.content![2]!.attrs!.checked).toBe(true);
  expect(JSON.stringify(doc)).toBe(before);
  const long = previewDoc({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a'.repeat(20000) }] }],
  });
  expect(long.doc.content![0]!.content![0]!.text).toHaveLength(1200);
  expect(long.truncated).toBe(true);
});
