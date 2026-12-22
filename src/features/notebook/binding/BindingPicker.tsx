import { allowTilt, supportsTilt } from '@/features/physical/tilt';
import { dividerLabels } from '../SectionTabs';
import { dividerOrder } from './binding';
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
  const [denied, setDenied] = useState(false);
  const [draft, setDraft] = useState<ReturnType<typeof dividerOrder> | null>(null);
  const order = draft ?? dividerOrder(binding.order);
  const close = () => {
    if (draft) patch({ order:draft });
    setDraft(null);
    show(false);
  };
  const shift = (i: number, step: number) => {
    const next = order.slice();
    next.splice(i+step,0,...next.splice(i,1));
    setDraft(next);
  };
  const marked = binding.bookmark ?? todayKey();
  return <>
    <button className={className} type="button" title="Personalizar encuadernación" aria-label="Personalizar encuadernación" onClick={() => show(true)}>
      <Icon name="binder" size={18} />
    </button>
    <Sheet open={open} onClose={close} title="Encuadernación" width={480}>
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
        {supportsTilt() && <label>Reflejos al inclinar
          <Switch label="Reflejos al inclinar" checked={!!binding.tilt} onChange={async checked => {
            const enabled = checked && await allowTilt();
            setDenied(checked && !enabled);
            const store = useSettings.getState();
            store.set('binding',{...store.binding,tilt:enabled});
          }} />
        </label>}
        {denied && <small role="status">No se pudo acceder al sensor de inclinación.</small>}
        <fieldset>
          <legend>Orden de las pestañas</legend>
          {order.map((id,i) => <div key={id} style={{display:'flex',alignItems:'center',gap:6}}>
            <span style={{flex:1}}>{dividerLabels[id]}</span>
            {[-1,1].map(step => <button key={step} type="button" disabled={!order[i+step]}
              style={{width:40,height:38,color:'var(--text)',background:'var(--enamel)',borderRadius:18}}
              aria-label={(step < 0 ? 'Subir ' : 'Bajar ') + dividerLabels[id]} onClick={() => shift(i,step)}>
              {step < 0 ? '↑' : '↓'}
            </button>)}
          </div>)}
        </fieldset>
        <button type="button" onClick={close} style={{padding:12,borderRadius:22,background:'var(--enamel)',color:'var(--text)'}}>Listo</button>
      </div>
    </Sheet>
  </>;
}
