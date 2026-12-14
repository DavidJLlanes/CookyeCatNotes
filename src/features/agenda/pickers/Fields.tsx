import { useRef, useState, type ReactNode } from 'react';
import type { DayKey } from '@/core/agenda';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import type { GlyphName } from '@/ui/icons/glyphs';
import { shortDate } from '../format';
import { DatePicker } from './DatePicker';
import { Popover } from '@/features/notebook/popover/Popover';
import { AlertPicker, REPEATS, RepeatPicker, type Repeat } from './RepeatPicker';
import { TimePicker } from './TimePicker';

interface TriggerProps {
  className?: string;
  icon: GlyphName;
  text: string;
  set: boolean;
  label: string;
  width?: number;
  children(close: () => void): ReactNode;
}

/** A pill that opens one of the agenda's pickers on the planner's paper. */
function Trigger({ className, icon, text, set, label, width, children }: TriggerProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={className}
        data-set={set || undefined}
        data-open={open || undefined}
        aria-label={`${label}${set ? `: ${text}` : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={label}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name={icon} size={15} strokeWidth={2.1} />
        {text && <span>{text}</span>}
      </button>
      <Popover open={open} anchor={ref} onClose={() => setOpen(false)} label={label} width={width}>
        {children(() => setOpen(false))}
      </Popover>
    </>
  );
}

export function TimeField({ value, onChange, className, showLabel = true }: { value: string; onChange(v: string): void; className?: string; showLabel?: boolean }) {
  return (
    <Trigger className={className} icon="clock" text={value || (showLabel ? t.agenda.time : '')} set={Boolean(value)} label={t.agenda.time} width={292}>
      {(close) => <TimePicker value={value} onChange={onChange} onDone={close} />}
    </Trigger>
  );
}

export function RepeatField({ value, onChange, className }: { value: Repeat; onChange(v: Repeat): void; className?: string }) {
  const label = value === 'none' ? '' : REPEATS.find((r) => r.value === value)!.label;
  return (
    <Trigger className={className} icon="repeat" text={label} set={value !== 'none'} label={t.agenda.repeat} width={284}>
      {(close) => (
        <RepeatPicker
          value={value}
          onChange={(v) => {
            onChange(v);
            close();
          }}
        />
      )}
    </Trigger>
  );
}

export function AlertField({
  value,
  onChange,
  className,
  long = false,
}: {
  value: number | undefined;
  onChange(v: number | undefined): void;
  className?: string;
  /** Spell it out ("15 min antes", "Sin aviso"), for menus with room. */
  long?: boolean;
}) {
  const text = long
    ? value === undefined
      ? t.agenda.alertNone
      : (t.agenda.alertOptions[value] ?? '')
    : value === undefined
      ? ''
      : (t.agenda.alertShort[value] ?? '');
  return (
    <Trigger className={className} icon="bell" text={text} set={value !== undefined} label={t.agenda.alert} width={260}>
      {(close) => (
        <AlertPicker
          value={value}
          onChange={(v) => {
            onChange(v);
            close();
          }}
        />
      )}
    </Trigger>
  );
}

export function DateField({ value, onChange, className, text }: { value: DayKey; onChange(v: DayKey): void; className?: string; text?: string }) {
  return (
    <Trigger className={className} icon="calendar" text={text ?? shortDate(value)} set label={t.agenda.day} width={300}>
      {(close) => (
        <DatePicker
          value={value}
          onPick={(d) => {
            onChange(d);
            close();
          }}
        />
      )}
    </Trigger>
  );
}
