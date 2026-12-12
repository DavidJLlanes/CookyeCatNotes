import { EditorContent, useEditor } from '@tiptap/react';
import { useEffect, useRef, useState } from 'react';
import { type DayKey } from '@/core/agenda';
import { deepEqual } from '@/core/noteMerge';
import { documentSnapshot, snapshotText } from '@/features/editor/documentSnapshot';
import { createExtensions } from '@/features/editor/extensions';
import { WritingBar } from '@/features/editor/FormatBar';
import prose from '@/features/editor/Prose.module.css';
import { useNotes } from '@/features/notes/notesStore';
import { dayNoteId } from '@/core/agenda';
import { t } from '@/i18n';
import { ensureDay, pageOf } from './agendaActions';
import styles from './DayBody.module.css';

/**
 * The written part of a day's sheet: the same rich text as any note (headings,
 * lists, checkboxes, highlights). The note behind it is only created when the
 * first character is typed.
 */
export function DayBody({ day }: { day: DayKey }) {
  const doc = useNotes((s) => s.notes[dayNoteId(day)]?.doc);
  const applied = useRef(doc);
  const [focused, setFocused] = useState(false);

  const editor = useEditor({
    extensions: createExtensions(t.agenda.pageHint),
    content: doc,
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    editorProps: { attributes: { class: `${prose.prose} ${styles.prose}`, spellcheck: 'true' } },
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
    if (!editor || !doc || doc === applied.current || deepEqual(doc, applied.current)) return;
    applied.current = doc;
    if (!editor.isFocused || !pageOf(day)) editor.commands.setContent(doc, { emitUpdate: false });
  }, [doc, editor, day]);

  if (!editor) return null;
  return (
    <div className={styles.wrap}>
      {focused && (
        <div className={styles.bar}>
          <WritingBar editor={editor} />
        </div>
      )}
      <EditorContent editor={editor} className={styles.body} />
    </div>
  );
}
