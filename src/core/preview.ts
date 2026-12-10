import type { RichDoc, RichNode } from './note';

/** A bounded prefix; original child indices stay valid for checklist actions. */
export function previewDoc(doc: RichDoc, maxBlocks = 16, maxChars = 1200, maxNodes = 80) {
  let chars = maxChars,
    nodes = maxNodes,
    truncated = false;
  function visit(node: RichNode): RichNode | null {
    if (nodes <= 0 || chars <= 0) {
      truncated = true;
      return null;
    }
    nodes--;
    if (node.text !== undefined) {
      const text = node.text.slice(0, chars);
      chars -= text.length;
      if (text.length < node.text.length) truncated = true;
      return { ...node, text };
    }
    const content: RichNode[] = [];
    for (const child of node.content ?? []) {
      const next = visit(child);
      if (!next) break;
      content.push(next);
    }
    return node.content ? { ...node, content } : node;
  }
  const content = (doc.content ?? []).slice(0, maxBlocks).flatMap((n) => {
    const next = visit(n);
    return next ? [next] : [];
  });
  if ((doc.content?.length ?? 0) > maxBlocks) truncated = true;
  return { doc: { type: 'doc', content } as RichDoc, truncated };
}
