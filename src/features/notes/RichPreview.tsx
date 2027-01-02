import { alignOf } from '@/core/align';
import { isInk } from '@/core/writing';
import { completeAt } from '@/ui/burst';
import { previewDoc } from '@/core/preview';
import { Fragment, useMemo, type ReactNode } from 'react';
import type { RichDoc, RichNode } from '@/core/note';
import styles from './RichPreview.module.css';

/**
 * Renders a stored TipTap document as plain React elements (no innerHTML),
 * used for the read-only previews on cards. Fast and XSS-safe by design.
 */
type Toggle = (path: number[]) => void;
export function RichPreview({
  doc,
  maxBlocks = 16,
  highlight,
  onTask,
}: {
  doc: RichDoc;
  maxBlocks?: number;
  highlight?: string;
  onTask?: Toggle;
}) {
  const preview = useMemo(() => previewDoc(doc, maxBlocks), [doc, maxBlocks]);
  const blocks = preview.doc.content ?? [];
  const words = useMemo(() => searchWords(highlight), [highlight]);
  return (
    <div className={styles.preview}>
      {blocks.map((n, i) => renderNode(n, i, words, [i], onTask))}
      {preview.truncated && <span className={styles.more}>Abrir nota completa…</span>}
    </div>
  );
}

const fold = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

function searchWords(query?: string): string[] {
  return query ? fold(query).split(/\s+/).filter(Boolean) : [];
}

/** Wraps accent/case-insensitive matches of the query in <mark>. */
export function Highlight({ text, query }: { text: string; query?: string }) {
  return <>{highlightText(text, searchWords(query))}</>;
}

function highlightText(text: string, words: string[]): ReactNode {
  if (!words.length || !text) return text;
  // Folding keeps a 1:1 index mapping for precomposed Spanish characters.
  const folded = fold(text);
  if (folded.length !== text.length) return text;
  const ranges: [number, number][] = [];
  for (const w of words) {
    let i = folded.indexOf(w);
    while (i >= 0) {
      ranges.push([i, i + w.length]);
      i = folded.indexOf(w, i + w.length);
    }
  }
  if (!ranges.length) return text;
  ranges.sort((a, b) => a[0] - b[0]);
  const out: ReactNode[] = [];
  let pos = 0;
  ranges.forEach(([a, b], k) => {
    if (a < pos) a = pos;
    if (a >= b) return;
    if (a > pos) out.push(text.slice(pos, a));
    out.push(
      <mark key={k} className={styles.hit}>
        {text.slice(a, b)}
      </mark>,
    );
    pos = b;
  });
  if (pos < text.length) out.push(text.slice(pos));
  return out;
}

function renderMarks(node: RichNode, key: number, words: string[]): ReactNode {
  let el: ReactNode = highlightText(node.text ?? '', words);
  for (const mark of node.marks ?? []) {
    switch (mark.type) {
      case 'classicInk':
        if (isInk(mark.attrs?.shade)) el = <span data-writing-ink={mark.attrs.shade}>{el}</span>;
        break;
      case 'bold':
        el = <strong>{el}</strong>;
        break;
      case 'italic':
        el = <em>{el}</em>;
        break;
      case 'underline':
        el = <u>{el}</u>;
        break;
      case 'strike':
        el = <s>{el}</s>;
        break;
      case 'code':
        el = <code>{el}</code>;
        break;
      case 'highlight':
        el = <mark>{el}</mark>;
        break;
      case 'link':
        el = <span className={styles.link}>{el}</span>;
        break;
    }
  }
  return <Fragment key={key}>{el}</Fragment>;
}

function alignStyle(node: RichNode): { textAlign: 'center' | 'right' } | undefined {
  const align = alignOf(node);
  return align === 'left' ? undefined : { textAlign: align };
}

function renderNode(node: RichNode, key: number, words: string[], path: number[], onTask?: Toggle): ReactNode {
  const children = () => (node.content ?? []).map((c, i) => renderNode(c, i, words, [...path, i], onTask));
  switch (node.type) {
    case 'text':
      return renderMarks(node, key, words);
    case 'hardBreak':
      return <br key={key} />;
    case 'paragraph':
      return node.content?.length ? <p key={key} style={alignStyle(node)}>{children()}</p> : <p key={key} className={styles.empty} />;
    case 'heading': {
      const level = Number(node.attrs?.level ?? 1);
      return level === 1 ? <h3 key={key} style={alignStyle(node)}>{children()}</h3> : <h4 key={key} style={alignStyle(node)}>{children()}</h4>;
    }
    case 'bulletList':
      return <ul key={key}>{children()}</ul>;
    case 'orderedList':
      return <ol key={key}>{children()}</ol>;
    case 'listItem':
      return <li key={key}>{children()}</li>;
    case 'taskList':
      return (
        <ul key={key} className={styles.tasks}>
          {children()}
        </ul>
      );
    case 'taskItem': {
      const checked = Boolean(node.attrs?.checked);
      return (
        <li key={key} data-checked={checked || undefined}>
          {onTask ? (
            <input
              type="checkbox"
              className={styles.taskToggle}
              checked={checked}
              aria-label="Marcar tarea"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              onChange={(event) => {
                if (event.currentTarget.checked) completeAt(event.currentTarget);
                onTask(path);
              }}
            />
          ) : (
            <span className={styles.box} aria-hidden="true">
              {checked && (
                <svg viewBox="0 0 12 12">
                  <path d="m2.5 6.2 2.3 2.3 4.7-4.9" />
                </svg>
              )}
            </span>
          )}
          <div>{children()}</div>
        </li>
      );
    }
    case 'blockquote':
      return <blockquote key={key}>{children()}</blockquote>;
    case 'codeBlock':
      return <pre key={key}>{children()}</pre>;
    case 'horizontalRule':
      return <hr key={key} />;
    default:
      return node.content ? <Fragment key={key}>{children()}</Fragment> : null;
  }
}
