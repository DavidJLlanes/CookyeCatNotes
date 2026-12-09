import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useMemo, useRef } from 'react';
import type { Note } from '@/core/note';
import { Board, type BoardGroup } from '@/features/board/Board';
import type { SwipeActions } from '@/features/board/swipe';
import type { LayoutMode } from '@/features/board/layout';
import { usePinchViews } from '@/features/board/usePinchViews';
import { useSettings } from '@/features/settings/settingsStore';
import { sectionMeta } from '@/features/shell/navigation';
import { rectOf, useUi } from '@/features/shell/uiStore';
import { t } from '@/i18n';
import { Button } from '@/ui/Controls';
import { Icon3D } from '@/ui/icons/Icon3D';
import { spring } from '@/ui/motion';
import { CookieCat, type CatScene } from '@/ui/brand/CookieCat';
import { Composer } from './Composer';
import { Greeting } from './Greeting';
import { NoteCard } from './NoteCard';
import { noteActions } from './noteActions';
import { useNotes } from './notesStore';
import { sectionKey, selectSection, timelineBucket, type TimelineBucket } from './selectors';
import styles from './NotesView.module.css';

const BUCKETS: TimelineBucket[] = ['today', 'yesterday', 'thisWeek', 'earlier'];

export function NotesView() {
  const notes = useNotes((s) => s.notes);
  const labels = useNotes((s) => s.labels);
  const hydrated = useNotes((s) => s.hydrated);
  const section = useUi((s) => s.section);
  const query = useUi((s) => s.query);
  const pinchRef = useRef<HTMLDivElement>(null);
  const pinch = usePinchViews(pinchRef);
  const editingId = useUi((s) => s.editor?.noteId);
  const view = useSettings((s) => s.view);

  const label = section.kind === 'label' ? labels.find((l) => l.id === section.labelId) : undefined;
  const meta = sectionMeta(section, label?.name);
  const { pinned, others } = useMemo(() => selectSection(notes, section, query), [notes, section, query]);

  const groups: BoardGroup<Note>[] = useMemo(() => {
    if (view === 'timeline') {
      const all = [...pinned, ...others].sort((a, b) => b.updatedAt - a.updatedAt);
      return BUCKETS.map((b) => ({
        key: b,
        title: t.timeline[b],
        items: all.filter((n) => timelineBucket(n.updatedAt) === b),
        reorderable: false,
      }));
    }
    const reorderable = section.kind === 'notes' || section.kind === 'archive' || section.kind === 'label';
    return [
      { key: 'pinned', title: pinned.length ? t.sections.pinned : undefined, items: pinned, reorderable },
      { key: 'others', title: pinned.length && others.length ? t.sections.others : undefined, items: others, reorderable },
    ];
  }, [view, pinned, others, section.kind]);

  const mode: LayoutMode = view === 'timeline' ? 'list' : view;
  const count = pinned.length + others.length;
  const canCompose = section.kind === 'notes' || section.kind === 'label';

  const renderItem = useCallback(
    (note: Note, m: LayoutMode) => (
      <div data-note-id={note.id} className={styles.cardWrap} data-ghost={note.id === editingId || undefined}>
        <NoteCard note={note} mode={m} labels={labels} highlight={query} showTime={view === 'list' || view === 'timeline'} />
      </div>
    ),
    [labels, editingId, query, view],
  );

  const renderHeader = useCallback(
    (title: string) => <h2 className={styles.groupTitle} data-timeline={view === 'timeline' || undefined}>{title}</h2>,
    [view],
  );

  const onOpen = useCallback((note: Note, el: HTMLElement) => {
    useUi.getState().openEditor(note.id, rectOf(el.querySelector('[data-note-id]') ?? el));
  }, []);

  const swipeFor = useCallback((note: Note): SwipeActions => {
    const archive = { icon: 'archive' as const, label: t.note.archive, color: 'linear-gradient(90deg, #2fc7a6, #129478)', run: () => noteActions.archive(note.id) };
    const unarchive = { icon: 'unarchive' as const, label: t.note.unarchive, color: 'linear-gradient(90deg, #2fc7a6, #129478)', run: () => noteActions.unarchive(note.id) };
    const trash = { icon: 'trash' as const, label: t.note.trash, color: 'linear-gradient(270deg, #f4646f, #cf3745)', run: () => noteActions.trash(note.id) };
    if (note.trashedAt !== null) {
      return {
        right: { icon: 'restore', label: t.note.restore, color: 'linear-gradient(90deg, #4a9bf5, #2569d4)', run: () => noteActions.restore(note.id) },
        left: { icon: 'trash', label: t.note.deleteForever, color: 'linear-gradient(270deg, #f4646f, #cf3745)', run: () => noteActions.deleteForever(note.id) },
      };
    }
    return { right: note.archived ? unarchive : archive, left: trash };
  }, []);

  const onReorder = useCallback((_group: string, ids: string[]) => {
    useNotes.getState().reorder(ids);
  }, []);

  return (
    <motion.div
      ref={pinchRef}
      className={styles.view}
      style={{ scale: pinch.scale, originX: pinch.originX, originY: pinch.originY }}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={sectionKey(section)}
          initial={{ opacity: 0, y: 18, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, scale: 0.97, filter: 'blur(4px)', transition: { duration: 0.16 } }}
          transition={spring.smooth}
          style={{ transformOrigin: '50% 0' }}
        >
          {section.kind !== 'notes' && (
            <div className={styles.sectionHeader}>
              <Icon3D name={meta.icon} tone={meta.tone} size={44} />
              <h1 className={styles.sectionTitle}>{meta.title}</h1>
            </div>
          )}

          {section.kind === 'notes' && !query && <Greeting />}

          {canCompose && !query && <Composer labelId={label?.id} />}

          {section.kind === 'trash' && count > 0 && (
            <div className={styles.trashBar}>
              <span>{t.trash.notice}</span>
              <Button variant="ghost" icon="trash" onClick={noteActions.emptyTrash}>
                {t.trash.empty}
              </Button>
            </div>
          )}

          {hydrated && count === 0 ? (
            <EmptyState scene={query ? 'search' : meta.scene} text={query ? t.search.noResults : meta.empty} />
          ) : (
            <Board
              groups={groups}
              mode={mode}
              renderItem={renderItem}
              renderHeader={renderHeader}
              onOpen={onOpen}
              onReorder={onReorder}
              onMerge={section.kind === 'trash' ? undefined : noteActions.merge}
              swipeFor={swipeFor}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
}

function EmptyState({ scene, text }: { scene: CatScene; text: string }) {
  return (
    <motion.div
      className={styles.empty}
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={spring.bouncy}
    >
      <CookieCat size={150} scene={scene} />
      <p>{text}</p>
    </motion.div>
  );
}
