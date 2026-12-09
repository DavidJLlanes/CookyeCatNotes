import { EditorContent, useEditor } from '@tiptap/react';
import { AnimatePresence, animate, motion, useMotionValue, useTransform } from 'motion/react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { displayTitle, firstLine } from '@/core/content';
import { Capture } from '@/features/media/Capture';
import { ExportDialog } from '@/features/share/ExportDialog';
import { MediaView } from '@/features/media/MediaView';
import { useSettings } from '@/features/settings/settingsStore';
import { editedAt, isNoteEmpty, type Note, type Reminder } from '@/core/note';
import { isReminderPending } from '@/core/reminder';
import { LabelPicker } from '@/features/labels/LabelPicker';
import { noteActions } from '@/features/notes/noteActions';
import { useNotes } from '@/features/notes/notesStore';
import { ReminderPicker } from '@/features/reminders/ReminderPicker';
import { reminderSetMessage } from '@/features/reminders/scheduler';
import { cornerRadius, useUi, type OriginRect } from '@/features/shell/uiStore';
import { feedback } from '@/features/sound/feedback';
import { formatFull, formatRelative, formatWhen, t } from '@/i18n';
import { IconButton } from '@/ui/IconButton';
import { Icon } from '@/ui/icons/Icon';
import { spring } from '@/ui/motion';
import { burst } from '@/ui/burst';
import { hintExit } from '@/features/board/exitHints';
import { Sheet } from '@/ui/Sheet';
import { usePrivacy, useUnlocked } from '@/features/privacy/privacyStore';
import { useIsMobile, useMediaQuery } from '@/ui/useMediaQuery';
import { ColorPicker } from './ColorPicker';
import { createExtensions } from './extensions';
import { FormatBar } from './FormatBar';
import { useKeyboardInset } from './useKeyboardInset';
import styles from './NoteEditor.module.css';

type Panel = 'color' | 'reminder' | 'labels' | 'more' | null;

export function NoteEditorHost() {
  const state = useUi((s) => s.editor);
  const locked = useNotes((s) => (state ? Boolean(s.notes[state.noteId]?.locked) : false));
  const unlocked = useUnlocked();
  const needsUnlock = Boolean(state) && locked && !unlocked;

  // Private note: ask Face ID / fingerprint first; give up closes the request.
  useEffect(() => {
    if (!needsUnlock) return;
    let alive = true;
    void usePrivacy
      .getState()
      .unlock()
      .then((ok) => {
        if (alive && !ok) useUi.getState().closeEditor();
      });
    return () => {
      alive = false;
    };
  }, [needsUnlock, state?.noteId]);

  if (!state || needsUnlock) return null;
  return <NoteEditor key={state.noteId} noteId={state.noteId} origin={state.origin} isNew={state.isNew} />;
}

function cardRect(noteId: string): OriginRect | null {
  const el = document.querySelector(`[data-note-id="${CSS.escape(noteId)}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.bottom < 0 || r.top > window.innerHeight) return null;
  return { x: r.left, y: r.top, width: r.width, height: r.height, radius: cornerRadius(el) };
}

/**
 * Puts a copy of the note's card over the morphing panel, stretched to the
 * panel's own (unscaled) box: while the panel is still card-sized it looks
 * exactly like the card, so the morph never shows an empty coloured box.
 */
function mountGhost(host: HTMLElement | null, noteId: string, baseW: number, baseH: number): boolean {
  if (!host) return false;
  host.replaceChildren();
  const card = document.querySelector(`[data-note-id="${CSS.escape(noteId)}"] article`);
  if (!(card instanceof HTMLElement)) return false;
  const r = card.getBoundingClientRect();
  if (!r.width || !r.height) return false;
  const clone = card.cloneNode(true) as HTMLElement;
  clone.removeAttribute('id');
  clone.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
  Object.assign(clone.style, {
    width: r.width + 'px',
    height: r.height + 'px',
    minHeight: '0',
    margin: '0',
    boxShadow: 'none',
    borderRadius: '0',
    transform: 'none',
  });
  host.style.width = r.width + 'px';
  host.style.height = r.height + 'px';
  host.style.transform = `scale(${baseW / r.width}, ${baseH / r.height})`;
  host.append(clone);
  return true;
}

interface NoteEditorProps {
  noteId: string;
  origin: OriginRect | null;
  isNew: boolean;
}

function NoteEditor({ noteId, origin, isNew }: NoteEditorProps) {
  const note = useNotes((s) => s.notes[noteId]);
  const labels = useNotes((s) => s.labels);
  const store = useNotes.getState();
  const mobile = useIsMobile();
  const keyboard = useKeyboardInset();
  const systemReduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const reduced = useSettings((s) => s.reducedMotion) || systemReduced;
  const fragment = useUi((s) => s.editor?.fragment);
  const [panel, setPanel] = useState<Panel>(null);
  const [exporting, setExporting] = useState(false);
  const [showFormat, setShowFormat] = useState(() => localStorage.getItem('ccn.formatbar') === '1');
  const closing = useRef(false);

  const panelRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useMotionValue(1);
  const sy = useMotionValue(1);
  const contentOpacity = useMotionValue(origin ? 0 : 1);
  const scrim = useMotionValue(0);
  /**
   * Corner radius in the panel's own (unscaled) pixels, or -1 for "use the CSS one".
   * While the panel morphs to/from a card it carries the card's rounded corners;
   * dividing by the scale keeps them round (not squashed) under scaleX ≠ scaleY.
   */
  const radius = useMotionValue(-1);
  const borderRadius = useTransform(() => {
    const r = radius.get();
    if (r < 0) return '';
    return `${r / Math.max(sx.get(), 0.01)}px / ${r / Math.max(sy.get(), 0.01)}px`;
  });
  const fade = useMotionValue(1);
  const ghostRef = useRef<HTMLDivElement>(null);
  const ghost = useMotionValue(0);
  /** Set the moment closing starts: the board below is usable right away. */
  const [leaving, setLeaving] = useState(false);
  /** Our own history.back() after closing; its popstate must be ignored. */
  const ignorePop = useRef(false);

  const editor = useEditor({
    extensions: createExtensions(t.note.bodyPlaceholder),
    content: note?.doc,
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    editorProps: { attributes: { class: styles.prose!, spellcheck: 'true' } },
    onUpdate: ({ editor: e }) => useNotes.getState().setDoc(noteId, e.getJSON() as Note['doc']),
  });

  useEffect(() => {
    if (!editor || !fragment) return;
    const max = editor.state.doc.content.size;
    editor.commands.setTextSelection({ from: Math.min(max, fragment.from), to: Math.min(max, fragment.to) });
    editor.commands.focus(undefined, { scrollIntoView: false });
    const timer = setTimeout(
      () => {
        const node = editor.view.domAtPos(editor.state.selection.from).node;
        (node instanceof Element ? node : node.parentElement)?.scrollIntoView({ block: 'nearest' });
      },
      reduced ? 0 : 240,
    );
    return () => clearTimeout(timer);
  }, [editor, fragment, reduced]);

  useEffect(() => {
    if (!editor || !note) return;
    editor.setEditable(note.trashedAt === null, false);
    if (JSON.stringify(editor.getJSON()) !== JSON.stringify(note.doc)) {
      editor.commands.setContent(note.doc, { emitUpdate: false });
    }
  }, [editor, note?.doc, note?.trashedAt]);

  // FLIP open: start exactly over the card (or button) and spring to full size.
  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    void animate(scrim, 1, { duration: 0.28 });
    if (reduced) {
      contentOpacity.set(0);
      void animate(contentOpacity, 1, { duration: 0.14 });
    } else if (origin) {
      const r = el.getBoundingClientRect();
      if (mountGhost(ghostRef.current, noteId, r.width, r.height)) {
        ghost.set(1);
        void animate(ghost, 0, { duration: 0.18, delay: 0.04, ease: 'easeIn' }).then(() => {
          if (!closing.current) ghostRef.current?.replaceChildren();
        });
      }
      x.set(origin.x - r.left);
      y.set(origin.y - r.top);
      sx.set(origin.width / r.width);
      sy.set(origin.height / r.height);
      // Grow from the card's rounded corners to the panel's own (square on mobile).
      radius.set(origin.radius);
      void animate(radius, parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, spring.smooth).then(() => {
        if (!closing.current) radius.set(-1);
      });
      void animate(x, 0, spring.smooth);
      void animate(y, 0, spring.smooth);
      void animate(sx, 1, spring.smooth);
      void animate(sy, 1, spring.smooth);
      void animate(contentOpacity, 1, { duration: 0.22, delay: 0.06 });
    } else {
      sx.set(0.92);
      sy.set(0.92);
      void animate(sx, 1, spring.bouncy);
      void animate(sy, 1, spring.bouncy);
      void animate(contentOpacity, 1, { duration: 0.2 });
    }
    if (isNew && editor) {
      // Focus now, inside the tap, so iOS opens the keyboard. A new checklist
      // made ProseMirror reject this first focus ("mismatched transaction"),
      // which crashed the app: never let it, and retry once the view settles.
      const focusEnd = (): boolean => {
        try {
          if (!editor.isDestroyed) editor.commands.focus('end', { scrollIntoView: false });
          return true;
        } catch {
          return false;
        }
      };
      if (!focusEnd()) requestAnimationFrame(() => void focusEnd());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finishClose = useCallback(
    async (opts: { toCard?: boolean } = {}) => {
      if (closing.current) return;
      closing.current = true;
      setLeaving(true);
      // The island comes back now, together with the exit, not after it.
      useUi.getState().editorLeaving(noteId);
      editor?.commands.blur();
      const current = useNotes.getState().notes[noteId];
      const discard = Boolean(current && current.trashedAt === null && isNoteEmpty(current));
      // A note that was opened and left blank never existed. It is dropped
      // only once the panel has left: dropping it first unmounted the panel
      // mid-exit, the close never finished and the phone's bottom bar stayed
      // hidden for good.
      const dropBlank = discard && isNew;
      if (discard && !dropBlank) {
        // An existing note that was emptied goes to the trash, never straight to oblivion.
        hintExit(noteId, 'trash');
        useNotes.getState().trash(noteId);
        useUi.getState().toast(t.toast.emptyDiscarded, {
          label: t.toast.undo,
          run: () => useNotes.getState().restore(noteId),
        });
      }
      void useNotes.getState().flush();
      feedback('soft');

      const el = panelRef.current;
      // The note left this view (archived, trashed, discarded): don't fly into its departing card.
      const target = discard || opts.toCard === false ? null : cardRect(noteId);
      // A quick, deterministic exit (iOS-like curve) instead of waiting for a spring to settle.
      const exit = { duration: 0.28, ease: [0.32, 0.72, 0, 1] } as const;
      void animate(scrim, 0, { duration: 0.22 });
      void animate(contentOpacity, 0, { duration: 0.14 });
      const motionDone = (async () => {
        if (reduced) {
          await animate(fade, 0, { duration: 0.12 });
        } else if (el && target) {
          const r = el.getBoundingClientRect();
          const cur = { x: x.get(), y: y.get() };
          // r already includes the current transform; compute against the untransformed box.
          const baseLeft = r.left - cur.x;
          const baseTop = r.top - cur.y;
          const baseW = r.width / sx.get();
          const baseH = r.height / sy.get();
          // The card's face fades in as the panel lands, so it hands over to the real card.
          if (mountGhost(ghostRef.current, noteId, baseW, baseH)) {
            ghost.set(0);
            void animate(ghost, 1, { duration: 0.13, ease: 'easeOut' });
          }
          // Land with the card's own rounded corners, never a square box over a round card.
          if (radius.get() < 0) radius.set(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0);
          // The wall may still be settling (desktop: it takes its room back as
          // the panel leaves), so aim at where the card is on every frame.
          const from = { x: x.get(), y: y.get(), sx: sx.get(), sy: sy.get(), r: radius.get() };
          let aim = target;
          const mix = (a: number, b: number, p: number): number => a + (b - a) * p;
          await animate(0, 1, {
            ...exit,
            onUpdate: (p) => {
              aim = cardRect(noteId) ?? aim;
              x.set(mix(from.x, aim.x - baseLeft, p));
              y.set(mix(from.y, aim.y - baseTop, p));
              sx.set(mix(from.sx, aim.width / baseW, p));
              sy.set(mix(from.sy, aim.height / baseH, p));
              radius.set(mix(from.r, aim.radius, p));
            },
          });
        } else {
          await Promise.all([animate(sx, 0.92, exit), animate(sy, 0.92, exit), animate(fade, 0, { duration: 0.2 })]);
        }
      })();
      // Whatever happens to the animation (interrupted, page hidden, panel
      // gone), the editor always ends up closed.
      try {
        await Promise.race([motionDone, new Promise((resolve) => window.setTimeout(resolve, 700))]);
      } catch {
        // The exit is cosmetic: closing must never depend on it.
      } finally {
        if (dropBlank) useNotes.getState().deleteForever([noteId]);
        if (useUi.getState().editor?.noteId === noteId) useUi.getState().closeEditor();
      }
    },
    [reduced, editor, isNew, noteId, contentOpacity, scrim, radius, sx, sy, x, y, ghost],
  );

  // Android/desktop back button closes the editor instead of leaving the app.
  const finishCloseRef = useRef(finishClose);
  finishCloseRef.current = finishClose;
  useEffect(() => {
    if ((history.state as { ccnEditor?: string } | null)?.ccnEditor !== noteId) {
      if (history.state?.ccnEditor) history.replaceState({ ccnEditor: noteId }, '');
      else history.pushState({ ccnEditor: noteId }, '');
    }
    const onPop = (): void => {
      if (ignorePop.current) {
        ignorePop.current = false;
        return;
      }
      void finishCloseRef.current();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [noteId]);

  // Close instantly; tidy the history entry afterwards (history.back() can take
  // a few hundred ms on iOS, so we never wait for it).
  const close = useCallback(
    (opts?: { toCard?: boolean }) => {
      void finishClose(opts);
      if ((history.state as { ccnEditor?: string } | null)?.ccnEditor === noteId) {
        ignorePop.current = true;
        history.back();
      }
    },
    [noteId, finishClose],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !panel) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close, panel]);

  // The browser/status bar takes the note's colour while it is open.
  const color = note?.color;
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (!meta || !color) return;
    const previous = meta.getAttribute('content');
    const value = getComputedStyle(document.documentElement).getPropertyValue(`--note-${color}`).trim();
    if (value) meta.setAttribute('content', value);
    return () => {
      if (previous) meta.setAttribute('content', previous);
    };
  }, [color]);

  // Checklist delight: a little burst of confetti when an item is ticked.
  useEffect(() => {
    const dom = editor?.view.dom;
    if (!dom) return;
    const onChange = (e: Event): void => {
      const input = e.target as HTMLInputElement;
      if (input.type !== 'checkbox') return;
      if (input.checked) {
        const r = input.getBoundingClientRect();
        burst(r.left + r.width / 2, r.top + r.height / 2);
        feedback('pop');
      } else feedback('soft');
    };
    dom.addEventListener('change', onChange);
    return () => dom.removeEventListener('change', onChange);
  }, [editor]);

  // Autosize the title.
  useLayoutEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight}px`;
  }, [note?.title, mobile]);

  // The note can disappear (deleted elsewhere): close gracefully.
  useEffect(() => {
    if (!note && !closing.current) useUi.getState().closeEditor();
  }, [note]);

  // Pull-down to dismiss (phones): the sheet follows the finger, then either
  // springs back or flies home into its card with the release velocity.
  const startDismiss = (e: React.PointerEvent): void => {
    if ((e.target as HTMLElement).closest('button')) return;
    const startY = e.clientY;
    let lastY = startY;
    let lastT = performance.now();
    let velocity = 0;
    const move = (ev: PointerEvent): void => {
      const dy = Math.max(0, ev.clientY - startY);
      const now = performance.now();
      velocity = ((ev.clientY - lastY) / Math.max(1, now - lastT)) * 1000;
      lastY = ev.clientY;
      lastT = now;
      y.set(dy);
      const k = 1 - Math.min(dy / 1600, 0.12);
      sx.set(k);
      sy.set(k);
      scrim.set(1 - Math.min(dy / 500, 0.8));
    };
    const up = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (y.get() > 130 || velocity > 700) close();
      else {
        void animate(y, 0, spring.bouncy);
        void animate(sx, 1, spring.bouncy);
        void animate(sy, 1, spring.bouncy);
        void animate(scrim, 1, { duration: 0.2 });
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  // Focus mode: while you type, everything but the words steps back.
  const [focusMode, setFocusMode] = useState(false);
  const moveFrom = useRef<{ x: number; y: number } | null>(null);
  const onFocusKey = (e: React.KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.key === 'Escape' || e.key === 'Tab') return;
    if (!(e.target as HTMLElement).closest('.ProseMirror, textarea')) return;
    if (!focusMode) {
      moveFrom.current = null;
      setFocusMode(true);
    }
  };
  const exitFocusOnMove = (e: React.PointerEvent): void => {
    if (!focusMode || e.pointerType !== 'mouse') return;
    moveFrom.current ??= { x: e.clientX, y: e.clientY };
    if (Math.hypot(e.clientX - moveFrom.current.x, e.clientY - moveFrom.current.y) > 24) setFocusMode(false);
  };

  if (!note || !editor) return null;

  const toggleFormat = (): void => {
    feedback('toggle');
    setShowFormat((v) => {
      localStorage.setItem('ccn.formatbar', v ? '0' : '1');
      return !v;
    });
  };

  const setReminder = (reminder: Reminder | null): void => {
    store.update(noteId, { reminder });
    setPanel(null);
    if (reminder) useUi.getState().toast(reminderSetMessage(reminder.at));
  };

  const afterLeave = (fn: () => void) => () => {
    setPanel(null);
    fn();
    close({ toCard: false });
  };

  const trashed = note.trashedAt !== null;
  const noteLabels = labels.filter((l) => note.labels.includes(l.id));
  const reminder = note.reminder;

  return createPortal(
    <div
      className={styles.root}
      data-mobile={mobile || undefined}
      data-leaving={leaving || undefined}
      data-focus={focusMode || undefined}
      onKeyDownCapture={onFocusKey}
      onPointerMove={exitFocusOnMove}
      onPointerDownCapture={(e) => {
        if (!(e.target as HTMLElement).closest('.ProseMirror, textarea')) setFocusMode(false);
      }}
      style={{ ['--note-bg' as string]: `var(--note-${note.color})`, pointerEvents: leaving ? 'none' : undefined }}
    >
      {mobile && <motion.div className={styles.scrim} style={{ opacity: scrim }} onClick={() => close()} />}
      <motion.div
        ref={panelRef}
        className={styles.panel}
        role={mobile ? 'dialog' : 'complementary'}
        aria-modal={mobile || undefined}
        aria-label={displayTitle(note, true)}
        data-color={note.color}
        style={{
          x,
          y,
          scaleX: sx,
          scaleY: sy,
          borderRadius,
          opacity: fade,
          ['--note-bg' as string]: `var(--note-${note.color})`,
          ['--kb' as string]: `${keyboard}px`,
        }}
      >
        <motion.div ref={ghostRef} className={styles.ghost} style={{ opacity: ghost }} aria-hidden="true" />
        <motion.div className={styles.inner} style={{ opacity: contentOpacity }}>
          <header
            className={styles.header}
            onPointerDown={mobile ? startDismiss : undefined}
            style={mobile ? { touchAction: 'none' } : undefined}
          >
            {mobile && <span className={styles.grabber} aria-hidden="true" />}
            {mobile ? (
              <IconButton icon="back" label={t.common.back} onClick={() => close()} />
            ) : (
              <IconButton icon="close" label={t.note.close} onClick={() => close()} />
            )}
            <span className={styles.headerSpacer} />
            {!trashed && (
              <IconButton
                icon={note.pinned ? 'pinFilled' : 'pin'}
                label={note.pinned ? t.note.unpin : t.note.pin}
                active={note.pinned}
                sound={null}
                onClick={() => noteActions.togglePin(noteId)}
              />
            )}
          </header>

          <div className={styles.scroll}>
            <textarea
              ref={titleRef}
              className={styles.title}
              rows={1}
              placeholder={firstLine(note) || t.note.titlePlaceholder}
              aria-label={t.note.titlePlaceholder}
              value={note.title}
              readOnly={trashed}
              onChange={(e) => store.update(noteId, { title: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  editor.commands.focus('start');
                }
              }}
            />
            {note.media?.map((media) => (
              <div key={media.id} className={styles.attachment}>
                <MediaView media={media} noteId={note.id} editable={!trashed} />
              </div>
            ))}
            <EditorContent editor={editor} className={styles.body} />

            <AnimatePresence initial={false}>
              {(reminder || noteLabels.length > 0) && (
                <motion.div
                  className={styles.chips}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={spring.bouncy}
                >
                  {reminder && (
                    <motion.button
                      type="button"
                      className={styles.chip}
                      data-overdue={(isReminderPending(reminder) && reminder.at < Date.now()) || undefined}
                      whileTap={{ scale: 0.94 }}
                      onClick={() => setPanel('reminder')}
                    >
                      <Icon name={reminder.repeat !== 'none' ? 'repeat' : 'bell'} size={15} strokeWidth={2.2} />
                      {formatWhen(reminder.at)}
                    </motion.button>
                  )}
                  {noteLabels.map((l) => (
                    <motion.button
                      key={l.id}
                      type="button"
                      className={styles.chip}
                      whileTap={{ scale: 0.94 }}
                      onClick={() => setPanel('labels')}
                    >
                      {l.name}
                    </motion.button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
            <p className={styles.meta} title={`${t.note.created} ${formatFull(note.createdAt)}`}>
              {t.note.edited} {formatRelative(editedAt(note))}
            </p>
          </div>

          <div className={styles.dock}>
            <AnimatePresence initial={false}>
              {showFormat && !trashed && (
                <motion.div
                  className={styles.formatWrap}
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={spring.smooth}
                >
                  <FormatBar editor={editor} />
                </motion.div>
              )}
            </AnimatePresence>
            <div className={styles.toolbar}>
              {trashed ? (
                <>
                  <IconButton
                    icon="restore"
                    label={t.note.restore}
                    onClick={afterLeave(() => noteActions.restore(noteId))}
                  />
                  <IconButton
                    icon="trash"
                    label={t.note.deleteForever}
                    sound={null}
                    onClick={afterLeave(() => noteActions.deleteForever(noteId))}
                  />
                </>
              ) : (
                <>
                  <Capture noteId={noteId} />
                  <IconButton
                    icon="format"
                    label={t.format.open}
                    active={showFormat}
                    sound={null}
                    onClick={toggleFormat}
                  />
                  <IconButton
                    icon="bellPlus"
                    label={t.note.remind}
                    active={!!reminder}
                    onClick={() => setPanel('reminder')}
                  />
                  <IconButton icon="palette" label={t.note.color} onClick={() => setPanel('color')} />
                  <IconButton icon="label" label={t.note.labels} onClick={() => setPanel('labels')} />
                  <IconButton
                    icon={note.archived ? 'unarchive' : 'archive'}
                    label={note.archived ? t.note.unarchive : t.note.archive}
                    sound={null}
                    onClick={afterLeave(() =>
                      note.archived ? noteActions.unarchive(noteId) : noteActions.archive(noteId),
                    )}
                  />
                  <IconButton icon="more" label={t.note.more} onClick={() => setPanel('more')} />
                </>
              )}
              <span className={styles.headerSpacer} />
            </div>
          </div>
        </motion.div>
      </motion.div>

      {exporting && <ExportDialog ids={[noteId]} close={() => setExporting(false)} />}
      <Sheet open={panel === 'color'} onClose={() => setPanel(null)} title={t.note.color}>
        <ColorPicker value={note.color} onChange={(color) => store.update(noteId, { color })} />
      </Sheet>
      <Sheet open={panel === 'reminder'} onClose={() => setPanel(null)} title={t.reminder.title}>
        <ReminderPicker value={reminder} onSave={setReminder} />
      </Sheet>
      <Sheet open={panel === 'labels'} onClose={() => setPanel(null)} title={t.note.labels}>
        <LabelPicker noteId={noteId} />
      </Sheet>
      <Sheet open={panel === 'more'} onClose={() => setPanel(null)} title={t.note.more} width={360}>
        <div className={styles.menu}>
          <button
            type="button"
            className={styles.menuItem}
            onClick={() => {
              feedback('pop');
              setPanel(null);
              void store
                .duplicate(noteId)
                .then((copy) => {
                  if (copy) useUi.getState().toast('Nota duplicada');
                })
                .catch(() =>
                  useUi
                    .getState()
                    .toast('No se pudo duplicar. Espera a que se sincronicen los archivos e inténtalo otra vez.'),
                );
            }}
          >
            <Icon name="copy" /> {t.note.duplicate}
          </button>
          <button
            type="button"
            className={styles.menuItem}
            onClick={() => {
              setPanel(null);
              void useNotes
                .getState()
                .flush()
                .then(() => setExporting(true));
            }}
          >
            <Icon name="download" /> Compartir o exportar
          </button>
          <button
            type="button"
            className={styles.menuItem}
            onClick={() => {
              const makePrivate = !note.locked;
              const apply = (): void => {
                feedback('toggle');
                store.update(noteId, { locked: makePrivate }, { touch: false });
                setPanel(null);
                useUi.getState().toast(makePrivate ? t.privacy.nowPrivate : t.privacy.nowPublic);
              };
              // Making a note private sets up / checks Face ID first, so it can be opened again.
              if (makePrivate)
                void usePrivacy
                  .getState()
                  .unlock()
                  .then((ok) => ok && apply());
              else apply();
            }}
          >
            <Icon name={note.locked ? 'lockOpen' : 'lock'} /> {note.locked ? t.privacy.unlock : t.privacy.lock}
          </button>
          <button
            type="button"
            className={styles.menuItem}
            data-danger
            onClick={afterLeave(() => noteActions.trash(noteId))}
          >
            <Icon name="trash" /> {t.note.trash}
          </button>
        </div>
      </Sheet>
    </div>,
    document.body,
  );
}
