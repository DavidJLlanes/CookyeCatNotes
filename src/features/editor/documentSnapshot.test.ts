import { expect, it } from 'vitest';
import { Schema } from '@tiptap/pm/model';
import { documentSnapshot, snapshotText } from './documentSnapshot';
import { docToText } from '@/core/note';

it('preserves exact editor JSON and text, reusing unchanged blocks after a keystroke', () => {
  const schema = new Schema({
    nodes: {
      doc: { content: 'paragraph+' },
      paragraph: { content: 'text*', attrs: { align: { default: null } } },
      text: {},
    },
    marks: { bold: {} },
  });
  const first = schema.node('paragraph', null, schema.text('Uno', [schema.mark('bold')]));
  const last = schema.node('paragraph', null, schema.text('Dos'));
  const doc = schema.node('doc', null, [first, last]);
  const snapshot = documentSnapshot(doc);
  expect(snapshot).toEqual(doc.toJSON());
  expect(snapshotText(snapshot)).toBe(docToText(snapshot));
  const changed = schema.node('doc', null, [first, schema.node('paragraph', null, schema.text('Dos!'))]);
  const next = documentSnapshot(changed);
  expect(next.content![0]).toBe(snapshot.content![0]);
  expect(next).toEqual(changed.toJSON());
  expect(snapshotText(next)).toBe('Uno\nDos!');
  expect(snapshotText(snapshot)).toBe('Uno\nDos');
});
