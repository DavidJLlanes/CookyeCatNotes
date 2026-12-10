import { EditorContent, useEditor } from '@tiptap/react';
import { AnimatePresence, animate, motion, useMotionValue, useTransform } from 'motion/react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { displayTitle } from '@/core/content';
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
import { FormatBar, QuickTools } from './FormatBar';
import { useKeyboardInset } from './useKeyboardInset';
import styles from './NoteEditor.module.css';

/** Extra room around the morph window so the panel's shadow isn't cut off. */
const SHADOW_ROOM = 48;
/** The card ↔ editor transition: short and deterministic (iOS-like curve). */
const OPEN = { duration: 0.32, ease: [0.32, 0.72, 0, 1] } as const;
const CLOSE = { duration: 0.26, ease: [0.32, 0.72, 0, 1] } as const;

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
 * Puts a copy of the note's card in the panel's top-left corner, at the
 * card's own size and never scaled: while the panel is still card-sized it
 * looks exactly like the card (crisp text, no empty coloured box), and as the
 * panel grows it simply fades away instead of being stretched.
 */
function mountGhost(host: HTMLElement | null, noteId: string): boolean {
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
   * The card ↔ editor morph never scales the panel (scaling stretched and
   * blurred its text). The panel keeps its real size and is revealed through
   * a rounded window (clip-path inset, in the panel's own pixels) that grows
   * from the card's box to the whole panel. Negative insets leave room for the
   * panel's shadow. `clipOn` 0 means no clip at all.
   */
  const clipOn = useMotionValue(0);
  const cT = useMotionValue(0);
  const cR = useMotionValue(0);
  const cB = useMotionValue(0);
  const cL = useMotionValue(0);
  const cRad = useMotionValue(0);
  const clipPath = useTransform(() => {
    // Read every value on every run: the transform only follows what it reads.
    const v = `inset(${cT.get()}px ${cR.get()}px ${cB.get()}px ${cL.get()}px round ${Math.max(0, cRad.get())}px)`;
    return clipOn.get() ? v : 'none';
  });
  const morph = useRef<{ stop: () => void } | null>(null);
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
      // The card's face shows first, then hands over to the editor's own
      // (crisp, full-size) content: one after the other, never two titles.
      if (mountGhost(ghostRef.current, noteId)) {
        ghost.set(1);
        void animate(ghost, 0, { duration: 0.07, ease: 'easeOut' }).then(() => {
          if (!closing.current) ghostRef.current?.replaceChildren();
        });
      }
      const panelR = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
      const from = {
        x: origin.x - r.left,
        y: origin.y - r.top,
        r: r.width - origin.width,
        b: r.height - origin.height,
        rad: origin.radius,
      };
      const mix = (a: number, b: number, p: number): number => a + (b - a) * p;
      const frame = (p: number): void => {
        x.set(mix(from.x, 0, p));
        y.set(mix(from.y, 0, p));
        cT.set(mix(0, -SHADOW_ROOM, p));
        cL.set(mix(0, -SHADOW_ROOM, p));
        cR.set(mix(from.r, -SHADOW_ROOM, p));
        cB.set(mix(from.b, -SHADOW_ROOM, p));
        cRad.set(mix(from.rad, panelR, p));
      };
      frame(0);
      clipOn.set(1);
      morph.current = animate(0, 1, {
        ...OPEN,
        onUpdate: frame,
        onComplete: () => {
          if (!closing.current) {
            frame(1);
            clipOn.set(0);
          }
        },
      });
      void animate(contentOpacity, 1, { duration: 0.16, delay: 0.07, ease: 'easeOut' });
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
      const exit = CLOSE;
      void animate(scrim, 0, { duration: 0.22 });
      void animate(contentOpacity, 0, { duration: 0.09 });
      const motionDone = (async () => {
        if (reduced) {
          await animate(fade, 0, { duration: 0.12 });
        } else if (el && target) {
          const r = el.getBoundingClientRect();
          // Only a uniform scale is ever left here (pull-down to dismiss); it
          // eases back to 1 so the card lands at its true size.
          const s0 = sx.get();
          // r already includes the current transform (origin 0 0); compute against the untransformed box.
          const baseLeft = r.left - x.get();
          const baseTop = r.top - y.get();
          const baseW = r.width / s0;
          const baseH = r.height / s0;
          // What is visible right now (the whole panel, or a half-open window).
          const on = clipOn.get() === 1;
          const inset = (v: number): number => (on ? Math.max(0, v) : 0);
          const vis = {
            left: r.left + inset(cL.get()) * s0,
            top: r.top + inset(cT.get()) * s0,
            width: (baseW - inset(cL.get()) - inset(cR.get())) * s0,
            height: (baseH - inset(cT.get()) - inset(cB.get())) * s0,
            rad: on ? cRad.get() * s0 : parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0,
            room: on ? Math.max(0, -cL.get()) : SHADOW_ROOM,
          };
          // The card's face fades in as the window lands, so it hands over to the real card.
          if (mountGhost(ghostRef.current, noteId)) {
            ghost.set(0);
            void animate(ghost, 1, { duration: 0.11, delay: 0.06, ease: 'easeOut' });
          }
          // The wall may still move under it (scrolling, a sync landing), so
          // aim at where the card is on every frame.
          let aim = target;
          const mix = (a: number, b: number, p: number): number => a + (b - a) * p;
          const frame = (p: number): void => {
            aim = cardRect(noteId) ?? aim;
            const s = mix(s0, 1, p);
            const left = mix(vis.left, aim.x, p);
            const top = mix(vis.top, aim.y, p);
            const w = mix(vis.width, aim.width, p);
            const h = mix(vis.height, aim.height, p);
            sx.set(s);
            sy.set(s);
            // The window's corner sits at the panel's corner: move the panel there.
            x.set(left - baseLeft);
            y.set(top - baseTop);
            const room = vis.room * (1 - p);
            cT.set(-room);
            cL.set(-room);
            cR.set(Math.max(0, baseW - w / s));
            cB.set(Math.max(0, baseH - h / s));
            cRad.set(mix(vis.rad, aim.radius, p) / s);
          };
          morph.current?.stop();
          frame(0);
          clipOn.set(1);
          await animate(0, 1, { ...exit, onUpdate: frame });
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
    [reduced, editor, isNew, noteId, contentOpacity, scrim, sx, sy, x, y, ghost, clipOn, cT, cR, cB, cL, cRad],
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

  const writingRef = useRef(false);
  const doneWritingRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || panel) return;
      // First Esc puts the pen down, the next one closes the note.
      if (writingRef.current) doneWritingRef.current();
      else close();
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

  // Writing: while the words have the keyboard, only the controls you need
  // to write stay (format, checkboxes, undo, «Listo»); the rest steps aside
  // without moving the text. Phones: as soon as the text has focus (the
  // keyboard is up). Computers: once you type. Either way it ends with
  // «Listo», Esc, or a click / tap outside the text.
  const [writing, setWriting] = useState(false);
  const isText = (el: EventTarget | null): boolean =>
    el instanceof Element && Boolean(el.closest('.ProseMirror, textarea'));
  const onWriteKey = (e: React.KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.key === 'Escape' || e.key === 'Tab') return;
    if (!isText(e.target) || writing) return;
    setWriting(true);
  };
  const onWriteFocus = (e: React.FocusEvent): void => {
    if (mobile && isText(e.target) && !closing.current) setWriting(true);
  };
  const onWriteBlur = (): void => {
    // Let focus land first: a tap on another text field keeps you writing.
    requestAnimationFrame(() => {
      if (!isText(document.activeElement)) setWriting(false);
    });
  };
  // Mouse heading for the header or out of the note: show everything again.
  const revealOnMouse = (e: React.PointerEvent): void => {
    if (writing && e.pointerType === 'mouse') setWriting(false);
  };
  writingRef.current = writing;
  doneWritingRef.current = () => doneWriting();
  function doneWriting(): void {
    setWriting(false);
    editor?.commands.blur();
    if (document.activeElement instanceof HTMLElement && isText(document.activeElement)) document.activeElement.blur();
  }

  if (!note || !editor) return null;

  const toggleFormat = (): void => {
    feedback('toggle');
    setShowFormat((v) => {
      localStorage.setItem('ccn.formatbar', v ? '0' : '1');
      return !v;
    });
  };

  // From the full toolbar: open the format row and start writing at the end.
  const startFormatting = (): void => {
    feedback('toggle');
    localStorage.setItem('ccn.formatbar', '1');
    setShowFormat(true);
    setWriting(true);
    editor.commands.focus('end', { scrollIntoView: false });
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
      data-writing={writing || undefined}
      onKeyDownCapture={onWriteKey}
      onFocusCapture={onWriteFocus}
      onBlurCapture={onWriteBlur}
      onPointerDownCapture={(e) => {
        const target = e.target as HTMLElement;
        if (!isText(target) && !target.closest('[data-writing-tools]')) setWriting(false);
      }}
      style={{ ['--note-bg' as string]: `var(--note-${note.color})`, pointerEvents: leaving ? 'none' : undefined }}
    >
      <motion.div
        className={styles.scrim}
        style={{ opacity: scrim }}
        onClick={() => close()}
        onPointerMove={revealOnMouse}
      />
      <motion.div
        ref={panelRef}
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-label={displayTitle(note, true)}
        data-color={note.color}
        style={{
          x,
          y,
          scaleX: sx,
          scaleY: sy,
          clipPath,
          WebkitClipPath: clipPath,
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
            onPointerEnter={revealOnMouse}
            style={mobile ? { touchAction: 'none' } : undefined}
          >
            {mobile && <span className={styles.grabber} aria-hidden="true" />}
            {mobile ? (
              <IconButton className={styles.headerTools} icon="back" label={t.common.back} onClick={() => close()} />
            ) : (
              <IconButton className={styles.headerTools} icon="close" label={t.note.close} onClick={() => close()} />
            )}
            <span className={styles.headerSpacer} />
            {!trashed && (
              <IconButton
                className={styles.headerTools}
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
              // Always the plain hint: echoing the body here made editing the
              // text look like it was rewriting the title.
              placeholder={t.note.titlePlaceholder}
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
              {showFormat && !trashed && writing && (
                <motion.div
                  className={styles.formatWrap}
                  data-writing-tools
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={spring.smooth}
                >
                  <FormatBar editor={editor} />
                </motion.div>
              )}
            </AnimatePresence>
            <div className={styles.bars}>
              {!trashed && (
                <div
                  className={styles.quickWrap}
                  data-writing-tools
                  aria-hidden={!writing || undefined}
                  inert={!writing || undefined}
                >
                  <QuickTools editor={editor} formatOpen={showFormat} onFormat={toggleFormat} onDone={doneWriting} />
                </div>
              )}
              <div
                className={styles.toolbar}
                aria-hidden={(writing && !trashed) || undefined}
                inert={(writing && !trashed) || undefined}
              >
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
                    <IconButton icon="format" label={t.format.open} sound={null} onClick={startFormatting} />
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
