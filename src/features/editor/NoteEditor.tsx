import '@/ui/stationery.css';
import { documentSnapshot, snapshotText } from './documentSnapshot';
import { EditorContent, useEditor } from '@tiptap/react';
import { AnimatePresence, animate, motion, useMotionValue } from 'motion/react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { displayTitle } from '@/core/content';
import { Capture } from '@/features/media/Capture';
import { SendToAgenda } from '@/features/agenda/SendToAgenda';
import { ExportDialog } from '@/features/share/ExportDialog';
import { MediaView } from '@/features/media/MediaView';
import { useSettings } from '@/features/settings/settingsStore';
import { editedAt, isNoteEmpty, type Reminder } from '@/core/note';
import { isReminderPending } from '@/core/reminder';
import { LabelPicker } from '@/features/labels/LabelPicker';
import { noteActions } from '@/features/notes/noteActions';
import { Stitch, WaxSeal } from '@/features/seals/WaxSeal';
import { flushNotes, useNotes } from '@/features/notes/notesStore';
import { ReminderPicker } from '@/features/reminders/ReminderPicker';
import { reminderSetMessage } from '@/features/reminders/scheduler';
import { cornerRadius, useUi, type OriginRect } from '@/features/shell/uiStore';
import { feedback } from '@/features/sound/feedback';
import { formatFull, formatRelative, formatWhen, fmt, t, describeRepeat } from '@/i18n';
import { IconButton } from '@/ui/IconButton';
import { Icon } from '@/ui/icons/Icon';
import { spring } from '@/ui/motion';
import { burst } from '@/ui/burst';
import { hintExit } from '@/features/board/exitHints';
import { Sheet } from '@/ui/Sheet';
import { usePrivacy, useUnlocked } from '@/features/privacy/privacyStore';
import { useIsMobile, useMediaQuery } from '@/ui/useMediaQuery';
import { BorderPicker, ColorPicker, PaperPicker } from './ColorPicker';
import { HistorySheet } from './HistorySheet';
import { createExtensions } from './extensions';
import { WritingBar } from './FormatBar';
import { useEditorViewport } from './useEditorViewport';
import { useHideOpenCard } from './useHideOpenCard';
import { CLOSE, OPEN, REST, centred, currentOpacity, currentPose, play, poseCss, releaseWhenDone, settled } from './transition';
import styles from './NoteEditor.module.css';
import prose from './Prose.module.css';


type Panel = 'color' | 'reminder' | 'labels' | 'more' | 'agenda' | 'history' | null;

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
  const viewport = useEditorViewport();
  const systemReduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const reduced = useSettings((s) => s.reducedMotion) || systemReduced;
  const fragment = useUi((s) => s.editor?.fragment);
  const [panel, setPanel] = useState<Panel>(null);
  const [exporting, setExporting] = useState(false);
  const closing = useRef(false);
  const [cardHidden, setCardHidden] = useState(true);
  useHideOpenCard(noteId, cardHidden);
  const scrimRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  /** Open animations still running (a pull-down grabs the panel and must take over). */
  const running = useRef<(Animation | null)[]>([]);

  const panelRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useMotionValue(1);
  const sy = useMotionValue(1);
  const scrim = useMotionValue(1);
  const fade = useMotionValue(1);
  /** Set the moment closing starts: the board below is usable right away. */
  const [leaving, setLeaving] = useState(false);
  /** Our own history.back() after closing; its popstate must be ignored. */
  const ignorePop = useRef(false);

  const appliedDoc = useRef(note?.doc);
  const editor = useEditor({
    extensions: createExtensions(t.note.bodyPlaceholder),
    content: note?.doc,
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: { class: prose.prose!, spellcheck: 'true', 'aria-label': t.note.bodyLabel, 'aria-multiline': 'true' },
    },
    onUpdate: ({ editor: e }) => {
      const doc = documentSnapshot(e.state.doc);
      appliedDoc.current = doc;
      useNotes.getState().setDoc(noteId, doc, snapshotText(doc));
    },
  });

  /** The first text field was thrown away before it was shown (see below): focus its replacement. */
  const focusLater = useRef(false);
  useEffect(() => {
    if (!editor || editor.isDestroyed || !focusLater.current) return;
    focusLater.current = false;
    editor.commands.focus('end', { scrollIntoView: false });
  }, [editor]);

  useEffect(() => {
    if (!editor || editor.isDestroyed || !fragment) return;
    const max = editor.state.doc.content.size;
    editor.commands.setTextSelection({ from: Math.min(max, fragment.from), to: Math.min(max, fragment.to) });
    editor.commands.focus(undefined, { scrollIntoView: false });
    const timer = setTimeout(
      () => {
        if (!editor.isInitialized) return;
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
    if (appliedDoc.current !== note.doc) {
      const incoming = editor.schema.nodeFromJSON(note.doc);
      appliedDoc.current = note.doc;
      if (editor.state.doc.eq(incoming)) return;
      editor.commands.setContent(note.doc, { emitUpdate: false });
    }
  }, [editor, note?.doc, note?.trashedAt]);

  // FLIP open: start from the card's centre and glide to full size. The panel
  // is laid out at its final pose; the animation only plays the way there, on
  // transform + opacity, from the compositor.
  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const anims: (Animation | null)[] = [play(scrimRef.current, [{ opacity: 0 }, { opacity: 1 }], { duration: 240 })];
    if (reduced) {
      anims.push(play(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 140 }));
    } else if (origin) {
      const r = el.getBoundingClientRect();
      const s0 = Math.max(0.68, Math.min(0.92, origin.width / Math.max(1, r.width)));
      const from = {
        x: origin.x + origin.width / 2 - (r.left + (r.width * s0) / 2),
        y: origin.y + origin.height / 2 - (r.top + (r.height * s0) / 2),
        sx: s0,
        sy: s0,
      };
      anims.push(
        play(el, [{ transform: poseCss(from) }, { transform: poseCss(REST) }], OPEN),
        play(el, [{ opacity: 0.35 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' }),
        play(innerRef.current, [{ opacity: 0 }, { opacity: 1 }], { duration: 180, delay: 40, easing: 'ease-out' }),
      );
    } else {
      const r = el.getBoundingClientRect();
      const from = centred(r, REST, 0.94);
      anims.push(
        play(el, [{ transform: poseCss(from) }, { transform: poseCss(REST) }], OPEN),
        play(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' }),
        play(innerRef.current, [{ opacity: 0 }, { opacity: 1 }], { duration: 200 }),
      );
    }
    running.current = anims;
    anims.forEach(releaseWhenDone);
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
      if (editor.isDestroyed) focusLater.current = true;
      else if (!focusEnd()) requestAnimationFrame(() => void focusEnd());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finishClose = useCallback(
    async (opts: { toCard?: boolean; confirm?: boolean } = {}) => {
      if (closing.current) return;
      closing.current = true;
      setLeaving(true);
      // The island comes back now, together with the exit, not after it.
      useUi.getState().editorLeaving(noteId);
      editor?.commands.blur();
      if (document.activeElement instanceof HTMLElement && panelRef.current?.contains(document.activeElement)) {
        document.activeElement.blur();
      }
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
      void flushNotes(Boolean(opts.confirm && current && !discard && current.trashedAt === null));
      feedback('soft');

      const el = panelRef.current;
      // The note left this view (archived, trashed, discarded): don't fly into its departing card.
      const target = discard || opts.toCard === false ? null : cardRect(noteId);
      // Take over from wherever the panel is right now, even halfway through opening or a pull-down.
      const pose = el ? currentPose(el) : REST;
      const alpha = el ? currentOpacity(el) : 1;
      const veil = scrimRef.current ? currentOpacity(scrimRef.current) : 1;
      const body = innerRef.current ? currentOpacity(innerRef.current) : 1;
      running.current.forEach((a) => a?.cancel());
      running.current = [];
      const motionDone = (async () => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        const animations: (Animation | null)[] = [
          play(scrimRef.current, [{ opacity: veil }, { opacity: 0 }], { duration: 220, fill: 'forwards' }),
          play(innerRef.current, [{ opacity: body }, { opacity: 0 }], { duration: 120, fill: 'forwards' }),
        ];
        if (reduced) {
          animations.push(play(el, [{ opacity: alpha }, { opacity: 0 }], { duration: 120, fill: 'forwards' }));
        } else {
          const box = {
            left: r.left - pose.x,
            top: r.top - pose.y,
            width: r.width / Math.max(0.01, pose.sx),
            height: r.height / Math.max(0.01, pose.sy),
          };
          let end = centred(box, pose, 0.94);
          if (target) {
            const sEnd = Math.max(0.68, Math.min(0.92, target.width / Math.max(1, box.width)));
            end = {
              x: target.x + target.width / 2 - (box.left + (box.width * sEnd) / 2),
              y: target.y + target.height / 2 - (box.top + (box.height * sEnd) / 2),
              sx: sEnd,
              sy: sEnd,
            };
            // The card comes back under the fading panel, so the two dissolve into each other.
            window.setTimeout(() => setCardHidden(false), CLOSE.duration * 0.55);
          }
          animations.push(
            play(el, [{ transform: poseCss(pose) }, { transform: poseCss(end) }], { ...CLOSE, fill: 'forwards' }),
            play(el, [{ opacity: alpha }, { opacity: 0 }], {
              duration: 200,
              delay: 40,
              easing: 'ease-in',
              fill: 'forwards',
            }),
          );
        }
        await settled(animations);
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
    [reduced, editor, isNew, noteId],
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
    (opts?: { toCard?: boolean; confirm?: boolean }) => {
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
      if (e.key !== 'Escape' || panel) return;
      close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close, panel]);

  // Checklist delight: a brass glint when an item is ticked.
  useEffect(() => {
    // Listened to on the panel, not on `editor.view.dom`. When the app opens
    // straight into a note (the «Nueva nota» shortcut, a tapped notification)
    // the page is still busy, useEditor discards its first editor and makes
    // another; asking the discarded one for its view crashed the app.
    const dom = panelRef.current;
    if (!dom) return;
    const onChange = (e: Event): void => {
      const input = e.target as HTMLInputElement;
      if (input.type !== 'checkbox' || !input.closest('.ProseMirror')) return;
      if (input.checked) {
        const r = input.getBoundingClientRect();
        burst(r.left + r.width / 2, r.top + r.height / 2);
        feedback('stamp');
      } else feedback('soft');
    };
    dom.addEventListener('change', onChange);
    return () => dom.removeEventListener('change', onChange);
  }, []);

  // Format tools show while the text has the cursor, like a pen picked up;
  // reading a note keeps one calm row of actions.
  const [writing, setWriting] = useState(false);
  useEffect(() => {
    if (!editor) return;
    const on = (): void => setWriting(true);
    const off = (): void => setWriting(false);
    setWriting(editor.isFocused);
    editor.on('focus', on);
    editor.on('blur', off);
    return () => {
      editor.off('focus', on);
      editor.off('blur', off);
    };
  }, [editor]);

  // No title yet but the text starts with a line: that line is what the card
  // shows as the title, so the editor sets it the same way and the empty
  // "Título" field steps aside (it comes back on focus, e.g. with Tab).
  const firstBlock = note?.doc.content?.[0];
  const lead = !!note && !note.title.trim() && firstBlock?.type === 'paragraph' && (firstBlock.content?.length ?? 0) > 0;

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
    running.current.forEach((a) => a?.cancel());
    running.current = [];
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

  if (!note || !editor) return null;

  const keepTap = (e: React.SyntheticEvent): void => e.preventDefault();
  const blurText = (): void => {
    editor.commands.blur();
    if (document.activeElement instanceof HTMLElement && document.activeElement.closest('.ProseMirror, textarea')) {
      document.activeElement.blur();
    }
  };
  const openSheet = (next: Exclude<Panel, null>): void => {
    blurText();
    setPanel(next);
  };
  const saveAndGoHome = (): void => {
    useUi.getState().setSection({ kind: 'notes' });
    useUi.getState().setQuery('');
    close({ toCard: false, confirm: true });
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
  const favorite = labels.find((l) => l.name.toLowerCase() === 'favoritas');
  const liked = !!favorite && note.labels.includes(favorite.id);
  const noteLabels = labels.filter((l) => note.labels.includes(l.id));
  const reminder = note.reminder;
  const wordCount = note.text.trim() ? note.text.trim().split(/\s+/).length : 0;
  const sheetTint = `color-mix(in oklab, var(--note-${note.color}) 70%, var(--bg-elevated))`;

  return createPortal(
    <div
      className={styles.root}
      data-mobile={mobile || undefined}
      data-keyboard={(mobile && viewport.keyboardOpen) || undefined}
      data-leaving={leaving || undefined}
      style={{
        ['--note-bg' as string]: `var(--note-${note.color})`,
        pointerEvents: leaving ? 'none' : undefined,
        ...(mobile ? { top: viewport.top, height: viewport.height, bottom: 'auto' } : {}),
      }}
    >
      <motion.div ref={scrimRef} className={styles.scrim} style={{ opacity: scrim }} onClick={() => close()} />
      <motion.div
        ref={panelRef}
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-label={displayTitle(note, true)}
        data-color={note.color}
        data-note-border={note.border || undefined}
        data-paper={note.paper || undefined}
        style={{
          x,
          y,
          scaleX: sx,
          scaleY: sy,
          opacity: fade,
          ['--note-bg' as string]: `var(--note-${note.color})`,
        }}
      >
        {note.border && <i className="note-trim" aria-hidden="true" />}
        <Stitch value={note.border ? null : note.stitch} />
        <div ref={innerRef} className={styles.inner}>
          <div
            className={styles.header}
            onPointerDown={mobile ? startDismiss : undefined}
            style={mobile ? { touchAction: 'none' } : undefined}
          >
            {mobile && <span className={styles.grabber} aria-hidden="true" />}
            {mobile ? (
              <IconButton
                className={`${styles.headerTools} ${styles.backButton}`}
                icon="back"
                iconSize={26}
                label={t.common.back}
                size="lg"
                onPointerDown={keepTap}
                onMouseDown={keepTap}
                onClick={() => close()}
              />
            ) : (
              <IconButton
                className={styles.headerTools}
                icon="close"
                label={t.note.close}
                onPointerDown={keepTap}
                onMouseDown={keepTap}
                onClick={() => close()}
              />
            )}
            <WaxSeal place="editor" value={note.seal} stitch={note.stitch} hasBorder={!!note.border} beforeOpen={blurText}
              save={trashed ? undefined : (patch) => store.update(noteId, patch)} />
            <span className={styles.headerSpacer} />
            {!trashed && (
              <IconButton
                className={styles.headerTools}
                icon={note.pinned ? 'pinFilled' : 'pin'}
                label={note.pinned ? t.note.unpin : t.note.pin}
                active={note.pinned}
                sound={null}
                onPointerDown={keepTap}
                onMouseDown={keepTap}
                onClick={() => noteActions.togglePin(noteId)}
              />
            )}
          </div>

          <div className={styles.scroll} data-lead={lead || undefined}>
            <textarea
              ref={titleRef}
              className={styles.title}
              rows={1}
              // Always the plain hint: echoing the body here made editing the
              // text look like it was rewriting the title.
              placeholder={lead ? '' : t.note.titlePlaceholder}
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
                      {reminder.repeat !== 'none' && ` · ${describeRepeat(reminder.repeat, reminder.every).toLowerCase()}`}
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
              {wordCount > 0 && (
                <>
                  {wordCount === 1 ? t.note.oneWord : fmt(t.note.words, { count: wordCount })}
                  {' · '}
                </>
              )}
              {t.note.edited} {formatRelative(editedAt(note))}
            </p>
          </div>

          <div className={styles.dock}>
            <div className={styles.bars}>
              {!trashed && (
                <div className={styles.quickWrap} data-writing-tools data-open={writing || undefined} inert={!writing}>
                  <div className={styles.quickInner}>
                    <WritingBar editor={editor} />
                  </div>
                </div>
              )}
              <div className={styles.toolbar}>
                {trashed ? (
                  <>
                    <IconButton
                      icon="restore"
                      label={t.note.restore}
                      onPointerDown={keepTap}
                      onMouseDown={keepTap}
                      onClick={afterLeave(() => noteActions.restore(noteId))}
                    />
                    <IconButton
                      icon="trash"
                      label={t.note.deleteForever}
                      sound={null}
                      onPointerDown={keepTap}
                      onMouseDown={keepTap}
                      onClick={afterLeave(() => noteActions.deleteForever(noteId))}
                    />
                  </>
                ) : (
                  <>
                    <Capture noteId={noteId} />
                    <IconButton
                      icon="bellPlus"
                      label={t.note.remind}
                      active={!!reminder}
                      onPointerDown={keepTap}
                      onMouseDown={keepTap}
                      onClick={() => openSheet('reminder')}
                    />
                    <IconButton
                      icon="palette"
                      label={t.note.color}
                      onPointerDown={keepTap}
                      onMouseDown={keepTap}
                      onClick={() => openSheet('color')}
                    />
                    <IconButton
                      icon="label"
                      label={t.note.labels}
                      onPointerDown={keepTap}
                      onMouseDown={keepTap}
                      onClick={() => openSheet('labels')}
                    />
                    <IconButton
                      icon={note.archived ? 'unarchive' : 'archive'}
                      label={note.archived ? t.note.unarchive : t.note.archive}
                      sound={null}
                      onPointerDown={keepTap}
                      onMouseDown={keepTap}
                      onClick={afterLeave(() =>
                        note.archived ? noteActions.unarchive(noteId) : noteActions.archive(noteId),
                      )}
                    />
                    <IconButton
                      icon="more"
                      label={t.note.more}
                      onPointerDown={keepTap}
                      onMouseDown={keepTap}
                      onClick={() => openSheet('more')}
                    />
                  </>
                )}
                <span className={styles.headerSpacer} />
              </div>
            </div>
            <IconButton
              className={styles.saveAndHome}
              icon="check"
              iconSize={28}
              label={t.note.saveAndHome}
              sound={null}
              onPointerDown={keepTap}
              onMouseDown={keepTap}
              onClick={saveAndGoHome}
            />
          </div>
        </div>
      </motion.div>

      {exporting && <ExportDialog ids={[noteId]} close={() => setExporting(false)} />}
      <Sheet open={panel === 'color'} onClose={() => setPanel(null)} title={t.note.color} tint={sheetTint}>
        <ColorPicker value={note.color} onChange={(color) => store.update(noteId, { color })} />
        <BorderPicker color={note.color} paper={note.paper} border={note.border} stitch={note.stitch}
          onChange={(border, stitch) => store.update(noteId, { border, stitch })} />
        <PaperPicker color={note.color} paper={note.paper} onChange={(paper) => store.update(noteId, { paper })} />
      </Sheet>
      <Sheet open={panel === 'reminder'} onClose={() => setPanel(null)} title={t.reminder.title} tint={sheetTint}>
        <ReminderPicker value={reminder} onSave={setReminder} />
      </Sheet>
      <Sheet open={panel === 'labels'} onClose={() => setPanel(null)} title={t.note.labels} tint={sheetTint}>
        <LabelPicker noteId={noteId} />
      </Sheet>
      <SendToAgenda noteId={noteId} open={panel === 'agenda'} onClose={() => setPanel(null)} tint={sheetTint} />
      <HistorySheet noteId={noteId} open={panel === 'history'} onClose={() => setPanel(null)} tint={sheetTint} />
      <Sheet open={panel === 'more'} onClose={() => setPanel(null)} title={t.note.more} width={360} tint={sheetTint}>
        <div className={styles.menu}>
          <button
            type="button"
            className={styles.menuItem}
            aria-pressed={liked}
            onClick={() => {
              const label = favorite ?? store.createLabel('Favoritas');
              store.toggleLabel(noteId, label.id);
              feedback(liked ? 'soft' : 'pop');
            }}
          >
            <Icon name={liked ? 'heartFilled' : 'heart'} />
            {liked ? 'Quitar de Favoritas' : 'Añadir a Favoritas'}
          </button>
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
          {!note.agenda && (
            <button type="button" className={styles.menuItem} onClick={() => setPanel('agenda')}>
              <Icon name="calendar" /> {t.agenda.sendToAgenda}
            </button>
          )}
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
          <button type="button" className={styles.menuItem} onClick={() => setPanel('history')}>
            <Icon name="clock" /> {t.history.open}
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
