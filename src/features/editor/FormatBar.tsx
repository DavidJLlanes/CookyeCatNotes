import { useEditorState, type Editor } from '@tiptap/react';
import { motion } from 'motion/react';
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

const isIOS =
  typeof navigator !== 'undefined' &&
  (/iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

/** What you reach for while writing, most used first. */
const WRITE: Tool[] = [BLOCK[2]!, ...INLINE, BLOCK[0]!, BLOCK[1]!, BLOCK[3]!, BLOCK[4]!];

/**
 * The one bar you get while writing: format tools (scroll sideways for the
 * rest), undo / redo and «Listo». It never floats over the text, so it can't
 * clash with the phone's selection menu, and no button takes focus, so the
 * keyboard never drops. On iPhone / iPad the system bar above the keyboard
 * already has its own ✓, so «Listo» isn't repeated there.
 */
export function WritingBar({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const keep = (e: React.SyntheticEvent): void => e.preventDefault();
  return (
    <div className={styles.writing} role="toolbar" aria-label={t.format.toolbar}>
      <div className={styles.scroller}>
        <Tools editor={editor} tools={WRITE} />
      </div>
      <span className={styles.sep} />
      <Tools editor={editor} tools={HISTORY} />
      {!isIOS && (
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
      )}
    </div>
  );
}

function Tools({ editor, tools }: { editor: Editor; tools: Tool[] }) {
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

  return <div className={styles.group}>{tools.map(button)}</div>;
}
