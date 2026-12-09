import { Fragment, type ReactNode } from 'react';
import type { RichDoc, RichNode } from '@/core/note';
import styles from './RichPreview.module.css';

/**
 * Renders a stored TipTap document as plain React elements (no innerHTML),
 * used for the read-only previews on cards. Fast and XSS-safe by design.
 */
export function RichPreview({ doc, maxBlocks = 16 }: { doc: RichDoc; maxBlocks?: number }) {
  const blocks = (doc.content ?? []).slice(0, maxBlocks);
  return <div className={styles.preview}>{blocks.map((n, i) => renderNode(n, i))}</div>;
}

function renderMarks(node: RichNode, key: number): ReactNode {
  let el: ReactNode = node.text ?? '';
  for (const mark of node.marks ?? []) {
    switch (mark.type) {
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

function children(node: RichNode): ReactNode[] {
  return (node.content ?? []).map((c, i) => renderNode(c, i));
}

function renderNode(node: RichNode, key: number): ReactNode {
  switch (node.type) {
    case 'text':
      return renderMarks(node, key);
    case 'hardBreak':
      return <br key={key} />;
    case 'paragraph':
      return node.content?.length ? <p key={key}>{children(node)}</p> : <p key={key} className={styles.empty} />;
    case 'heading': {
      const level = Number(node.attrs?.level ?? 1);
      return level === 1 ? <h3 key={key}>{children(node)}</h3> : <h4 key={key}>{children(node)}</h4>;
    }
    case 'bulletList':
      return <ul key={key}>{children(node)}</ul>;
    case 'orderedList':
      return <ol key={key}>{children(node)}</ol>;
    case 'listItem':
      return <li key={key}>{children(node)}</li>;
    case 'taskList':
      return (
        <ul key={key} className={styles.tasks}>
          {children(node)}
        </ul>
      );
    case 'taskItem': {
      const checked = Boolean(node.attrs?.checked);
      return (
        <li key={key} data-checked={checked || undefined}>
          <span className={styles.box} aria-hidden="true">
            {checked && (
              <svg viewBox="0 0 12 12">
                <path d="m2.5 6.2 2.3 2.3 4.7-4.9" />
              </svg>
            )}
          </span>
          <div>{children(node)}</div>
        </li>
      );
    }
    case 'blockquote':
      return <blockquote key={key}>{children(node)}</blockquote>;
    case 'codeBlock':
      return <pre key={key}>{children(node)}</pre>;
    case 'horizontalRule':
      return <hr key={key} />;
    default:
      return node.content ? <Fragment key={key}>{children(node)}</Fragment> : null;
  }
}
