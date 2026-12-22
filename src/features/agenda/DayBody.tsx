import { Inscription, manuscript } from '@/features/writing/Manuscript';
import { Handwriting } from '@/features/writing/PenPad';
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
import { ensureDay, pageOf } from './agendaActions';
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
      const page = ensureDay(day);
      useNotes.getState().setDoc(page.id, next, snapshotText(next));
    },
  });

  // Text that arrives from elsewhere (another device, a note sent to this day).
  useEffect(() => {
    if (!editor) return;
    const id = dayNoteId(day);
    return useNotes.subscribe((s, before) => {
      const doc = s.notes[id]?.doc;
      if (!doc || doc === before.notes[id]?.doc || doc === applied.current || deepEqual(doc, applied.current)) return;
      applied.current = doc;
      if (!editor.isFocused || !pageOf(day)) editor.commands.setContent(doc, { emitUpdate: false });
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
        {!!note?.handwriting?.length && <Handwriting strokes={note.handwriting} />}
      </div>
    </div>
  );
}
