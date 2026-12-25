import { Inscription, manuscript } from '@/features/writing/Manuscript';
import { Drawing } from '@/features/writing/WritingPicker';
import type { Note } from '@/core/note';
import { EditorContent, useEditor } from '@tiptap/react';
import { useEffect, useRef, useState } from 'react';
import { deepEqual } from '@/core/noteMerge';
import { documentSnapshot, snapshotText } from '@/features/editor/documentSnapshot';
import { createExtensions } from '@/features/editor/extensions';
import { WritingBar } from '@/features/editor/FormatBar';
import prose from '@/features/editor/Prose.module.css';
import { useNotes } from '@/features/notes/notesStore';
import { dayNoteId, type DayKey } from '@/core/agenda';
import { Icon } from '@/ui/icons/Icon';
import { longDate } from './format';
import { t } from '@/i18n';
import { ensureDay } from './agendaActions';
import styles from './DayBody.module.css';

/**
 * The written part of a day's sheet: the same rich text as any note (headings,
 * lists, checkboxes, highlights). The note behind it is only created when the
 * first character is typed.
 */
export function DayBody({ day, note }: { day: DayKey; note?: Note }) {
  // Read once for the first render; later changes are applied by the subscription below, without re-rendering.
  const [initial] = useState(() => useNotes.getState().notes[dayNoteId(day)]?.doc);
  const applied = useRef(initial);
  /** This editor is saving its own text. */
  const writing = useRef(false);
  const [focused, setFocused] = useState(false);

  const editor = useEditor({
    extensions: createExtensions(t.agenda.pageHint),
    content: initial,
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: { class: `${prose.prose} ${styles.prose}`, spellcheck: 'true', 'aria-label': 'Diario del día', role: 'textbox', 'aria-multiline': 'true' },
      handleScrollToSelection: () => document.documentElement.dataset.agendaWriting === 'journal',
    },
    onFocus: () => setFocused(true),
    onBlur: () => setFocused(false),
    onUpdate: ({ editor: e }) => {
      const next = documentSnapshot(e.state.doc);
      applied.current = next;
      // The first letter creates the page, blank for an instant: that is not a text to show.
      writing.current = true;
      try {
        const page = ensureDay(day);
        useNotes.getState().setDoc(page.id, next, snapshotText(next));
      } finally {
        writing.current = false;
      }
    },
  });

  // Text that arrives from elsewhere (another device, a note sent to this day).
  useEffect(() => {
    if (!editor) return;
    const id = dayNoteId(day);
    return useNotes.subscribe((s, before) => {
      if (writing.current) return;
      const doc = s.notes[id]?.doc;
      if (!doc || doc === before.notes[id]?.doc || doc === applied.current || deepEqual(doc, applied.current)) return;
      applied.current = doc;
      // Also while writing: a page left showing the old text would overwrite the new one on the next key.
      const { from, to } = editor.state.selection;
      editor.commands.setContent(doc, { emitUpdate: false });
      if (!editor.isFocused) return;
      const end = editor.state.doc.content.size;
      editor.commands.setTextSelection({ from: Math.min(from, end), to: Math.min(to, end) });
    });
  }, [editor, day]);

  if (!editor) return null;
  return (
    <div className={styles.wrap}>
      <div className={styles.heading}>
        <span className={styles.entryDate}>
          <small>Diario personal · {day.slice(0, 4)}</small>
          {longDate(day)}
        </span>
        <button
          type="button"
          aria-label="Guardar y volver a la agenda"
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => editor.view.dom.blur()}
        >
          <Icon name="check" size={18} /> Listo
        </button>
      </div>
      {focused && (
        <div className={styles.bar}>
          <WritingBar editor={editor} />
        </div>
      )}
      <div className={styles.scroll} data-writing-scroll="">
        <Inscription note={note} />
        <EditorContent editor={editor} className={styles.body} {...manuscript(note)} />
        <Drawing note={note} beforeOpen={() => editor.commands.blur()}
          save={(patch) => useNotes.getState().update(ensureDay(day).id, patch)} />
      </div>
    </div>
  );
}
