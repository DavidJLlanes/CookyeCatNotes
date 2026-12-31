import { useEffect, useRef, useState } from 'react';
import { dayItems, todayKey } from '@/core/agenda';
import { useAgenda } from '@/features/agenda/useAgenda';
import { useNotes } from '@/features/notes/notesStore';
import { useSettings } from '@/features/settings/settingsStore';
import { useUi } from '@/features/shell/uiStore';
import { feedback } from '@/features/sound/feedback';
import { Switch } from '@/ui/Controls';
import { useReducedEffects } from '@/ui/useReducedEffects';
import { useCatShow } from './catShowStore';
import { finished, moodFor, costumes, rewards, seasonal, usePet } from './petStore';
import css from './Companion.module.css';

const poses = ['Dormido', 'Estirándose', 'Bostezando', 'Jugando', 'Mimos', 'Fiesta', 'Navidad', 'Halloween', 'Verano', 'Tranquilo'];

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return now;
}

function Cat({ pose }: { pose: number }) {
  const accessory = usePet((s) => s.accessory);
  const reduced = useReducedEffects();
  const [happy, setHappy] = useState(false);
  const end = useRef(0);
  useEffect(() => () => clearTimeout(end.current), []);
  const pet = () => {
    if (end.current) return;
    feedback('purr');
    setHappy(true);
    end.current = window.setTimeout(() => { setHappy(false); end.current = 0; }, 1450);
  };
  const frame = happy ? 4 : pose;
  return (
    <button type="button" className={css.cat} aria-label="Acariciar a KookyeCat"
      data-still={reduced || undefined} onClick={pet} onPointerUp={pet}
      onPointerMove={(e) => { if (e.buttons === 1) pet(); }}>
      <span key={frame} className={css.pose} data-frame={frame} aria-hidden="true"
        style={{ backgroundPosition: frame === 9 ? 'center' : (frame % 3) * 50 + '% ' + Math.floor(frame / 3) * 50 + '%' }}>
        {frame === 9 && accessory > 0 && (
          <svg className={css.jewel} viewBox="0 0 100 100" fill="#c47b36" stroke="#69371c" strokeWidth="1.1" strokeLinejoin="round">
            {accessory === 1 && <g fill="#a63728"><path d="M40 54Q26 44 29 60L40 56 50 60Q54 44 40 54Z"/><circle cx="40" cy="55" r="2.6" fill="#ffda88"/></g>}
            {accessory === 2 && <><path d="M25 51Q41 58 56 51" fill="none" strokeWidth="3"/><circle cx="41" cy="57" r="5" fill="#ffd47d"/><path d="M41 54v6m-3-3h6"/></>}
            {accessory === 3 && <path d="M31 14 29 4 36 9 41 1 46 9 52 4 50 14Z" fill="#f3bd51"/>}
          </svg>
        )}
      </span>
      {happy && <span className={css.heart} aria-hidden>♥</span>}
    </button>
  );
}

function useOutfit(now: Date) {
  const choice = usePet((s) => s.costume);
  const name = seasonal(now.getMonth() + 1, choice);
  return name === 'Sin disfraz' ? 9 : poses.indexOf(name);
}

export function PetSettings() {
  const p = usePet();
  const now = useClock();
  const outfit = useOutfit(now);
  const [demo, setDemo] = useState<number | null>(null);
  const sound = useSettings((s) => s.sounds);
  return <div className={css.settings}>
    <div><strong>Modo discreto</strong>
      <Switch label="Modo discreto" checked={p.quiet} onChange={(quiet) => usePet.setState({ quiet })} />
    </div>
    {p.quiet ? <small>Mascota oculta. Conservas tus premios.</small> : <>
      <div>
        <Cat pose={demo ?? outfit}/>
        <small>Acaríciame {sound ? 'para oírme ronronear.' : 'o activa los sonidos de toque para oírme.'}
          <br/>Días de uso en este dispositivo: {p.days}</small>
      </div>
      <label>Postura
        <select value={demo ?? -1} onChange={(e) => setDemo(+e.target.value < 0 ? null : +e.target.value)}>
          <option value="-1">Habitual</option>
          {poses.slice(0, 6).map((name, i) => <option value={i} key={name}>{name}</option>)}
        </select>
      </label>
      <label>Disfraz
        <select value={p.costume} onChange={(e) => {
          setDemo(null);
          usePet.setState({ costume: costumes[e.target.selectedIndex]! });
        }}>
          {costumes.map((name) => <option key={name}>{name}</option>)}
        </select>
      </label>
      <label>Accesorio
        <select value={p.accessory} onChange={(e) => {
          setDemo(null);
          usePet.setState({ accessory: +e.target.value, costume: 'Sin disfraz' });
        }}>
          {rewards.map((r, i) => <option key={i} value={i} disabled={p.days < r.days}>
            {r.name}{p.days < r.days ? ' · ' + r.days + ' días' : ''}
          </option>)}
        </select>
      </label>
      <small>Los accesorios se llevan sin disfraz. Los días de uso se acumulan aunque no sean seguidos.</small>
    </>}
  </div>;
}

export function Companion() {
  const quiet = usePet((s) => s.quiet);
  const hydrated = useNotes((s) => s.hydrated);
  return !quiet && hydrated ? <Visits/> : null;
}

function Visits() {
  const now = useClock();
  const day = todayKey(now);
  const agenda = useAgenda();
  const page = agenda.pages.get(day);
  const items = dayItems(page?.activities, agenda.routines, day, page?.skipped);
  const done = items.filter((item) => item.state === 'done').length;
  const total = items.length;
  const previous = useRef({ day, done, total });
  const onShow = useCatShow((s) => s.playing);
  const blocked = useUi((s) => Boolean(s.dialog || s.drawerOpen || s.editor || s.query)) || onShow;
  const reduced = useReducedEffects();
  const [hidden, setHidden] = useState(document.hidden);
  const [visit, setVisit] = useState(0);
  const [party, setParty] = useState('');
  const [step, setStep] = useState(0);
  const outfit = useOutfit(now);
  const paused = blocked || hidden;
  useEffect(() => {
    const refresh = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, []);
  useEffect(() => {
    if (!hidden) usePet.getState().visit(day);
  }, [day, hidden]);
  useEffect(() => {
    const prev = previous.current;
    previous.current = { day, done, total };
    if (finished(prev, previous.current, usePet.getState().celebrated)) setParty(day);
    else if (done !== total || day !== party) setParty('');
  }, [day, done, total, party]);
  useEffect(() => {
    if (paused || !party) return;
    usePet.setState({ celebrated: party });
    const timer = setTimeout(() => setParty(''), 4400);
    return () => clearTimeout(timer);
  }, [paused, party]);
  const first = useRef(true);
  useEffect(() => {
    if (paused || party || reduced) return;
    let timer: number;
    let tick: number;
    const appear = () => {
      if (document.querySelector('[role="dialog"], input:focus, textarea:focus, [contenteditable="true"]:focus')) {
        timer = window.setTimeout(appear, 30000);
        return;
      }
      first.current = false;
      setVisit((v) => v + 1);
      setStep(1);
      tick = window.setInterval(() => setStep((s) => s + 1), 2100);
      timer = window.setTimeout(() => {
        clearInterval(tick);
        setStep(0);
        timer = window.setTimeout(appear, 150000 + Math.random() * 120000);
      }, 8200);
    };
    timer = window.setTimeout(appear, first.current ? 6500 : 150000);
    return () => { clearTimeout(timer); clearInterval(tick); setStep(0); };
  }, [paused, party, reduced]);
  if (paused || (!step && !party)) return null;
  const night = now.getHours() < 7 || now.getHours() >= 22;
  const mood = moodFor(now.getHours(), done, total);
  const sequence = night ? [outfit, 2, 0, 0] :
    [outfit, mood === 'Orgulloso' ? 5 : 1, done || mood === 'Juguetón' || visit % 2 ? 3 : 2, outfit];
  return <aside className={css.visit} data-party={party || undefined} data-left={visit % 2 === 0 || undefined}
    data-still={reduced || undefined}>
    <span role="status">{party ? '¡Todo hecho por hoy!' : mood}</span>
    <Cat pose={party ? 5 : sequence[step - 1] ?? outfit}/>
    {party && !reduced && <div className={css.stars} aria-hidden>✦ ✧ ✦</div>}
  </aside>;
}
