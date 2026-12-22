import { useState } from 'react';
import { useEditorState, type Editor } from '@tiptap/react';
import { inks, isInk } from '@/core/writing';
import { Icon } from '@/ui/icons/Icon';
import styles from './InkTools.module.css';

/** Inline controls preserve the browser selection and the iOS keyboard. */
export function InkTools({ editor }: { editor: Editor }) {
  const [choosing, setChoosing] = useState(false);
  const shade = useEditorState({
    editor, selector: ({ editor: current }) => current.getAttributes('classicInk').shade as unknown,
  });
  const commands = () => editor.chain().focus(undefined, { scrollIntoView: false });
  return (
    <div className={styles.tools} onPointerDown={event => event.preventDefault()} onMouseDown={event => event.preventDefault()}>
      <button type="button" aria-label="Tintas clásicas" title="Tintas clásicas" aria-expanded={choosing}
        data-writing-ink={isInk(shade) ? shade : undefined} onClick={() => setChoosing(!choosing)}>
        <Icon name={choosing ? 'back' : 'edit'} size={20} />
      </button>
      {choosing && <>
        {Object.entries(inks).map(([key, name]) => (
          <button key={key} type="button" title={name} aria-label={name} aria-pressed={shade === key}
            onClick={() => { commands().setMark('classicInk', { shade: key }).run(); setChoosing(false); }}>
            <span data-writing-ink={key} />
          </button>
        ))}
        <button type="button" aria-label="Quitar tinta del fragmento" title="Quitar tinta del fragmento"
          onClick={() => { commands().unsetMark('classicInk').run(); setChoosing(false); }}>
          <Icon name="noColor" size={18} />
        </button>
      </>}
      <button type="button" aria-label="Insertar separador ornamental" title="Insertar separador ornamental"
        onClick={() => commands().setHorizontalRule().run()}>
        <svg width="24" height="20" viewBox="0 0 32 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <path d="M1 10h11l4-4 4 4h11M12 10l4 4 4-4M12 10C7-1 2 7 8 7M20 10c5 11 10 3 4 3" />
        </svg>
      </button>
    </div>
  );
}
