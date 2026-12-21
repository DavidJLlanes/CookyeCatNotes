import { useEffect } from 'react';
import { repository, syncAdapter } from '@/data';
import { startSyncEngine } from '@/features/sync/syncEngine';
import { createAndOpen } from '@/features/notes/Composer';
import { useNotes } from '@/features/notes/notesStore';
import { startPushSync } from '@/features/reminders/pushSync';
import { markDoneById } from '@/features/agenda/agendaActions';
import { isDayKey } from '@/core/agenda';
import { afterFired, anchorDay, isReminderPending } from '@/core/reminder';
import { openAgendaDay, startAgendaAlerts } from '@/features/reminders/agendaAlerts';
import { acknowledgeReminder, startReminderScheduler } from '@/features/reminders/scheduler';
import { animateIcons } from '@/ui/icons/animateIcons';
import { feedback } from '@/features/sound/feedback';
import { inNotebook, useUi } from '@/features/shell/uiStore';
import { useSettings } from '@/features/settings/settingsStore';
import { armAudioUnlock, setPlayInSilentMode, setSoundVolume } from '@/features/sound/soundEngine';

const SNOOZE_MS = 10 * 60 * 1000;

/** Handles links like ?note=<id>, ?note=<id>&action=snooze|done, ?new=1|list, ?section=agenda|shopping and ?section=agenda&day=<day>&activity=<id>[&action=done]. */
function handleDeepLink(params: URLSearchParams): void {
  const noteId = params.get('note');
  const action = params.get('action');
  const create = params.get('new');
  const section = params.get('section');
  const day = params.get('day');
  if (section === 'agenda' && isDayKey(day)) {
    // An activity's notification: "Hecho" ticks it off without opening anything.
    const activity = params.get('activity');
    if (action === 'done' && activity) markDoneById(day, activity);
    else openAgendaDay(day);
  } else if (section === 'agenda' || section === 'shopping') {
    useUi.getState().setSection({ kind: section });
  } else if (create === '1' || create === 'list') {
    createAndOpen(null, { checklist: create === 'list' });
  } else if (noteId) {
    const note = useNotes.getState().notes[noteId];
    if (!note) return;
    if (action === 'snooze') {
      useNotes.getState().update(noteId, {
        reminder: {
          at: Date.now() + SNOOZE_MS,
          repeat: note.reminder?.repeat ?? 'none',
          ...(note.reminder?.every ? { every: note.reminder.every } : {}),
          ...(note.reminder && anchorDay(note.reminder) !== undefined && { monthDay: anchorDay(note.reminder) }),
          firedAt: null,
        },
      });
    } else if (action === 'done') {
      // «Hecho»: this occurrence is over (a repeating reminder moves on to its next date).
      const reminder = note.reminder;
      if (isReminderPending(reminder) && reminder.at <= Date.now() + SNOOZE_MS)
        useNotes.getState().update(noteId, { reminder: afterFired(reminder, Date.now()) }, { touch: false });
    } else {
      useUi.getState().openEditor(noteId, null);
    }
  }
}

/** Wires storage, reminders, audio unlock, deep links and SW messages. */
export function useAppLifecycle(): void {
  useEffect(() => {
    // A notification button opened the app: its reminder must not pop up again on load.
    const params = new URLSearchParams(window.location.search);
    const answeredNote = params.get('note');
    if (answeredNote && (params.get('action') === 'done' || params.get('action') === 'snooze')) acknowledgeReminder(answeredNote);
    const disconnect = useNotes.getState().connect(repository);
    const stopScheduler = startReminderScheduler();
    const stopAlerts = startAgendaAlerts();
    const stopPush = startPushSync();
    const stopSync = startSyncEngine(syncAdapter);
    // Ask the browser not to evict notes under storage pressure.
    void navigator.storage?.persist?.().catch(() => false);

    // Deep link once data is loaded.
    const unsubHydrate = useNotes.subscribe((s, prev) => {
      if (s.hydrated && !prev.hydrated) {
        handleDeepLink(params);
        if (params.toString()) history.replaceState(null, '', window.location.pathname);
      }
    });

    // Notification actions forwarded by the service worker while the app is open.
    const onMessage = (e: MessageEvent): void => {
      const data = e.data as { type?: string; url?: string } | null;
      if (data?.type !== 'open-url' || !data.url) return;
      handleDeepLink(new URL(data.url, window.location.href).searchParams);
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);

    const stopIcons = animateIcons();
    let lastStroke = -Infinity;
    const pencil = (event: Event): void => {
      if (!(event instanceof InputEvent) || event.inputType !== 'insertText' || event.isComposing ||
          !(event.target instanceof HTMLElement) || !event.target.isContentEditable || !useUi.getState().editor) return;
      const now = performance.now();
      if (now - lastStroke < 135) return;
      lastStroke = now;
      feedback('pencil');
    };
    document.addEventListener('input', pencil, true);
    const stopBook = useUi.subscribe((next, prev) => {
      const wasOpen = inNotebook(prev.section.kind);
      const open = inNotebook(next.section.kind);
      if (open !== wasOpen) feedback(open ? 'openBook' : 'closeBook');
      else if (open && next.section.kind !== prev.section.kind) feedback('page');
    });
    setSoundVolume(useSettings.getState().soundVolume);
    setPlayInSilentMode(useSettings.getState().silentSounds);
    const offSilent = useSettings.subscribe((s, prev) => {
      if (s.soundVolume !== prev.soundVolume) setSoundVolume(s.soundVolume);
      if (s.silentSounds !== prev.silentSounds) setPlayInSilentMode(s.silentSounds);
    });
    const disarmAudio = armAudioUnlock();

    // Global shortcut: "c" creates a note (desktop), "/" focuses search.
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, [contenteditable="true"]') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (useUi.getState().editor || useUi.getState().dialog) return;
      if (e.key === 'c' || e.key === 'n') {
        e.preventDefault();
        createAndOpen(null);
      } else if (e.key === '/') {
        e.preventDefault();
        document.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      disconnect();
      stopScheduler();
      stopAlerts();
      stopPush();
      stopSync();
      unsubHydrate();
      navigator.serviceWorker?.removeEventListener('message', onMessage);
      offSilent();
      disarmAudio();
      stopIcons();
      stopBook();
      document.removeEventListener('input', pencil, true);
      window.removeEventListener('keydown', onKey);
    };
  }, []);
}
