import { Inscription, manuscript, styledBody } from '@/features/writing/Manuscript';
import { Handwriting } from '@/features/writing/PenPad';
import { canBleedPhoto, Details, Fold, Folio, sheetAttributes } from '@/features/personality/Details';
import '@/ui/stationery.css';
import { memo, useLayoutEffect, useRef, useState } from 'react';
import type { Label, Note } from '@/core/note';
import { displayTitle, firstLine, toggleTask } from '@/core/content';
import { docToText, editedAt } from '@/core/note';
import { MediaView, PhotoThumb } from '@/features/media/MediaView';
import type { Photo } from '@/core/media';
import { Stitch, validSeal, WaxSeal } from '@/features/seals/WaxSeal';
import { useNotes } from './notesStore';
import { isReminderPending } from '@/core/reminder';
import type { LayoutMode } from '@/features/board/layout';
import { shortDate } from '@/features/agenda/format';
import { formatRelative, formatWhen, t, describeRepeat } from '@/i18n';
import { IconButton } from '@/ui/IconButton';
import { Icon } from '@/ui/icons/Icon';
import { LockedPreview } from '@/features/privacy/LockedPreview';
import { useUnlocked } from '@/features/privacy/privacyStore';
import { feedback } from '@/features/sound/feedback';
import { noteActions } from './noteActions';
import { Highlight, RichPreview } from './RichPreview';
import styles from './NoteCard.module.css';

interface NoteCardProps {
  note: Note;
  mode: LayoutMode;
  labels: Label[];
  /** Search query to highlight. */
  highlight?: string;
  /** Show "edited 5 min ago" (list and timeline views). */
  showTime?: boolean;
  selecting?: boolean;
}

const stop = (e: React.SyntheticEvent): void => e.stopPropagation();

export const NoteCard = memo(function NoteCard({ note, mode, labels, highlight, showTime, selecting }: NoteCardProps) {
  const reminder = note.reminder;
  const overdue = isReminderPending(reminder) && reminder.at < Date.now();
  const noteLabels = labels.filter((l) => note.labels.includes(l.id));
  const trashed = note.trashedAt !== null;
  const hasBody = Boolean(note.text) || Boolean(note.doc.content?.some((n) => n.type === 'taskList'));
  const unlocked = useUnlocked();
  const photos = note.media?.filter((m): m is Photo => m.kind === 'photo') ?? [];
  const audios = note.media?.filter((m) => m.kind === 'audio') ?? [];
  const hidden = Boolean(note.locked) && !unlocked;
  const overflow = useOverflow(hasBody && !hidden);

  const first = note.doc.content?.[0];
  const autoHeading =
    !hidden &&
    !note.title &&
    !styledBody(note) &&
    first?.type === 'paragraph' &&
    first.content?.every((n) => n.type === 'text' && !n.marks?.length) &&
    firstLine(note) === docToText({ type: 'doc', content: [first] });
  const title = note.title || (autoHeading ? displayTitle(note, unlocked) : '');
  const phrase = !!autoHeading && note.doc.content?.length === 1 && note.text.length <= 110 && !note.media?.length;
  const hasList = Boolean(
    note.doc.content?.some((n) => n.type === 'taskList' || n.type === 'bulletList' || n.type === 'orderedList'),
  );
  /**
   * What the card mostly is, so each kind gets its own rhythm: a two-line
   * note stays compact, a list or a photo gets room to breathe.
   */
  const kind: 'phrase' | 'short' | 'text' | 'list' | 'photo' = hidden
    ? 'short'
    : photos.length
      ? 'photo'
      : hasList
        ? 'list'
        : phrase
          ? 'phrase'
          : !audios.length && (note.doc.content?.length ?? 0) <= 2 && note.text.length <= 120
            ? 'short'
            : 'text';
  const toggle = (path: number[]) => {
    const store = useNotes.getState(),
      current = store.notes[note.id];
    if (current && !trashed && (!current.locked || unlocked)) {
      const nextDoc = toggleTask(current.doc, path);
      let node: { attrs?: Record<string, unknown>; content?: unknown[] } | undefined = nextDoc;
      for (const idx of path) node = (node?.content as (typeof node)[] | undefined)?.[idx];
      feedback(node?.attrs?.checked ? 'stamp' : 'soft');
      store.setDoc(note.id, nextDoc);
    }
  };

  return (
    <article
      className={styles.card}
      data-note-card=""
      {...(hidden ? {} : sheetAttributes(note))}
      data-sealed={(!hidden && validSeal(note.seal)) || undefined}
      data-mode={mode}
      data-phrase={phrase || undefined}
      data-kind={kind}
      data-pinned={note.pinned || undefined}
      data-bare-photo={
        (!hidden &&
          canBleedPhoto(note) && !note.handwriting?.length && !note.dateInscription &&
          photos.length > 0 &&
          !title &&
          !hasBody &&
          !audios.length &&
          !reminder &&
          !noteLabels.length &&
          !showTime) ||
        undefined
      }
      data-color={note.color}
      data-note-border={hidden ? undefined : note.border || undefined}
      data-paper={hidden ? undefined : note.paper || undefined}
      style={{ ['--note-bg' as string]: `var(--note-${note.color})` }}
    >
      {!hidden && <WaxSeal place="card" value={note.seal} />}
      {!hidden && <Details note={note} />}
      {!hidden && <Inscription note={note} />}
      {!hidden && photos[0] && <PhotoThumb photo={photos[0]} more={photos.length - 1} fixed={mode === 'grid'} />}
      {!hidden && audios.map((media) => <MediaView key={media.id} noteId={note.id} media={media} query={highlight} />)}
      {!hidden && title && (
        <h3 className={styles.title}>
          <Highlight text={title} query={highlight} />
        </h3>
      )}
      {hidden ? (
        <LockedPreview />
      ) : hasBody ? (
        <div className={styles.body} {...manuscript(note)} ref={overflow.ref} data-overflow={overflow.value || undefined}>
          <RichPreview
            doc={note.doc}
            omitFirst={!!autoHeading}
            maxBlocks={16}
            highlight={highlight}
            onTask={trashed || selecting ? undefined : toggle}
          />
        </div>
      ) : (
        !title && !note.media?.length && !note.handwriting?.length && <p className={styles.placeholder}>{t.note.bodyPlaceholder}</p>
      )}

      {!hidden && !!note.handwriting?.length && <Handwriting strokes={note.handwriting} />}
      {!hidden && (reminder || note.agenda?.day || noteLabels.length > 0 || showTime) && (
        <div className={styles.meta}>
          {reminder && (
            <span
              className={styles.chip}
              data-state={overdue ? 'overdue' : reminder.firedAt ? 'done' : 'pending'}
              title={describeRepeat(reminder.repeat, reminder.every) || undefined}
            >
              <Icon name={reminder.repeat !== 'none' ? 'repeat' : 'bell'} size={12} strokeWidth={2.2} />
              {formatWhen(reminder.at)}
            </span>
          )}
          {note.agenda?.day && (
            <span className={styles.chip} data-state="pending">
              <Icon name="calendar" size={12} strokeWidth={2.2} />
              {shortDate(note.agenda.day)}
            </span>
          )}
          {noteLabels.map((l) => (
            <span key={l.id} className={styles.chip} data-label>
              {l.name}
            </span>
          ))}
          {showTime && <span className={styles.time}>{formatRelative(editedAt(note))}</span>}
        </div>
      )}

      {note.locked && unlocked && (
        <span className={styles.lockBadge} aria-label={t.privacy.locked}>
          <Icon name="lockOpen" size={14} strokeWidth={2.2} />
        </span>
      )}

      {!hidden && <Folio note={note} />}

      <div className={styles.actions} onPointerDown={stop} onClick={stop}>
        {trashed ? (
          <>
            <IconButton icon="restore" label={t.note.restore} size="sm" onClick={() => noteActions.restore(note.id)} />
            <IconButton
              icon="trash"
              label={t.note.deleteForever}
              size="sm"
              sound={null}
              onClick={() => noteActions.deleteForever(note.id)}
            />
          </>
        ) : (
          <>
            <IconButton
              icon={note.pinned ? 'pinFilled' : 'pin'}
              label={note.pinned ? t.note.unpin : t.note.pin}
              size="sm"
              sound={null}
              onClick={() => noteActions.togglePin(note.id)}
            />
            <IconButton
              icon={note.archived ? 'unarchive' : 'archive'}
              label={note.archived ? t.note.unarchive : t.note.archive}
              size="sm"
              sound={null}
              onClick={() => (note.archived ? noteActions.unarchive(note.id) : noteActions.archive(note.id))}
            />
            <IconButton
              icon="trash"
              label={t.note.trash}
              size="sm"
              sound={null}
              onClick={() => noteActions.trash(note.id)}
            />
          </>
        )}
      </div>
      {!hidden && note.folded && <Fold />}
      {!hidden && note.border && <i className="note-trim" aria-hidden="true" />}
      {!hidden && <Stitch value={note.border ? null : note.stitch} />}
    </article>
  );
});

/** True when the element's content is clipped, so the fade only shows when there is more to read. */
function useOverflow(active: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !active) return;
    const check = (): void => {
      const next = el.scrollHeight > el.clientHeight + 1;
      setValue((prev) => (prev === next ? prev : next));
    };
    const ro = new ResizeObserver(check);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [active]);
  return { ref, value };
}
