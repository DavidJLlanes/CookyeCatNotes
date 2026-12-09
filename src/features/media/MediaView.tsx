import { Icon } from '@/ui/icons/Icon';
import { useEffect, useRef, useState } from 'react';
import type { Attachment, Photo, Recording, Stroke } from '@/core/media';
import { repository } from '@/data';
import { useNotes } from '@/features/notes/notesStore';
import { normalize } from '@/features/notes/selectors';
import { useUi } from '@/features/shell/uiStore';
import { clock, useAssetUrl } from './assets';
import { transcribe } from './transcription';
import styles from './Media.module.css';

function updateMedia(id: string, mediaId: string, update: (m: Attachment) => Attachment) {
  const store = useNotes.getState();
  const note = store.notes[id];
  if (note && note.trashedAt === null)
    store.update(id, { media: note.media?.map((m) => (m.id === mediaId ? update(m) : m)) });
}

interface Props {
  noteId: string;
  editable?: boolean;
  query?: string;
}

export function PhotoView({ photo, noteId, editable }: Props & { photo: Photo }) {
  const url = useAssetUrl(photo);
  const [ink, setInk] = useState(false);
  const [color, setColor] = useState('#2857e0');
  const [draft, setDraft] = useState<Stroke | null>(null);
  const current = useRef<{ pointer: number; stroke: Stroke } | null>(null);
  const patch = (change: (p: Photo) => Photo) =>
    updateMedia(noteId, photo.id, (m) => (m.kind === 'photo' ? change(m) : m));
  const point = (e: React.PointerEvent<SVGSVGElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    const clamp = (n: number) => Math.min(1, Math.max(0, n));
    return [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)];
  };
  return (
    <figure className={styles.figure}>
      <div className={styles.image} style={{ aspectRatio: photo.width + ' / ' + photo.height }}>
        {url ? (
          <img src={url} alt={photo.caption || 'Foto de la nota'} draggable={false} />
        ) : (
          <small>Esperando la imagen…</small>
        )}
        <svg
          viewBox={'0 0 ' + photo.width + ' ' + photo.height}
          data-inking={ink || undefined}
          aria-label={ink ? 'Dibujar sobre la foto' : undefined}
          onPointerDown={(e) => {
            if (!ink || current.current) return;
            e.preventDefault();
            e.stopPropagation();
            const p = point(e),
              stroke: Stroke = { color, width: 0.008, points: [p, p] };
            current.current = { pointer: e.pointerId, stroke };
            setDraft(stroke);
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (current.current?.pointer !== e.pointerId) return;
            const s = current.current.stroke;
            const p = point(e),
              last = s.points[s.points.length - 1]!;
            if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.002) return;
            const stroke = { ...s, points: [...s.points, p] };
            current.current.stroke = stroke;
            setDraft(stroke);
          }}
          onPointerUp={(e) => {
            if (current.current?.pointer !== e.pointerId) return;
            const stroke = current.current.stroke;
            current.current = null;
            setDraft(null);
            patch((p) => ({ ...p, strokes: [...p.strokes, stroke] }));
          }}
          onPointerCancel={() => {
            current.current = null;
            setDraft(null);
          }}
        >
          {[...photo.strokes, ...(draft ? [draft] : [])].map((s, i) => (
            <polyline
              key={i}
              fill="none"
              stroke={s.color}
              strokeWidth={s.width * Math.min(photo.width, photo.height)}
              strokeLinejoin="round"
              strokeLinecap="round"
              points={s.points.map(([x, y]) => x * photo.width + ',' + y * photo.height).join(' ')}
            />
          ))}
        </svg>
      </div>
      {editable ? (
        <>
          <input
            className={styles.caption}
            aria-label="Pie de foto"
            placeholder="Añadir pie de foto"
            value={photo.caption}
            onChange={(e) => patch((p) => ({ ...p, caption: e.target.value }))}
          />
          <div className={styles.mediaTools}>
            <button type="button" aria-pressed={ink} onClick={() => setInk(!ink)}>
              {ink ? 'Terminar dibujo' : 'Anotar foto'}
            </button>
            {ink && (
              <>
                <input
                  type="color"
                  aria-label="Color del trazo"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                />
                <button
                  type="button"
                  disabled={!photo.strokes.length}
                  onClick={() => patch((p) => ({ ...p, strokes: p.strokes.slice(0, -1) }))}
                >
                  Deshacer trazo
                </button>
              </>
            )}
          </div>
        </>
      ) : (
        photo.caption && <figcaption>{photo.caption}</figcaption>
      )}
    </figure>
  );
}

export function AudioView({ recording, noteId, editable, query = '' }: Props & { recording: Recording }) {
  const url = useAssetUrl(recording);
  const player = useRef<HTMLAudioElement>(null);
  const job = useRef<AbortController | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [status, setStatus] = useState('');
  useEffect(() => () => job.current?.abort(), []);
  function play(start?: number) {
    const el = player.current;
    if (!el || !url) return;
    if (start !== undefined) el.currentTime = start;
    if (start === undefined && !el.paused) el.pause();
    else void el.play().catch(() => useUi.getState().toast('El audio no se ha podido reproducir.'));
  }
  async function recognize() {
    if (job.current) return job.current.abort();
    const controller = new AbortController();
    job.current = controller;
    setStatus('Preparando modelo de voz…');
    try {
      const blob = await repository.readAsset(recording);
      if (!blob) throw new Error('El audio todavía no está disponible.');
      const segments = await transcribe(blob, controller.signal, setStatus);
      updateMedia(noteId, recording.id, (m) => (m.kind === 'audio' ? { ...m, segments } : m));
      if (!segments.length) useUi.getState().toast('No se ha detectado voz en esta grabación.');
    } catch (e) {
      if (!controller.signal.aborted) useUi.getState().toast((e as Error).message);
    } finally {
      job.current = null;
      setStatus('');
    }
  }
  const matches = recording.segments.filter((s) =>
    normalize(query)
      .split(/\s+/)
      .every((w) => normalize(s.text).includes(w)),
  );
  const segments = editable ? recording.segments : query ? matches : recording.segments.slice(0, 1);
  return (
    <div
      className={styles.audio}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <audio
        ref={player}
        src={url ?? undefined}
        preload="metadata"
        onTimeUpdate={(e) => setPosition(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
      <div className={styles.transport}>
        <button
          type="button"
          disabled={!url}
          className={styles.play}
          aria-label={playing ? 'Pausar audio' : 'Reproducir audio'}
          onClick={() => play()}
        >
          <Icon name={playing ? 'pause' : 'play'} size={18} />
        </button>
        <div className={styles.wave}>
          <svg viewBox="0 0 128 32" preserveAspectRatio="none" aria-hidden="true">
            {recording.peaks.map((v, i) => (
              <line
                key={i}
                x1={i * 2 + 1}
                x2={i * 2 + 1}
                y1={16 - Math.max(1, v * 15)}
                y2={16 + Math.max(1, v * 15)}
                stroke={i / recording.peaks.length < position / recording.duration ? 'var(--brand-2)' : 'currentColor'}
                strokeWidth="1.45"
              />
            ))}
          </svg>
          <input
            type="range"
            min="0"
            max={recording.duration}
            step=".1"
            value={position}
            aria-label="Posición del audio"
            onChange={(e) => {
              if (player.current) player.current.currentTime = Number(e.target.value);
              setPosition(Number(e.target.value));
            }}
          />
        </div>
        <small>{clock(playing ? position : recording.duration)}</small>
      </div>
      {segments.map((s) => (
        <button type="button" className={styles.segment} key={s.start + s.text} onClick={() => play(s.start)}>
          <time>{clock(s.start)}</time> {s.text}
        </button>
      ))}
      {editable && (
        <div className={styles.mediaTools}>
          <button type="button" disabled={!url} onClick={() => void recognize()}>
            {status
              ? 'Cancelar transcripción'
              : recording.segments.length
                ? 'Volver a transcribir'
                : 'Transcribir en español'}
          </button>
          <small aria-live="polite">
            {status || (!recording.segments.length && 'La primera vez se descarga el modelo de voz.')}
          </small>
        </div>
      )}
    </div>
  );
}

export function MediaView({ media, ...props }: Props & { media: Attachment }) {
  return media.kind === 'photo' ? <PhotoView photo={media} {...props} /> : <AudioView recording={media} {...props} />;
}
