import type { Node as ProseNode } from '@tiptap/pm/model';
import type { RichDoc, RichNode } from '@/core/note';

// ProseMirror nodes are immutable. Reuse unchanged subtrees between keystrokes.
const snapshots = new WeakMap<ProseNode, RichNode>();
export function documentSnapshot(node: ProseNode): RichDoc {
  function visit(n: ProseNode): RichNode {
    const known = snapshots.get(n);
    if (known) return known;
    const json: RichNode = { type: n.type.name };
    // Left-aligned text stores nothing, so notes written before alignment existed stay identical.
    const { textAlign, ...rest } = n.attrs;
    const attrs = textAlign ? n.attrs : rest;
    if (Object.keys(attrs).length) json.attrs = attrs;
    if (n.marks.length) json.marks = n.marks.map((m) => m.toJSON());
    if (n.isText) json.text = n.text;
    if (n.content.size) {
      json.content = [];
      n.forEach((child) => json.content!.push(visit(child)));
    }
    snapshots.set(n, json);
    return json;
  }
  return visit(node) as RichDoc;
}

const textLines = new WeakMap<RichNode, string[]>();
const blocks = new Set(['paragraph', 'heading', 'blockquote', 'codeBlock', 'listItem', 'taskItem']);
/** Only use with immutable snapshots produced above. */
export function snapshotText(doc: RichDoc): string {
  const inline = (n: RichNode): string => (n.text ?? '') + (n.content?.map(inline).join('') ?? '');
  function lines(n: RichNode): string[] {
    const known = textLines.get(n);
    if (known) return known;
    const result =
      blocks.has(n.type) && !n.content?.some((c) => blocks.has(c.type))
        ? [inline(n)]
        : (n.content?.flatMap(lines) ?? []);
    textLines.set(n, result);
    return result;
  }
  return lines(doc)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
