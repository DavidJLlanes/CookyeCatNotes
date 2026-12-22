import { memo, useRef, useState, type PointerEvent } from 'react';
import { type InkName, type PenPoint, type PenStroke } from '@/core/writing';
import { nibPath, nibPoint, PEN_HEIGHT, PEN_WIDTH } from './nib';
import styles from './PenPad.module.css';

const viewBox = `0 0 ${PEN_WIDTH} ${PEN_HEIGHT}`;
const Stroke = memo(function Stroke({ stroke, fresh }: { stroke: PenStroke; fresh?: boolean }) {
  return <path fill="currentColor" data-writing-ink={stroke.ink} d={nibPath(stroke.points)}
    className={fresh ? styles.wet : undefined} />;
});

export const Handwriting = memo(function Handwriting({ strokes }: { strokes: PenStroke[] }) {
  return <svg className={styles.sample} viewBox={viewBox} role="img" aria-label="Escritura a mano">
    {strokes.map((stroke, i) => <Stroke key={i} stroke={stroke} />)}
  </svg>;
});

interface Draft {
  id: number;
  time: number;
  rect: DOMRect;
  points: PenPoint[];
  frame: number;
}

export function PenPad({ ink, strokes, save }: {
  ink: InkName;
  strokes: PenStroke[];
  save(strokes: PenStroke[]): void;
}) {
  const draft = useRef<Draft | null>(null);
  const line = useRef<SVGPathElement>(null);
  const [last, setLast] = useState<PenStroke>();
  const [redo, setRedo] = useState<PenStroke[]>([]);

  function sample(event: PointerEvent<SVGSVGElement>) {
    const pen = draft.current;
    if (!pen || event.pointerId !== pen.id) return;
    const batch = event.nativeEvent.getCoalescedEvents?.();
    for (const point of batch?.length ? batch : [event.nativeEvent]) {
      const x = (point.clientX - pen.rect.left) * PEN_WIDTH / pen.rect.width;
      const y = (point.clientY - pen.rect.top) * PEN_HEIGHT / pen.rect.height;
      const prev = pen.points.at(-1);
      if (prev && Math.hypot(x - prev[0], y - prev[1]) < 1.6) continue;
      pen.points.push(nibPoint(x, y, point.timeStamp - pen.time,
        point.pointerType === 'pen' ? point.pressure : null, prev));
      pen.time = point.timeStamp;
    }
    if (!pen.frame) pen.frame = requestAnimationFrame(() => {
      line.current?.setAttribute('d', nibPath(pen.points));
      pen.frame = 0;
    });
  }

  function finish(event: PointerEvent<SVGSVGElement>) {
    const pen = draft.current;
    if (!pen || pen.id !== event.pointerId) return;
    if (event.type === 'pointerup') sample(event);
    cancelAnimationFrame(pen.frame);
    line.current?.removeAttribute('d');
    draft.current = null;
    if (!pen.points.length) return;
    const stroke = { ink, points: pen.points };
    setLast(stroke);
    setRedo([]);
    save([...strokes, stroke]);
  }

  return <div className={styles.pad}>
    <svg viewBox={viewBox} className={styles.canvas} aria-label="Escribir con pluma" role="img"
      onPointerDown={event => {
        if (draft.current || event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        draft.current = { id: event.pointerId, time: event.timeStamp, rect: event.currentTarget.getBoundingClientRect(), points: [], frame: 0 };
        sample(event);
      }}
      onPointerMove={sample} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
      {strokes.map((stroke, i) => <Stroke key={i} stroke={stroke} fresh={last === stroke} />)}
      <path ref={line} data-writing-ink={ink} fill="currentColor" />
    </svg>
    <div className={styles.actions}>
      <button type="button" disabled={!strokes.length} onClick={() => {
        setRedo([...redo, strokes[strokes.length - 1]!]);
        save(strokes.slice(0, -1));
      }}>Deshacer trazo</button>
      <button type="button" disabled={!redo.length} onClick={() => {
        save([...strokes, redo[redo.length - 1]!]);
        setRedo(redo.slice(0, -1));
      }}>Rehacer trazo</button>
    </div>
  </div>;
}
