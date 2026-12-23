import { useTilt } from '@/features/physical/tilt';
import { Catalog, CatalogModes, type CatalogMode } from '@/features/period/Catalog';
import { motion } from 'motion/react';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { editedAt, isNoteEmpty, type Note, type NotePatch } from '@/core/note';
import { displayTitle, markedPassages, type ContentFilter } from '@/core/content';
import { Board, type BoardGroup } from '@/features/board/Board';
import { stackItems, saveStack, type WallItem } from '@/features/board/stacks';
import { StackDialog } from '@/features/board/StackDialog';
import type { SwipeActions } from '@/features/board/swipe';
import type { LayoutMode } from '@/features/board/layout';
import { usePinchViews } from '@/features/board/usePinchViews';
import { useSettings } from '@/features/settings/settingsStore';
import { sectionMeta } from '@/features/shell/navigation';
import { rectOf, useUi } from '@/features/shell/uiStore';
import { useUnlocked, usePrivacy } from '@/features/privacy/privacyStore';
import { ExportDialog } from '@/features/share/ExportDialog';
import { pruneThumbs } from '@/features/media/thumbs';
import { t } from '@/i18n';
import { Button } from '@/ui/Controls';
import { Icon } from '@/ui/icons/Icon';
import { Sheet, SheetActions } from '@/ui/Sheet';
import { useIsMobile } from '@/ui/useMediaQuery';
import { CookieCat } from '@/ui/brand/CookieCat';
import { estimateCardHeight } from '@/features/board/heights';
import { cardShape } from './cardShape';
import { Composer } from './Composer';
import { Greeting } from './Greeting';
import { NoteCard } from './NoteCard';
import { NoteBoundary } from '@/app/ErrorBoundary';
import { noteActions } from './noteActions';
import { useNotes } from './notesStore';
import { useWallNotes } from './useWallNotes';
import { sectionKey, selectSection, timelineBucket, type TimelineBucket } from './selectors';
import { FilterBar } from './FilterBar';
import styles from './NotesView.module.css';
import wall from '@/features/board/Wall.module.css';

const BUCKETS: TimelineBucket[] = ['today', 'yesterday', 'thisWeek', 'earlier'];
const FILTERS: [ContentFilter, string][] = [
  ['all', 'Todas'],
  ['text', 'Texto'],
  ['list', 'Listas'],
  ['photo', 'Fotos'],
  ['audio', 'Audios'],
  ['marked', 'Subrayados'],
];

const GHOSTS = [3, 5, 2, 4, 3, 6, 2, 4];

/** Card shapes while the library loads, shown only if loading takes longer than a blink. */
function LoadingShapes() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setShow(true), 260);
    return () => window.clearTimeout(id);
  }, []);
  if (!show) return null;
  return (
    <div className={styles.skeleton} aria-hidden="true">
      {GHOSTS.map((lines, i) => (
        <div key={i} className={styles.ghostCard} style={{ animationDelay: `${i * 40}ms` }}>
          {Array.from({ length: lines }, (_, j) => (
            <div key={j} className={styles.ghostLine} style={{ width: j ? `${70 + ((i * 7 + j * 13) % 30)}%` : undefined }} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function NotesView() {
  useTilt();
  const notes = useWallNotes(),
    labels = useNotes((s) => s.labels),
    hydrated = useNotes((s) => s.hydrated);
  const section = useUi((s) => s.section),
    typed = useUi((s) => s.query),
    editingId = useUi((s) => s.editor?.noteId);
  // The search box answers at once; filtering the wall yields to typing.
  const query = useDeferredValue(typed);
  const view = useSettings((s) => s.view),
    sort = useSettings((s) => s.sort);
  const unlocked = useUnlocked();
  const mobile = useIsMobile();
  const [filter, setFilter] = useState<ContentFilter>('all'),
    [labelId, setLabelId] = useState('');
  const [catalog, setCatalog] = useState<{ section: string; mode: CatalogMode } | null>(null);
  const [selected, setSelected] = useState<string[]>([]),
    [selecting, setSelecting] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [stackIds, setStackIds] = useState<string[] | null>(null);
  const [exportIds, setExportIds] = useState<string[] | null>(null);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [labelPicker, setLabelPicker] = useState(false),
    [newLabel, setNewLabel] = useState('');
  const pinchRef = useRef<HTMLDivElement>(null),
    pinch = usePinchViews(pinchRef);
  const label = section.kind === 'label' ? labels.find((l) => l.id === section.labelId) : undefined;
  const meta = sectionMeta(section, label?.name),
    key = sectionKey(section);
  useEffect(() => {
    setSelected([]);
    setSelecting(false);
    setLabelId('');
  }, [key]);
  // Once per launch, when idle: drop wall thumbnails of photos that are gone.
  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      const keep = new Set(Object.values(useNotes.getState().notes).flatMap((n) => n.media?.map((m) => m.id) ?? []));
      void pruneThumbs(keep);
    }, 8000);
    return () => clearTimeout(timer);
  }, [hydrated]);
  const composingId = useUi((s) => (s.editor?.isNew ? s.editor.noteId : null));
  // The open note keeps its place on the wall while you edit it, so closing
  // lands exactly where you opened it; «recent» moves it once it's back.
  const frozen = useRef<{ id: string; at: number } | null>(null);
  if (!editingId) frozen.current = null;
  else if (frozen.current?.id !== editingId && notes[editingId])
    frozen.current = { id: editingId, at: editedAt(notes[editingId]) };
  const frozenAt = frozen.current?.at;
  const { pinned, others } = useMemo(() => {
    // A brand-new note stays off the wall until it has something in it, so
    // opening the composer doesn't shove every card down (and back on discard).
    const composing = composingId ? notes[composingId] : undefined;
    const source =
      composing && isNoteEmpty(composing)
        ? Object.fromEntries(Object.entries(notes).filter(([id]) => id !== composingId))
        : { ...notes };
    const open = editingId ? source[editingId] : undefined;
    if (open && frozenAt !== undefined) source[open.id] = { ...open, editedAt: frozenAt };
    const real = (n: Note): Note => notes[n.id] ?? n;
    const picked = selectSection(source, section, query, { filter, labelId, sort, unlocked });
    return { pinned: picked.pinned.map(real), others: picked.others.map(real) };
  }, [notes, section, query, filter, labelId, sort, unlocked, composingId, editingId, frozenAt]);
  const visible = [...pinned, ...others],
    count = visible.length;
  const chosen = selected.filter((id) => !!notes[id]);
  const groups = useMemo<BoardGroup<WallItem>[]>(() => {
    if (view === 'timeline') {
      const all = [...pinned, ...others].sort((a, b) => editedAt(b) - editedAt(a));
      return BUCKETS.map((b) => ({
        key: b,
        title: t.timeline[b],
        items: stackItems(
          all.filter((n) => timelineBucket(editedAt(n)) === b),
          expanded,
          false,
        ),
        reorderable: false,
      }));
    }
    const group = !query && filter === 'all' && !labelId && section.kind !== 'trash';
    const reorderable = !selecting && ['notes', 'archive', 'label'].includes(section.kind);
    const wallItems = stackItems([...pinned, ...others], expanded, group);
    const isPinned = (item: WallItem) => item.members?.some((n) => n.pinned) ?? item.note.pinned;
    return [
      {
        key: 'pinned',
        title: pinned.length ? t.sections.pinned : undefined,
        items: wallItems.filter(isPinned),
        reorderable,
      },
      {
        key: 'others',
        title:
          others.length && pinned.length + others.length > 0 && !['trash', 'reminders'].includes(section.kind)
            ? sort === 'recent'
              ? 'Editadas recientemente'
              : 'Orden personal'
            : undefined,
        items: wallItems.filter((item) => !isPinned(item)),
        reorderable,
      },
    ];
  }, [pinned, others, view, expanded, filter, query, labelId, section.kind, selecting, sort]);
  const items = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const byIdRef = useRef(byId);
  byIdRef.current = byId;
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const mode: LayoutMode = view === 'timeline' ? 'list' : view;
  const toggle = useCallback((ids: string[]) => {
    setSelecting(true);
    setSelected((current) =>
      ids.every((id) => current.includes(id))
        ? current.filter((id) => !ids.includes(id))
        : [...new Set([...current, ...ids])],
    );
  }, []);
  const cancelSelection = useCallback(() => {
    setSelected([]);
    setSelecting(false);
  }, []);
  const toggleStack = useCallback((id: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const renderItem = useCallback(
    (item: WallItem, m: LayoutMode) => {
      const { note, members } = item,
        ids = members?.map((n) => n.id) ?? [note.id],
        checked = ids.every((id) => selectedSet.has(id));
      return (
        <div
          data-note-id={members ? undefined : note.id}
          data-stack-id={members ? note.stack?.id : undefined}
          className={wall.card}
          data-selecting={selecting || undefined}
          data-selected={checked || undefined}
        >
          {members ? (
            <div className={wall.stack}>
              <div className={wall.stackHeader}>
                <Icon name="stack" />
                <strong>{note.stack?.name}</strong>
                <span>{members.length}</span>
              </div>
              <div className={wall.cover}>
                <NoteBoundary noteId={note.id}>
                  <NoteCard note={note} mode={m} labels={labels} selecting />
                </NoteBoundary>
              </div>
              <div className={wall.actions} data-card-control>
                <button type="button" onClick={() => toggleStack(note.stack!.id)}>
                  {expanded.has(note.stack!.id) ? 'Recoger' : 'Desplegar'}
                </button>
                <button
                  type="button"
                  aria-label="Editar pila"
                  onClick={() =>
                    setStackIds(
                      Object.values(useNotes.getState().notes)
                        .filter((n) => n.stack?.id === note.stack?.id && n.trashedAt === null)
                        .map((n) => n.id),
                    )
                  }
                >
                  <Icon name="more" size={18} />
                </button>
              </div>
            </div>
          ) : (
            <NoteBoundary noteId={note.id}>
              <NoteCard
                note={note}
                mode={m}
                labels={labels}
                highlight={query}
                showTime={view === 'list' || view === 'timeline'}
                selecting={selecting}
              />
            </NoteBoundary>
          )}
          <button
            type="button"
            className={wall.select}
            data-active={selecting || undefined}
            aria-label={(checked ? 'Desmarcar ' : 'Seleccionar ') + displayTitle(note, unlocked)}
            aria-pressed={checked}
            onClick={() => toggle(ids)}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <Icon name="check" size={15} />
          </button>
        </div>
      );
    },
    [selectedSet, selecting, labels, expanded, query, view, unlocked, toggle, toggleStack],
  );
  const renderHeader = useCallback((title: string) => <h2 className={styles.groupTitle}>{title}</h2>, []);
  const open = useCallback(
    (item: WallItem, el: HTMLElement) => {
      if (selecting) return toggle(item.members?.map((n) => n.id) ?? [item.id]);
      if (item.members) return toggleStack(item.note.stack!.id);
      useUi.getState().openEditor(item.note.id, rectOf(el));
    },
    [selecting, toggle, toggleStack],
  );
  const swipeFor = useCallback(
    (item: WallItem): SwipeActions | undefined => {
      if (item.members || selecting) return undefined;
      const note = item.note;
      const trash = {
        icon: 'trash' as const,
        label: t.note.trash,
        color: '#c83e49',
        run: () => noteActions.trash(note.id),
      };
      if (note.trashedAt !== null)
        return {
          right: { icon: 'restore', label: t.note.restore, color: '#2857de', run: () => noteActions.restore(note.id) },
          left: { ...trash, label: t.note.deleteForever, run: () => noteActions.deleteForever(note.id) },
        };
      return {
        right: {
          icon: note.archived ? 'unarchive' : 'archive',
          label: note.archived ? t.note.unarchive : t.note.archive,
          color: '#278674',
          run: () => (note.archived ? noteActions.unarchive(note.id) : noteActions.archive(note.id)),
        },
        left: trash,
      };
    },
    [selecting],
  );
  const reorder = useCallback((_group: string, ids: string[]) => {
    const fullIds = [...new Set(ids.flatMap((id) => byIdRef.current.get(id)?.members?.map((n) => n.id) ?? [id]))];
    useSettings.getState().set('sort', 'manual');
    useNotes.getState().reorder(fullIds);
  }, []);
  const groupNotes = useCallback((source: string, target: string) => {
    const a = byIdRef.current.get(source),
      b = byIdRef.current.get(target);
    if (!a || !b || a.note.id === b.note.id) return;
    const currentNotes = useNotes.getState().notes;
    const stackId = b.note.stack?.id;
    const groupsToJoin = new Set([a.note.stack?.id, stackId].filter(Boolean));
    const ids = Object.values(currentNotes)
      .filter(
        (n) =>
          n.trashedAt === null &&
          (n.id === a.note.id || n.id === b.note.id || (n.stack && groupsToJoin.has(n.stack.id))),
      )
      .map((n) => n.id);
    const previous = new Map(ids.map((id) => [id, currentNotes[id]?.stack ?? null]));
    saveStack(ids, b.note.stack?.name ?? 'Pila de notas', b.note.stack?.coverId ?? b.note.id, stackId);
    useUi.getState().toast('Pila creada', {
      label: t.toast.undo,
      run: () => useNotes.getState().updateMany(ids, (n) => ({ stack: previous.get(n.id) ?? null })),
    });
  }, []);
  function bulk(change: (n: Note) => NotePatch, message: string, exit?: 'trash' | 'archive') {
    const before = chosen.map((id) => notes[id]!);
    if (exit) noteActions.hintMany(chosen, exit);
    useNotes.getState().updateMany(chosen, change);
    setSelected([]);
    setSelecting(false);
    useUi.getState().toast(message, {
      label: 'Deshacer',
      run: () => {
        const original = new Map(before.map((n) => [n.id, n]));
        useNotes.getState().updateMany(
          before.map((n) => n.id),
          (n) => {
            const previous = original.get(n.id)!;
            const patch = change(previous),
              undo: NotePatch = {};
            for (const key of Object.keys(patch) as (keyof NotePatch)[]) Object.assign(undo, { [key]: previous[key] });
            return undo;
          },
        );
      },
    }, undefined, exit === 'archive' ? 'archive' : undefined);
  }
  async function share() {
    if (chosen.some((id) => notes[id]?.locked) && !(await usePrivacy.getState().unlock())) return;
    setExportIds(chosen);
  }
  const addLabel = (id: string) => {
    useNotes.getState().updateMany(chosen, (n) => ({ labels: [...new Set([...n.labels, id])] }));
  };
  // Nothing to sort through: keep the empty wall calm (just the cat).
  const showFilters = (hydrated && count > 0) || filter !== 'all' || !!labelId || selecting;
  const archive = section.kind === 'archive';
  const canBrowse = (archive || section.kind === 'notes' || section.kind === 'label') &&
    !selecting && filter !== 'marked' && count > 0;
  const catalogMode = canBrowse && catalog?.section === key ? catalog.mode : 'wall';
  const filterBar = showFilters ? (
    <FilterBar
      compact={mobile}
      filters={FILTERS}
      filter={filter}
      onFilter={setFilter}
      labels={labels}
      labelId={labelId}
      onLabel={setLabelId}
      selecting={selecting}
      onToggleSelect={() => {
        setSelecting(!selecting);
        setSelected([]);
      }}
    />
  ) : null;
  return (
    <motion.div
      ref={pinchRef}
      className={styles.view}
      style={{ scale: pinch.scale, originX: pinch.originX, originY: pinch.originY }}
    >
      {section.kind === 'notes' && !query ? (
        <Greeting aside={mobile && filterBar} />
      ) : (
        <div className={styles.head}>
          <h1 className={styles.sectionTitle}>{meta.title}</h1>
          {mobile && filterBar}
        </div>
      )}
      {/* On phones the island's raised + creates notes (hold it for list, photo or voice). */}
      {!mobile && ['notes', 'label'].includes(section.kind) && !query && <Composer labelId={label?.id} />}
      {!mobile && filterBar}
      {canBrowse && <CatalogModes mode={catalogMode} archive={archive}
        choose={mode => setCatalog({ section: key, mode })} />}
      {selecting && (
        <div className={wall.selection} role="toolbar" aria-label="Acciones de selección">
          <div className={wall.selectionHeader}>
            <div className={wall.selectionCount}>
              <span>SELECCIÓN</span>
              <strong>
                {chosen.length} {chosen.length === 1 ? 'nota' : 'notas'}
              </strong>
            </div>
            <button
              className={wall.selectionClear}
              type="button"
              disabled={!chosen.length}
              onClick={() => setSelected([])}
            >
              Desmarcar todas
            </button>
            <button
              className={wall.selectionClose}
              type="button"
              aria-label="Terminar selección"
              onClick={cancelSelection}
            >
              <Icon name="close" size={19} />
            </button>
          </div>
          <div className={wall.selectionActions}>
            <button type="button" onClick={() => setSelected(visible.map((n) => n.id))}>
              <Icon name="selectNotes" size={20} />
              <span>Todas</span>
            </button>
            <button
              type="button"
              disabled={!chosen.length}
              onClick={() =>
                bulk(
                  () => ({ pinned: !chosen.every((id) => notes[id]?.pinned), archived: false }),
                  'Notas actualizadas',
                )
              }
            >
              <Icon name="pin" size={20} />
              <span>{chosen.length && chosen.every((id) => notes[id]?.pinned) ? 'Desfijar' : 'Fijar'}</span>
            </button>
            <button type="button" disabled={!chosen.length} onClick={() => setLabelPicker(true)}>
              <Icon name="label" size={20} />
              <span>Etiquetas</span>
            </button>
            <button
              type="button"
              disabled={chosen.length < 2 || section.kind === 'trash'}
              onClick={() => setStackIds(chosen)}
            >
              <Icon name="stack" size={20} />
              <span>Pila</span>
            </button>
            <button
              type="button"
              disabled={!chosen.length}
              onClick={() => bulk((n) => ({ archived: !n.archived, pinned: false }), 'Archivo actualizado', 'archive')}
            >
              <Icon name="archive" size={20} />
              <span>Archivar / recuperar</span>
            </button>
            <button type="button" disabled={!chosen.length} onClick={() => void share()}>
              <Icon name="download" size={20} />
              <span>Compartir</span>
            </button>
            <button
              className={wall.selectionDanger}
              type="button"
              disabled={!chosen.length}
              onClick={() =>
                bulk(
                  (n) => ({ trashedAt: n.trashedAt === null ? Date.now() : null, pinned: false }),
                  'Papelera actualizada',
                  section.kind === 'trash' ? undefined : 'trash',
                )
              }
            >
              <Icon name={section.kind === 'trash' ? 'restore' : 'trash'} size={20} />
              <span>{section.kind === 'trash' ? 'Restaurar' : 'Papelera'}</span>
            </button>
          </div>
        </div>
      )}
      {section.kind === 'trash' && count > 0 && (
        <div className={styles.trashBar}>
          <span>{t.trash.notice}</span>
          <Button variant="ghost" icon="trash" onClick={() => setConfirmEmpty(true)}>
            {t.trash.empty}
          </Button>
        </div>
      )}
      {filter === 'marked' ? (
        <div className={wall.excerpts}>
          {visible.flatMap((note) =>
            markedPassages(note.doc).map((excerpt) => (
              <button
                key={note.id + ':' + excerpt.from}
                type="button"
                onClick={(e) => useUi.getState().openEditor(note.id, rectOf(e.currentTarget), false, excerpt)}
              >
                <small>{displayTitle(note, unlocked)}</small>
                <blockquote>{excerpt.text}</blockquote>
              </button>
            )),
          )}
        </div>
      ) : catalogMode !== 'wall' ? (
        <Catalog key={key + catalogMode} mode={catalogMode} notes={visible} unlocked={unlocked} labels={labels} />
      ) : (
        <MemoBoard
          groups={groups}
          mode={mode}
          ready={hydrated}
          labels={labels}
          unlocked={unlocked}
          view={view}
          renderItem={renderItem}
          renderHeader={renderHeader}
          onOpen={open}
          onReorder={reorder}
          onMerge={section.kind === 'trash' || selecting ? undefined : groupNotes}
          swipeFor={swipeFor}
          onToggle={toggle}
          onCancelSelection={cancelSelection}
          selectOnPress={selecting}
        />
      )}
      {!hydrated && <LoadingShapes />}
      {hydrated && count === 0 && (
        <div className={styles.empty}>
          <div className={styles.emptyArt}>
            <CookieCat size={110} scene={query || filter !== 'all' ? 'search' : meta.scene} />
            <span className={styles.ground} aria-hidden="true" />
          </div>
          <p>{query || filter !== 'all' ? t.search.noResults : meta.empty}</p>
        </div>
      )}
      {stackIds && (
        <StackDialog
          key={stackIds.join(',')}
          notes={stackIds.flatMap((id) => (notes[id] ? [notes[id]!] : []))}
          close={() => setStackIds(null)}
        />
      )}
      {exportIds && <ExportDialog ids={exportIds} close={() => setExportIds(null)} />}
      <Sheet open={confirmEmpty} onClose={() => setConfirmEmpty(false)} title={t.trash.confirmTitle} width={380}>
        <div className={wall.form}>
          <p>{count === 1 ? t.trash.confirmOne : t.trash.confirmMany.replace('{n}', String(count))}</p>
          <SheetActions>
            <Button variant="ghost" onClick={() => setConfirmEmpty(false)}>
              {t.common.cancel}
            </Button>
            <Button
              variant="danger"
              icon="trash"
              onClick={() => {
                setConfirmEmpty(false);
                noteActions.emptyTrash();
              }}
            >
              {t.trash.confirm}
            </Button>
          </SheetActions>
        </div>
      </Sheet>
      <Sheet open={labelPicker} onClose={() => setLabelPicker(false)} title="Etiquetas de la selección">
        <div className={wall.form}>
          {labels.map((l) => (
            <label key={l.id} className={wall.labelRow}>
              <input
                type="checkbox"
                checked={chosen.every((id) => notes[id]?.labels.includes(l.id))}
                onChange={(e) =>
                  e.target.checked
                    ? addLabel(l.id)
                    : useNotes.getState().updateMany(chosen, (n) => ({ labels: n.labels.filter((id) => id !== l.id) }))
                }
              />
              {l.name}
            </label>
          ))}
          <form
            className={wall.actions}
            onSubmit={(e) => {
              e.preventDefault();
              if (!newLabel.trim()) return;
              addLabel(useNotes.getState().createLabel(newLabel).id);
              setNewLabel('');
            }}
          >
            <input
              aria-label="Nueva etiqueta"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Nueva etiqueta"
            />
            <button type="submit">Añadir</button>
          </form>
          <button type="button" onClick={() => setLabelPicker(false)}>
            Listo
          </button>
        </div>
      </Sheet>
    </motion.div>
  );
}

function MemoBoard({
  groups,
  mode,
  ready,
  labels,
  unlocked,
  view,
  renderItem,
  renderHeader,
  onOpen,
  onReorder,
  onMerge,
  swipeFor,
  onToggle,
  onCancelSelection,
  selectOnPress,
}: {
  groups: BoardGroup<WallItem>[];
  mode: LayoutMode;
  ready: boolean;
  labels: { name: string }[];
  unlocked: boolean;
  view: string;
  renderItem: (item: WallItem, mode: LayoutMode) => React.ReactNode;
  renderHeader: (title: string) => React.ReactNode;
  onOpen: (item: WallItem, el: HTMLElement) => void;
  onReorder: (group: string, ids: string[]) => void;
  onMerge?: (source: string, target: string) => void;
  swipeFor: (item: WallItem) => SwipeActions | undefined;
  onToggle: (ids: string[]) => void;
  onCancelSelection: () => void;
  selectOnPress: boolean;
}) {
  const labelsVersion = useMemo(() => labels.map((l) => l.name).join('|'), [labels]);
  const itemVersion = useCallback(
    (item: WallItem) =>
      [
        item.note.updatedAt,
        item.members?.map((n) => n.id).join(','),
        item.note.stack?.name,
        labelsVersion,
        unlocked,
        view,
      ].join(':'),
    [labelsVersion, unlocked, view],
  );
  const estimateHeight = useCallback(
    (item: WallItem, columnWidth: number, m: LayoutMode) =>
      estimateCardHeight(cardShape(item.note, unlocked, view === 'list' || view === 'timeline'), columnWidth, m) +
      (item.note.seal && (!item.note.locked || unlocked) ? 44 : 0),
    [unlocked, view],
  );
  const onSelect = useCallback(
    (item: WallItem) => onToggle(item.members?.map((n) => n.id) ?? [item.note.id]),
    [onToggle],
  );
  return (
    <Board
      groups={groups}
      mode={mode}
      ready={ready}
      itemVersion={itemVersion}
      estimateHeight={estimateHeight}
      renderItem={renderItem}
      renderHeader={renderHeader}
      onOpen={onOpen}
      onReorder={onReorder}
      onMerge={onMerge}
      swipeFor={swipeFor}
      onSelect={onSelect}
      onSelectCancel={onCancelSelection}
      selectOnPress={selectOnPress}
    />
  );
}
