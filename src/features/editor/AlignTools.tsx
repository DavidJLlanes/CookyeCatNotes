import { useState } from 'react';
import { useEditorState, type Editor } from '@tiptap/react';
import type { Align } from '@/core/align';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import type { GlyphName } from '@/ui/icons/glyphs';
import styles from './AlignTools.module.css';

const OPTIONS: { align: Align; icon: GlyphName; label: string }[] = [
  { align: 'left', icon: 'alignLeft', label: t.format.alignLeft },
  { align: 'center', icon: 'alignCenter', label: t.format.alignCenter },
  { align: 'right', icon: 'alignRight', label: t.format.alignRight },
];

/** One button that shows the current alignment and opens the three choices in place, keeping the keyboard up. */
export function AlignTools({ editor }: { editor: Editor }) {
  const [choosing, setChoosing] = useState(false);
  const current = useEditorState({
    editor,
    selector: ({ editor: e }): Align =>
      e.isActive({ textAlign: 'center' }) ? 'center' : e.isActive({ textAlign: 'right' }) ? 'right' : 'left',
  });
  const now = OPTIONS.find((o) => o.align === current)!;
  return (
    <div
      className={styles.tools}
      data-open={choosing || undefined}
      onPointerDown={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
    >
      <button
        type="button"
        aria-label={t.format.align}
        title={t.format.align}
        aria-expanded={choosing}
        onClick={() => {
          feedback('tap');
          setChoosing(!choosing);
        }}
      >
        <Icon name={choosing ? 'back' : now.icon} size={20} />
      </button>
      {choosing &&
        OPTIONS.map((o) => (
          <button
            key={o.align}
            type="button"
            aria-label={o.label}
            title={o.label}
            aria-pressed={o.align === current}
            onClick={() => {
              feedback('tap');
              editor.chain().focus(undefined, { scrollIntoView: false }).setAlign(o.align).run();
              setChoosing(false);
            }}
          >
            <Icon name={o.icon} size={20} />
          </button>
        ))}
    </div>
  );
}
