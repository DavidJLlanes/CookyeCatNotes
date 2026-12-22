import { useState } from 'react';
import { Icon } from '@/ui/icons/Icon';
import { Sheet } from '@/ui/Sheet';
import { Switch } from '@/ui/Controls';
import { useSettings } from '@/features/settings/settingsStore';
import { longDate } from '@/features/agenda/format';
import { type DayKey, todayKey } from '@/core/agenda';
import { leathers, metals, monogram, type Binding } from './binding';
import styles from './BindingPicker.module.css';

function Samples<K extends string>({ label, items, selected, choose }: {
  label: string;
  items: Record<K, readonly [string, string, ...string[]]>;
  selected: K;
  choose(key: K): void;
}) {
  return <fieldset>
    <legend>{label}</legend>
    <div className={styles.samples}>
      {(Object.keys(items) as K[]).map(key => (
        <button type="button" key={key} aria-pressed={key === selected} onClick={() => choose(key)}>
          <span aria-hidden="true" style={{ backgroundColor: items[key][1] }} />
          {items[key][0]}
        </button>
      ))}
    </div>
  </fieldset>;
}

export function BindingPicker({ day, className }: { day: DayKey; className?: string }) {
  const [open, show] = useState(false);
  const { name, binding, set } = useSettings();
  const patch = (change: Partial<Binding>) => set('binding', { ...binding, ...change });
  const letters = monogram(name, binding.initials);
  const marked = binding.bookmark ?? todayKey();
  return <>
    <button className={className} type="button" title="Personalizar encuadernación" aria-label="Personalizar encuadernación" onClick={() => show(true)}>
      <Icon name="binder" size={18} />
    </button>
    <Sheet open={open} onClose={() => show(false)} title="Encuadernación" width={480}>
      <div className={styles.options}>
        <div className={styles.swatch} aria-hidden="true" style={{ backgroundColor: leathers[binding.leather][1] }}>
          <i style={{ backgroundColor: metals[binding.metal][1] }} />
          {letters || 'CookyeCat'}
        </div>
        <Samples label="Cuero" items={leathers} selected={binding.leather} choose={leather => patch({ leather })} />
        <Samples label="Herrajes" items={metals} selected={binding.metal} choose={metal => patch({ metal })} />
        <label>Iniciales en oro
          <input value={letters} placeholder="Sin grabado" maxLength={4} autoCapitalize="characters"
            onChange={event => patch({ initials: monogram('', event.target.value) })} />
        </label>
        <label>Entrar con la agenda cerrada
          <Switch label="Entrar con la agenda cerrada" checked={binding.startClosed} onChange={startClosed => patch({ startClosed })} />
        </label>
        <label>Marcapáginas de seda
          <Switch label="Marcapáginas de seda" checked={binding.ribbon} onChange={ribbon => patch({ ribbon })} />
        </label>
        {binding.ribbon && <div className={styles.mark}>
          <span>La cinta abre {binding.bookmark ? longDate(marked) + ' de ' + marked.slice(0, 4) : 'el día de hoy'}.</span>
          <button type="button" onClick={() => patch({ bookmark: day })}>Marcar el {longDate(day).toLowerCase()}</button>
          {binding.bookmark && <button type="button" onClick={() => patch({ bookmark: null })}>Seguir el día de hoy</button>}
        </div>}
      </div>
    </Sheet>
  </>;
}
