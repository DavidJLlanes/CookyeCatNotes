import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import shared from '@/features/notebook/popover/shared.module.css';
import styles from './TimePicker.module.css';

const ROW = 36;
const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));
const PRESETS: { label: string; time: string }[] = [
  { label: t.agenda.morning, time: '09:00' },
  { label: t.agenda.noon, time: '13:00' },
  { label: t.agenda.afternoon, time: '17:00' },
  { label: t.agenda.evening, time: '20:30' },
];

/**
 * A wheel: the row in the middle band is the value. Scrolling snaps to a row
 * and picks it; tapping a row brings it to the band.
 */
function Wheel({ items, value, onPick, label }: { items: string[]; value: number; onPick(i: number): void; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const settling = useRef(0);
  const last = useRef(value);
  // Only the person's own scrolling picks a value; placing the wheel on open must not.
  const touched = useRef(false);
  const touch = (): void => {
    touched.current = true;
  };

  useLayoutEffect(() => {
    const el = ref.current;
    if (el && Math.round(el.scrollTop / ROW) !== value) el.scrollTop = value * ROW;
    last.current = value;
  }, [value]);

  const onScroll = (): void => {
    if (!touched.current) return;
    cancelAnimationFrame(settling.current);
    settling.current = requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      const i = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ROW)));
      if (i !== last.current) {
        last.current = i;
        feedback('soft');
        onPick(i);
      }
    });
  };
  useEffect(() => () => cancelAnimationFrame(settling.current), []);

  return (
    <div className={styles.wheelWrap}>
      <div
        ref={ref}
        className={styles.wheel}
        role="listbox"
        aria-label={label}
        tabIndex={0}
        onScroll={onScroll}
        onPointerDown={touch}
        onWheel={touch}
        onTouchStart={touch}
        onKeyDown={touch}
      >
        {items.map((it, i) => (
          <button
            key={it}
            type="button"
            role="option"
            aria-selected={i === value}
            className={styles.row}
            data-selected={i === value || undefined}
            onClick={() => {
              ref.current?.scrollTo({ top: i * ROW, behavior: 'smooth' });
              onPick(i);
            }}
          >
            {it}
          </button>
        ))}
      </div>
    </div>
  );
}

interface TimePickerProps {
  value: string;
  onChange(value: string): void;
  onDone(): void;
}

/** Hours and minutes on two wheels, a few common times, and «Sin hora». */
export function TimePicker({ value, onChange, onDone }: TimePickerProps) {
  const [h, m] = value ? value.split(':').map(Number) : [9, 0];
  const [hour, setHour] = useState(h ?? 9);
  const [min, setMin] = useState(Math.min(11, Math.round((m ?? 0) / 5)));
  const shown = `${HOURS[hour]}:${MINUTES[min]}`;
  const commit = useCallback(
    (nh: number, nm: number) => onChange(`${HOURS[nh]}:${MINUTES[nm]}`),
    [onChange],
  );

  return (
    <div>
      <div className={shared.head}>
        <span className={shared.kicker}>{t.agenda.time}</span>
        <span className={shared.big} data-empty={!value || undefined}>
          {shown}
        </span>
      </div>
      <div className={shared.chips}>
        {PRESETS.map((p) => (
          <button
            key={p.time}
            type="button"
            className={shared.chip}
            data-active={value === p.time || undefined}
            onClick={() => {
              const [ph, pm] = p.time.split(':').map(Number) as [number, number];
              setHour(ph);
              setMin(pm / 5);
              onChange(p.time);
              feedback('tap');
            }}
          >
            {p.label} · {p.time}
          </button>
        ))}
      </div>
      <div className={styles.wheels}>
        <span className={styles.band} aria-hidden="true" />
        <Wheel
          items={HOURS}
          value={hour}
          label={t.agenda.hours}
          onPick={(i) => {
            setHour(i);
            commit(i, min);
          }}
        />
        <span className={styles.colon} aria-hidden="true">
          :
        </span>
        <Wheel
          items={MINUTES}
          value={min}
          label={t.agenda.minutes}
          onPick={(i) => {
            setMin(i);
            commit(hour, i);
          }}
        />
      </div>
      <div className={shared.foot}>
        <button
          type="button"
          className={shared.ghost}
          onClick={() => {
            onChange('');
            onDone();
          }}
        >
          {t.agenda.noTime}
        </button>
        <button
          type="button"
          className={shared.done}
          onClick={() => {
            if (!value) onChange(shown);
            onDone();
          }}
        >
          {t.agenda.ok}
        </button>
      </div>
    </div>
  );
}
