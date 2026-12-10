import { useEditorState, type Editor } from '@tiptap/react';
import { motion } from 'motion/react';
import { Fragment } from 'react';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import type { GlyphName } from '@/ui/icons/glyphs';
import { pressScale, spring } from '@/ui/motion';
import styles from './FormatBar.module.css';

interface Tool {
  key: string;
  icon: GlyphName;
  label: string;
  isActive(e: Editor): boolean;
  run(e: Editor): void;
  canRun?(e: Editor): boolean;
}

const chain = (e: Editor) => e.chain().focus(undefined, { scrollIntoView: false });

const INLINE: Tool[] = [
  {
    key: 'bold',
    icon: 'bold',
    label: t.format.bold,
    isActive: (e) => e.isActive('bold'),
    run: (e) => chain(e).toggleBold().run(),
  },
  {
    key: 'italic',
    icon: 'italic',
    label: t.format.italic,
    isActive: (e) => e.isActive('italic'),
    run: (e) => chain(e).toggleItalic().run(),
  },
  {
    key: 'underline',
    icon: 'underline',
    label: t.format.underline,
    isActive: (e) => e.isActive('underline'),
    run: (e) => chain(e).toggleUnderline().run(),
  },
  {
    key: 'strike',
    icon: 'strike',
    label: t.format.strike,
    isActive: (e) => e.isActive('strike'),
    run: (e) => chain(e).toggleStrike().run(),
  },
  {
    key: 'highlight',
    icon: 'highlight',
    label: t.format.highlight,
    isActive: (e) => e.isActive('highlight'),
    run: (e) => chain(e).toggleHighlight().run(),
  },
];

const BLOCK: Tool[] = [
  {
    key: 'h1',
    icon: 'h1',
    label: t.format.h1,
    isActive: (e) => e.isActive('heading', { level: 1 }),
    run: (e) => chain(e).toggleHeading({ level: 1 }).run(),
  },
  {
    key: 'h2',
    icon: 'h2',
    label: t.format.h2,
    isActive: (e) => e.isActive('heading', { level: 2 }),
    run: (e) => chain(e).toggleHeading({ level: 2 }).run(),
  },
  {
    key: 'task',
    icon: 'taskList',
    label: t.format.taskList,
    isActive: (e) => e.isActive('taskList'),
    run: (e) => chain(e).toggleTaskList().run(),
  },
  {
    key: 'bullet',
    icon: 'bulletList',
    label: t.format.bulletList,
    isActive: (e) => e.isActive('bulletList'),
    run: (e) => chain(e).toggleBulletList().run(),
  },
  {
    key: 'ordered',
    icon: 'orderedList',
    label: t.format.orderedList,
    isActive: (e) => e.isActive('orderedList'),
    run: (e) => chain(e).toggleOrderedList().run(),
  },
  {
    key: 'quote',
    icon: 'quote',
    label: t.format.quote,
    isActive: (e) => e.isActive('blockquote'),
    run: (e) => chain(e).toggleBlockquote().run(),
  },
  {
    key: 'code',
    icon: 'code',
    label: t.format.code,
    isActive: (e) => e.isActive('codeBlock'),
    run: (e) => chain(e).toggleCodeBlock().run(),
  },
];

const HISTORY: Tool[] = [
  {
    key: 'undo',
    icon: 'undo',
    label: t.format.undo,
    isActive: () => false,
    canRun: (e) => e.can().undo(),
    run: (e) => chain(e).undo().run(),
  },
  {
    key: 'redo',
    icon: 'redo',
    label: t.format.redo,
    isActive: () => false,
    canRun: (e) => e.can().redo(),
    run: (e) => chain(e).redo().run(),
  },
];

const ALL = [...INLINE, ...BLOCK, ...HISTORY];

/**
 * Docked formatting toolbar. It never floats over the text, so it cannot be
 * confused with (or hidden by) the phone's native selection menu. With no
 * selection a style is "armed" and applies to what you type next; with a
 * selection it applies to the selection. Buttons never steal focus, so the
 * keyboard stays open.
 */
export function FormatBar({ editor }: { editor: Editor }) {
  return <Tools editor={editor} groups={[INLINE, BLOCK, HISTORY]} label={t.format.toolbar} />;
}

const QUICK: Tool[] = [BLOCK[2]!, ...HISTORY];

/**
 * What stays at hand while you write: the format switch, checkboxes, undo /
 * redo and «Listo». Nothing here takes focus, so the keyboard never drops.
 */
export function QuickTools({
  editor,
  formatOpen,
  onFormat,
  onDone,
}: {
  editor: Editor;
  formatOpen: boolean;
  onFormat: () => void;
  onDone: () => void;
}) {
  const keep = (e: React.SyntheticEvent): void => e.preventDefault();
  return (
    <div className={styles.quick}>
      <motion.button
        type="button"
        className={styles.tool}
        aria-label={t.format.open}
        title={t.format.open}
        aria-pressed={formatOpen}
        data-active={formatOpen || undefined}
        whileTap={{ scale: pressScale }}
        transition={spring.snappy}
        onPointerDown={keep}
        onMouseDown={keep}
        onClick={onFormat}
      >
        {formatOpen && <span className={styles.activeBg} />}
        <Icon name="format" size={20} />
      </motion.button>
      <Tools editor={editor} groups={[QUICK]} />
      <span className={styles.grow} />
      <motion.button
        type="button"
        className={styles.done}
        whileTap={{ scale: pressScale }}
        transition={spring.snappy}
        onPointerDown={keep}
        onMouseDown={keep}
        onClick={() => {
          feedback('soft');
          onDone();
        }}
      >
        {t.labels.done}
      </motion.button>
    </div>
  );
}

function Tools({ editor, groups, label }: { editor: Editor; groups: Tool[][]; label?: string }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      Object.fromEntries(
        ALL.map((tool) => [tool.key, { active: tool.isActive(e), enabled: tool.canRun?.(e) ?? true }]),
      ),
  });

  const button = (tool: Tool) => {
    const s = state[tool.key];
    return (
      <motion.button
        key={tool.key}
        type="button"
        className={styles.tool}
        aria-label={tool.label}
        title={tool.label}
        aria-pressed={tool.canRun ? undefined : Boolean(s?.active)}
        data-active={s?.active || undefined}
        disabled={!s?.enabled}
        whileTap={{ scale: pressScale }}
        transition={spring.snappy}
        onPointerDown={(e) => e.preventDefault()}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          feedback(s?.active ? 'soft' : 'tap');
          tool.run(editor);
        }}
      >
        {s?.active && (
          <motion.span
            className={styles.activeBg}
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={spring.jelly}
          />
        )}
        <Icon name={tool.icon} size={20} />
      </motion.button>
    );
  };

  if (!label) return <div className={styles.group}>{groups[0]!.map(button)}</div>;
  return (
    <div className={styles.bar} role="toolbar" aria-label={label}>
      {groups.map((g, i) => (
        <Fragment key={i}>
          {i > 0 && <span className={styles.sep} />}
          <div className={styles.group}>{g.map(button)}</div>
        </Fragment>
      ))}
    </div>
  );
}
