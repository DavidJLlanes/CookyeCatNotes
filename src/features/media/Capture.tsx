import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/ui/icons/Icon';
import { Sheet } from '@/ui/Sheet';
import { newId } from '@/core/id';
import { useNotes } from '@/features/notes/notesStore';
import { rectOf, useUi } from '@/features/shell/uiStore';
import { setRecordingSession } from '@/features/sound/soundEngine';
import { clock, prepareAudio, preparePhoto } from './assets';
import styles from './Media.module.css';

export interface CaptureRequest {
  kind: 'photo' | 'audio';
  /** Bumped on every request so asking twice for the same kind reopens it. */
  n: number;
}

/**
 * Photo / voice capture. `bare` hides its own buttons for callers that
 * trigger it from elsewhere (the island's + menu) through `ask`.
 */
export function Capture({
  noteId,
  labelId,
  bare = false,
  ask,
}: {
  noteId?: string;
  labelId?: string;
  bare?: boolean;
  ask?: CaptureRequest | null;
}) {
  const noteColor = useNotes((s) => (noteId ? s.notes[noteId]?.color : undefined));
  const [kind, setKind] = useState<'photo' | 'audio' | null>(null);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [time, setTime] = useState(0);
  const [error, setError] = useState('');
  const gallery = useRef<HTMLInputElement>(null),
    camera = useRef<HTMLInputElement>(null),
    audioFile = useRef<HTMLInputElement>(null);
  const origin = useRef<HTMLDivElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const request = useRef('');
  const mounted = useRef(true);
  function release() {
    request.current = '';
    if (recorder.current && recorder.current.state !== 'inactive') {
      recorder.current.onstop = null;
      recorder.current.stop();
    }
    recorder.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setRecordingSession(false);
  }
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      release();
    };
  }, []);
  useEffect(() => {
    if (!recording) return;
    const start = Date.now();
    const timer = setInterval(() => setTime((Date.now() - start) / 1000), 250);
    return () => clearInterval(timer);
  }, [recording]);

  async function save(source: File | Blob, type: 'photo' | 'audio') {
    setBusy(true);
    setError('');
    let target: string | undefined;
    try {
      const prepared = type === 'photo' ? await preparePhoto(source as File) : await prepareAudio(source);
      if (!mounted.current) return;
      const store = useNotes.getState();
      target = noteId ?? store.create({ labels: labelId ? [labelId] : [] }).id;
      await store.attach(target, prepared.media, prepared.parts);
      if (!mounted.current) return;
      setKind(null);
      if (!noteId) useUi.getState().openEditor(target, rectOf(origin.current), false);
    } catch {
      if (!noteId && target && !useNotes.getState().notes[target]?.media?.length)
        useNotes.getState().deleteForever([target]);
      if (mounted.current) setError('No se pudo guardar. Comprueba el espacio disponible y el formato del archivo.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  async function start() {
    const token = newId();
    request.current = token;
    setError('');
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error();
      setRecordingSession(true);
      const input = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current || request.current !== token) {
        input.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = input;
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((t) =>
        MediaRecorder.isTypeSupported(t),
      );
      const rec = new MediaRecorder(input, { ...(mimeType && { mimeType }), audioBitsPerSecond: 64000 });
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onstop = () => {
        input.getTracks().forEach((t) => t.stop());
        setRecordingSession(false);
        stream.current = null;
        recorder.current = null;
        if (!mounted.current || request.current !== token) return;
        setRecording(false);
        void save(new Blob(chunks, { type: rec.mimeType || chunks[0]?.type }), 'audio');
      };
      rec.onerror = () => {
        release();
        setRecording(false);
        setError('La grabación se interrumpió. Puedes importar un audio.');
      };
      recorder.current = rec;
      rec.start(500);
      setTime(0);
      setRecording(true);
    } catch {
      if (request.current === token) {
        release();
        setError('El micrófono no está disponible. Puedes darle permiso o importar un audio.');
      }
    }
  }
  function file(e: React.ChangeEvent<HTMLInputElement>, type: 'photo' | 'audio') {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) void save(f, type);
  }
  const open = (next: 'photo' | 'audio') => {
    if (document.activeElement instanceof HTMLElement && document.activeElement.closest('.ProseMirror, textarea')) {
      document.activeElement.blur();
    }
    setError('');
    setKind(next);
  };
  const keepTap = (e: React.SyntheticEvent) => e.preventDefault();
  useEffect(() => {
    if (ask) open(ask.kind);
  }, [ask]);
  return (
    <div ref={origin} className={styles.capture} data-bare={bare || undefined}>
      {!bare && (
        <>
          <button
            type="button"
            className={styles.icon}
            title="Añadir foto"
            aria-label="Añadir foto"
            onPointerDown={keepTap}
            onMouseDown={keepTap}
            onClick={() => open('photo')}
          >
            <Icon name="camera" size={20} />
          </button>
          <button
            type="button"
            className={styles.icon}
            title="Añadir audio"
            aria-label="Añadir audio"
            onPointerDown={keepTap}
            onMouseDown={keepTap}
            onClick={() => open('audio')}
          >
            <Icon name="mic" size={20} />
          </button>
        </>
      )}
      <Sheet
        open={kind !== null}
        onClose={() => {
          if (!busy) {
            release();
            setRecording(false);
            setKind(null);
          }
        }}
        title={kind === 'photo' ? 'Añadir foto' : 'Nota de voz'}
        tint={noteColor ? `color-mix(in oklab, var(--note-${noteColor}) 70%, var(--bg-elevated))` : undefined}
      >
        <div className={styles.captureMenu}>
          {kind === 'photo' ? (
            <>
              <button type="button" disabled={busy} onClick={() => camera.current?.click()}>
                <Icon name="camera" /> Cámara
              </button>
              <button type="button" disabled={busy} onClick={() => gallery.current?.click()}>
                <Icon name="image" /> Elegir foto
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => (recording ? recorder.current?.stop() : void start())}
              >
                <Icon name="mic" /> {recording ? 'Guardar grabación · ' + clock(time) : 'Grabar voz'}
              </button>
              <button type="button" disabled={recording || busy} onClick={() => audioFile.current?.click()}>
                <Icon name="upload" /> Importar audio
              </button>
            </>
          )}
          {busy && <p role="status">Guardando…</p>}
          {error && <p role="alert">{error}</p>}
        </div>
      </Sheet>
      <input
        hidden
        ref={gallery}
        type="file"
        accept="image/*"
        aria-label="Archivo de imagen"
        onChange={(e) => file(e, 'photo')}
      />
      <input
        hidden
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        aria-label="Captura de cámara"
        onChange={(e) => file(e, 'photo')}
      />
      <input
        hidden
        ref={audioFile}
        type="file"
        accept="audio/*,.m4a,.mp3,.ogg,.wav,.webm"
        aria-label="Archivo de audio"
        onChange={(e) => file(e, 'audio')}
      />
    </div>
  );
}
