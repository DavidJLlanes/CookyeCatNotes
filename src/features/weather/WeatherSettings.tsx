import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useSettings, type WeatherMode } from '@/features/settings/settingsStore';
import { feedback } from '@/features/sound/feedback';
import { Button, Segmented } from '@/ui/Controls';
import { Icon } from '@/ui/icons/Icon';
import { Icon3D } from '@/ui/icons/Icon3D';
import {
  currentPosition,
  describeWeather,
  flagOf,
  fold,
  reversePlace,
  searchPlaces,
  type WeatherPlace,
} from './weather';
import { WeatherIcon } from './WeatherIcon';
import { refreshWeather, useWeather } from './weatherStore';
import styles from './WeatherSettings.module.css';

const MODES: { value: WeatherMode; label: string }[] = [
  { value: 'off', label: 'No' },
  { value: 'city', label: 'Ciudad' },
  { value: 'geo', label: 'Ubicación' },
];

function secondary(p: WeatherPlace): string {
  return [p.region, p.country].filter(Boolean).join(' · ');
}

/** «León» with the typed letters picked out. */
function Highlight({ text, query }: { text: string; query: string }): ReactNode {
  const needle = fold(query);
  const at = needle ? fold(text).indexOf(needle) : -1;
  // fold() only drops combining marks, so for precomposed text the indices line up.
  if (at < 0 || fold(text).length !== text.length) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + needle.length)}</mark>
      {text.slice(at + needle.length)}
    </>
  );
}

/** Town search with suggestions as you type («Le» → León, Lérida, Lepe…). */
function CityPicker() {
  const place = useSettings((s) => s.weatherPlace);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(!place);
  const [results, setResults] = useState<WeatherPlace[]>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [active, setActive] = useState(0);
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) {
      setResults([]);
      setState('idle');
      return;
    }
    const ctrl = new AbortController();
    setState('loading');
    const id = window.setTimeout(() => {
      searchPlaces(text, place ?? undefined, ctrl.signal).then(
        (list) => {
          setResults(list);
          setActive(0);
          setState('done');
        },
        (err: unknown) => {
          if ((err as Error)?.name !== 'AbortError') setState('error');
        },
      );
    }, 220);
    return () => {
      ctrl.abort();
      window.clearTimeout(id);
    };
    // Searching near the current place only biases the order; don't re-run when it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const choose = (p: WeatherPlace): void => {
    feedback('pick');
    useSettings.getState().set('weatherPlace', p);
    setQuery('');
    setResults([]);
    setEditing(false);
    input.current?.blur();
    void refreshWeather(true);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'ArrowDown' && results.length) {
      e.preventDefault();
      setActive((i) => (i + 1) % results.length);
    } else if (e.key === 'ArrowUp' && results.length) {
      e.preventDefault();
      setActive((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === 'Enter' && results[active]) {
      e.preventDefault();
      choose(results[active]);
    } else if (e.key === 'Escape' && (query || place)) {
      e.stopPropagation();
      setQuery('');
      if (place) setEditing(false);
    }
  };

  const open = editing && query.trim().length >= 2;

  if (!editing && place) {
    return (
      <div className={styles.chosen}>
        <span className={styles.flag} aria-hidden="true">
          {flagOf(place.countryCode) || '📍'}
        </span>
        <span className={styles.placeText}>
          <strong>{place.name}</strong>
          {secondary(place) && <small>{secondary(place)}</small>}
        </span>
        <Button
          variant="ghost"
          onClick={() => {
            setEditing(true);
            requestAnimationFrame(() => input.current?.focus());
          }}
        >
          Cambiar
        </Button>
      </div>
    );
  }

  return (
    <div className={styles.picker}>
      <div className={styles.field} data-open={open || undefined}>
        <Icon name="search" size={17} />
        <input
          ref={input}
          className={styles.input}
          type="search"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
          aria-label="Ciudad"
          placeholder="Escribe tu ciudad"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKey}
        />
        {state === 'loading' && <span className={styles.spinner} aria-hidden="true" />}
        {place && !query && (
          <button type="button" className={styles.cancel} onClick={() => setEditing(false)}>
            Cancelar
          </button>
        )}
      </div>
      <AnimatePresence>
        {open && (
          <motion.ul
            id={listId}
            role="listbox"
            aria-label="Ciudades"
            className={styles.list}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4, transition: { duration: 0.12 } }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            {results.map((p, i) => (
              <li
                key={`${p.name}-${p.lat.toFixed(3)}-${p.lon.toFixed(3)}`}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className={styles.option}
                data-active={i === active || undefined}
                onPointerEnter={() => setActive(i)}
                // Keep the focus in the field (and the keyboard up on phones) until the choice.
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => choose(p)}
              >
                <span className={styles.flag} aria-hidden="true">
                  {flagOf(p.countryCode) || '📍'}
                </span>
                <span className={styles.placeText}>
                  <strong>
                    <Highlight text={p.name} query={query} />
                  </strong>
                  {secondary(p) && <small>{secondary(p)}</small>}
                </span>
              </li>
            ))}
            {state === 'done' && !results.length && (
              <li className={styles.empty} role="presentation">
                Ninguna ciudad con «{query.trim()}»
              </li>
            )}
            {state === 'error' && (
              <li className={styles.empty} role="presentation">
                No se pudo buscar. ¿Hay conexión?
              </li>
            )}
            {state === 'loading' && !results.length && (
              <li className={styles.empty} role="presentation">
                Buscando…
              </li>
            )}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

function GeoPicker() {
  const place = useSettings((s) => s.weatherPlace);
  const [state, setState] = useState<'idle' | 'busy' | 'denied' | 'error'>('idle');

  const locate = async (): Promise<void> => {
    feedback('tap');
    setState('busy');
    try {
      const pos = await currentPosition({ maximumAge: 0 });
      const named = (await reversePlace(pos)) ?? { name: '', ...pos };
      if (useSettings.getState().weatherMode !== 'geo') return;
      useSettings.getState().set('weatherPlace', named);
      setState('idle');
      void refreshWeather(true);
    } catch (err) {
      setState((err as GeolocationPositionError)?.code === 1 ? 'denied' : 'error');
    }
  };

  // First time in this mode: ask right away (the person just tapped «Ubicación»).
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void locate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className={styles.picker}>
      <div className={styles.chosen}>
        <span className={styles.flag} aria-hidden="true">
          📍
        </span>
        <span className={styles.placeText}>
          <strong>
            {state === 'busy' ? 'Buscando dónde estás…' : place ? place.name || 'Tu ubicación' : 'Sin ubicación'}
          </strong>
          {state !== 'busy' && place && secondary(place) && <small>{secondary(place)}</small>}
        </span>
        <Button variant="ghost" onClick={() => void locate()} disabled={state === 'busy'}>
          Actualizar
        </Button>
      </div>
      {state === 'denied' && (
        <p className={styles.note}>
          La ubicación está bloqueada para esta web. Permítela en los ajustes del navegador o elige una ciudad.
        </p>
      )}
      {state === 'error' && <p className={styles.note}>No se pudo saber dónde estás. Inténtalo de nuevo o elige una ciudad.</p>}
    </div>
  );
}

/** Ajustes › El tiempo: hidden, a town, or the device's location. */
export function WeatherSettings() {
  const mode = useSettings((s) => s.weatherMode);
  const weather = useWeather();
  const info = weather && describeWeather(weather.reading.code);

  const setMode = (m: WeatherMode): void => {
    const s = useSettings.getState();
    // A town and a located place are different things: don't carry one into the other.
    if (m !== s.weatherMode && m !== 'off') s.set('weatherPlace', null);
    s.set('weatherMode', m);
  };

  return (
    <div className={styles.wrap}>
      <div className={styles.row}>
        <Icon3D name="cloud" tone="blue" size={34} />
        <span className={styles.label}>Junto al saludo</span>
        <Segmented<WeatherMode> label="El tiempo" value={mode} onChange={setMode} options={MODES} />
      </div>
      {mode === 'city' && <CityPicker />}
      {mode === 'geo' && <GeoPicker />}
      {weather && info && (
        <p className={styles.preview}>
          <WeatherIcon kind={info.kind} isDay={weather.reading.isDay} size={18} />
          Ahora {weather.reading.temp}°, {info.label.toLowerCase()}
          {weather.place.name ? ` en ${weather.place.name}` : ''}
        </p>
      )}
    </div>
  );
}
