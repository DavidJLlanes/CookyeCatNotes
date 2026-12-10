import { Icon } from '@/ui/icons/Icon';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { cardAspect } from '@/core/media';
import { feedback } from '@/features/sound/feedback';
import { Sheet } from '@/ui/Sheet';
import { spring } from '@/ui/motion';
import { removeAttachment, replacePhoto } from './mediaActions';
import type { Attachment, Photo, Recording, Stroke } from '@/core/media';
import { repository } from '@/data';
import { useNotes } from '@/features/notes/notesStore';
import { normalize } from '@/features/notes/selectors';
import { useUi } from '@/features/shell/uiStore';
import { clock, useAssetUrl, useThumbUrl } from './assets';
import { peekThumbUrl } from './thumbs';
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

function Strokes({ photo, draft }: { photo: Photo; draft?: Stroke | null }) {
  const strokes = draft ? [...photo.strokes, draft] : photo.strokes;
  return (
    <>
      {strokes.map((s, i) => (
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
    </>
  );
}

/** Full-screen view of a photo (with its drawings). Tap, ✕ or Esc closes it. */
export function PhotoLightbox({ photo, url, onClose }: { photo: Photo; url: string | null; onClose(): void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return createPortal(
    <motion.div
      className={styles.lightbox}
      role="dialog"
      aria-modal="true"
      aria-label="Foto a pantalla completa"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      onClick={onClose}
    >
      <motion.div
        className={styles.lightboxFrame}
        style={{ ['--ratio' as string]: String(photo.width / photo.height) }}
        initial={{ scale: 0.94 }}
        animate={{ scale: 1 }}
        transition={spring.smooth}
      >
        {url && <img src={url} alt={photo.caption || 'Foto de la nota'} draggable={false} />}
        <svg viewBox={'0 0 ' + photo.width + ' ' + photo.height} aria-hidden="true">
          <Strokes photo={photo} />
        </svg>
      </motion.div>
      {photo.caption && <p className={styles.lightboxCaption}>{photo.caption}</p>}
      <button type="button" className={styles.lightboxClose} aria-label="Cerrar foto" onClick={onClose}>
        <Icon name="close" size={22} />
      </button>
    </motion.div>,
    document.body,
  );
}

/** A photo inside the open note: tap it for its options (view, draw, replace, delete). */
export function PhotoView({ photo, noteId, editable }: Props & { photo: Photo }) {
  const url = useAssetUrl(photo);
  const thumb = peekThumbUrl(photo.id);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [menu, setMenu] = useState(false);
  const [viewer, setViewer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ink, setInk] = useState(false);
  const [color, setColor] = useState('#e0592a');
  const [draft, setDraft] = useState<Stroke | null>(null);
  const current = useRef<{ pointer: number; stroke: Stroke } | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [url]);
  const patch = (change: (p: Photo) => Photo) =>
    updateMedia(noteId, photo.id, (m) => (m.kind === 'photo' ? change(m) : m));
  const point = (e: React.PointerEvent<SVGSVGElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    const clamp = (n: number) => Math.min(1, Math.max(0, n));
    return [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)];
  };
  const act = (fn: () => void) => () => {
    setMenu(false);
    fn();
  };
  return (
    <figure className={styles.figure} data-photo-id={photo.id}>
      <div
        className={styles.image}
        data-editable={editable || undefined}
        style={{ ['--ratio' as string]: String(photo.width / photo.height) }}
        role={ink ? undefined : 'button'}
        tabIndex={ink ? undefined : 0}
        aria-label={ink ? undefined : editable ? 'Opciones de la foto' : 'Ver foto'}
        onClick={() => {
          if (ink) return;
          feedback('tap');
          if (editable) setMenu(true);
          else setViewer(true);
        }}
        onKeyDown={(e) => {
          if (!ink && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            if (editable) setMenu(true);
            else setViewer(true);
          }
        }}
      >
        {/* The wall's thumbnail paints on the first frame; the full photo fades in over it once decoded. */}
        {thumb && <img src={thumb} alt="" aria-hidden="true" draggable={false} />}
        {url && !failed && (
          <img
            key={url}
            src={url}
            alt={photo.caption || 'Foto de la nota'}
            draggable={false}
            decoding="async"
            data-loaded={loaded || undefined}
            className={styles.full}
            onLoad={() => setLoaded(true)}
            onError={() => setFailed(true)}
          />
        )}
        {!thumb && !loaded && (
          <span className={styles.placeholder} data-missing={failed || undefined}>
            <Icon name="image" size={26} />
            <small>{failed ? 'No se puede mostrar esta foto' : 'Cargando la foto…'}</small>
          </span>
        )}
        <svg
          viewBox={'0 0 ' + photo.width + ' ' + photo.height}
          data-inking={ink || undefined}
          aria-label={ink ? 'Dibujar sobre la foto' : undefined}
          aria-hidden={ink ? undefined : true}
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
          <Strokes photo={photo} draft={draft} />
        </svg>
        {editable && !ink && (
          <span className={styles.photoBadge} aria-hidden="true">
            <Icon name="more" size={18} />
          </span>
        )}
        {busy && (
          <span className={styles.placeholder} data-busy>
            <small>Guardando…</small>
          </span>
        )}
      </div>
      {editable ? (
        <>
          {ink && (
            <div className={styles.mediaTools} data-ink>
              <span>Dibuja sobre la foto</span>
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
                <Icon name="undo" size={16} /> Deshacer trazo
              </button>
              <button type="button" data-primary onClick={() => setInk(false)}>
                <Icon name="check" size={16} /> Listo
              </button>
            </div>
          )}
          <input
            className={styles.caption}
            aria-label="Pie de foto"
            placeholder="Añadir pie de foto"
            value={photo.caption}
            onChange={(e) => patch((p) => ({ ...p, caption: e.target.value }))}
          />
          <Sheet open={menu} onClose={() => setMenu(false)} title="Foto" width={360}>
            <div className={styles.captureMenu}>
              <button type="button" onClick={act(() => setViewer(true))} disabled={!url}>
                <Icon name="eye" /> Ver a pantalla completa
              </button>
              <button type="button" onClick={act(() => setInk(true))}>
                <Icon name="edit" /> Dibujar sobre la foto
              </button>
              {photo.strokes.length > 0 && (
                <button
                  type="button"
                  onClick={act(() => {
                    const before = photo.strokes;
                    patch((p) => ({ ...p, strokes: [] }));
                    useUi.getState().toast('Dibujo borrado', {
                      label: 'Deshacer',
                      run: () => patch((p) => ({ ...p, strokes: before })),
                    });
                  })}
                >
                  <Icon name="undo" /> Borrar el dibujo
                </button>
              )}
              <button type="button" onClick={() => picker.current?.click()}>
                <Icon name="image" /> Sustituir foto
              </button>
              <button type="button" data-danger onClick={act(() => void removeAttachment(noteId, photo.id))}>
                <Icon name="trash" /> Eliminar foto
              </button>
            </div>
          </Sheet>
          <input
            hidden
            ref={picker}
            type="file"
            accept="image/*"
            aria-label="Foto nueva"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              setMenu(false);
              if (!file) return;
              setBusy(true);
              replacePhoto(noteId, photo.id, file)
                .catch(() => useUi.getState().toast('No se pudo sustituir la foto. Prueba con otra imagen.'))
                .finally(() => setBusy(false));
            }}
          />
        </>
      ) : (
        photo.caption && <figcaption>{photo.caption}</figcaption>
      )}
      <AnimatePresence>
        {viewer && <PhotoLightbox photo={photo} url={url} onClose={() => setViewer(false)} />}
      </AnimatePresence>
    </figure>
  );
}

/**
 * A photo on a wall card: a light thumbnail, cropped to a calm frame, loaded
 * when the card comes near the screen. `more` = further photos in the note.
 */
export function PhotoThumb({ photo, more = 0, fixed }: { photo: Photo; more?: number; fixed?: boolean }) {
  const frame = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = frame.current;
    if (!el || near) return;
    if (typeof IntersectionObserver === 'undefined') return setNear(true);
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), {
      rootMargin: '600px 0px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);
  const { url, missing } = useThumbUrl(photo, near);
  useEffect(() => setFailed(false), [url]);
  const ratio = fixed ? 16 / 10 : cardAspect(photo.width, photo.height);
  return (
    <figure className={styles.thumb} data-photo-thumb>
      <div ref={frame} className={styles.thumbFrame} style={{ aspectRatio: String(ratio) }}>
        {url && !failed ? (
          <img
            src={url}
            alt={photo.caption || 'Foto de la nota'}
            draggable={false}
            decoding="async"
            onError={() => setFailed(true)}
          />
        ) : (
          <span className={styles.placeholder} data-missing={missing || failed || undefined}>
            <Icon name="image" size={22} />
            {(missing || failed) && <small>{failed ? 'Foto no disponible' : 'Foto sincronizándose'}</small>}
          </span>
        )}
        {photo.strokes.length > 0 && (
          <svg
            viewBox={'0 0 ' + photo.width + ' ' + photo.height}
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
          >
            <Strokes photo={photo} />
          </svg>
        )}
        {more > 0 && <span className={styles.more}>+{more}</span>}
      </div>
      {photo.caption && <figcaption>{photo.caption}</figcaption>}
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
          data-playing={playing || undefined}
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
          <button
            type="button"
            data-danger
            aria-label="Eliminar audio"
            onClick={() => {
              job.current?.abort();
              player.current?.pause();
              void removeAttachment(noteId, recording.id);
            }}
          >
            <Icon name="trash" size={16} /> Eliminar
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
