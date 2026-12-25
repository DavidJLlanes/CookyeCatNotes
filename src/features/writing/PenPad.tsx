import { memo, useRef, useState, type PointerEvent } from 'react';
import { type InkName, type PenPoint, type PenStroke } from '@/core/writing';
import { feedback } from '@/features/sound/feedback';
import { Icon } from '@/ui/icons/Icon';
import { nibPath, nibPoint, PEN_HEIGHT, PEN_WIDTH, strokeAt } from './nib';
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

/** How far from a line the eraser still catches it, in screen pixels: about a fingertip. */
const ERASER_REACH = 12;

interface History {
  /** The drawing these steps lead to. If it changed elsewhere (sync), they no longer apply. */
  at: PenStroke[];
  past: PenStroke[][];
  future: PenStroke[][];
}

export function PenPad({ ink, strokes, save, erase = false }: {
  ink: InkName;
  strokes: PenStroke[];
  /** Start with the eraser in hand. */
  erase?: boolean;
  save(strokes: PenStroke[]): void;
}) {
  const draft = useRef<Draft | null>(null);
  const line = useRef<SVGPathElement>(null);
  const [last, setLast] = useState<PenStroke>();
  const [erasing, setErasing] = useState(erase);
  const [history, setHistory] = useState<History>({ at: strokes, past: [], future: [] });
  const { past, future } = history.at === strokes ? history : { past: [], future: [] };
  /** The eraser can touch two strokes before the next render: always start from the newest drawing. */
  const latest = useRef(strokes);
  latest.current = strokes;

  function change(next: PenStroke[], steps: Omit<History, 'at'>) {
    latest.current = next;
    setHistory({ at: next, ...steps });
    save(next);
  }

  const edit = (next: PenStroke[]) => {
    const before = latest.current;
    setHistory(h => ({ at: next, past: [...(h.at === before ? h.past : []), before], future: [] }));
    latest.current = next;
    save(next);
  };

  function rub(event: PointerEvent<SVGSVGElement>) {
    const pen = draft.current;
    if (!pen || event.pointerId !== pen.id) return;
    const scale = PEN_WIDTH / pen.rect.width;
    const batch = event.nativeEvent.getCoalescedEvents?.();
    let next = latest.current;
    for (const point of batch?.length ? batch : [event.nativeEvent]) {
      const hit = strokeAt(next, (point.clientX - pen.rect.left) * scale, (point.clientY - pen.rect.top) * scale, ERASER_REACH * scale);
      if (hit >= 0) next = next.filter((_, i) => i !== hit);
    }
    if (next === latest.current) return;
    feedback('soft');
    edit(next);
  }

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
    if (event.type === 'pointerup' && !erasing) sample(event);
    cancelAnimationFrame(pen.frame);
    line.current?.removeAttribute('d');
    draft.current = null;
    if (!pen.points.length) return;
    const stroke = { ink, points: pen.points };
    setLast(stroke);
    edit([...latest.current, stroke]);
  }

  return <div className={styles.pad}>
    <div className={styles.tools} role="group" aria-label="Pluma o goma">
      <button type="button" aria-pressed={!erasing} onClick={() => setErasing(false)}>
        <Icon name="edit" size={18} /> Pluma
      </button>
      <button type="button" aria-pressed={erasing} onClick={() => setErasing(true)}>
        <Icon name="eraser" size={18} /> Goma
      </button>
    </div>
    <svg viewBox={viewBox} className={styles.canvas} data-erasing={erasing || undefined}
      aria-label={erasing ? 'Borrar trazos' : 'Escribir con pluma'} role="img"
      onPointerDown={event => {
        if (draft.current || event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        draft.current = { id: event.pointerId, time: event.timeStamp, rect: event.currentTarget.getBoundingClientRect(), points: [], frame: 0 };
        (erasing ? rub : sample)(event);
      }}
      onPointerMove={erasing ? rub : sample} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
      {strokes.map((stroke, i) => <Stroke key={i} stroke={stroke} fresh={last === stroke} />)}
      <path ref={line} data-writing-ink={ink} fill="currentColor" />
    </svg>
    {erasing && <p className={styles.hint}>Toca un trazo para borrarlo.</p>}
    <div className={styles.actions}>
      <button type="button" disabled={!past.length && !strokes.length} onClick={() => {
        // Nothing done here yet: take back the last stroke of an earlier day.
        change(past.at(-1) ?? strokes.slice(0, -1), { past: past.slice(0, -1), future: [...future, strokes] });
      }}><Icon name="undo" size={18} /> Deshacer</button>
      <button type="button" disabled={!future.length} onClick={() => {
        change(future.at(-1)!, { past: [...past, strokes], future: future.slice(0, -1) });
      }}><Icon name="redo" size={18} /> Rehacer</button>
      <button type="button" data-danger disabled={!strokes.length} onClick={() => {
        feedback('trash');
        edit([]);
      }}><Icon name="trash" size={18} /> Borrar todo</button>
    </div>
  </div>;
}
