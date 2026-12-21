import { useEffect, useState, type ReactNode } from 'react';
import { isIos } from '@/features/reminders/notifications';
import { hapticSupport, vibrate } from '@/features/sound/haptics';
import { audioSessionSupported, audioState, playSound, unlockAudio } from '@/features/sound/soundEngine';
import { t } from '@/i18n';
import { Button, Switch } from '@/ui/Controls';
import { Icon3D, type IconTone } from '@/ui/icons/Icon3D';
import type { GlyphName } from '@/ui/icons/glyphs';
import { useSettings } from './settingsStore';
import styles from './FeedbackSettings.module.css';

type Level = 'ok' | 'warn' | 'bad';
interface Check {
  label: string;
  value: string;
  level: Level;
}

const ios = typeof navigator !== 'undefined' && isIos();
const haptics = hapticSupport();
const canVibrate = haptics !== 'none';

function Row({ icon, tone, label, children }: { icon: GlyphName; tone: IconTone; label: string; children: ReactNode }) {
  return (
    <div className={styles.row}>
      <Icon3D name={icon} tone={tone} size={34} />
      <span className={styles.label}>{label}</span>
      {children}
    </div>
  );
}

/** Sound and vibration switches plus a live diagnosis and test buttons. */
export function FeedbackSettings() {
  const s = useSettings();
  const [result, setResult] = useState<{ text: string; level: Level } | null>(null);
  const [, refresh] = useState(0);

  // Audio and sensor states change on their own (first tap, returning to the app).
  useEffect(() => {
    const id = window.setInterval(() => refresh((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const checks = diagnose(s.sounds && s.soundVolume > 0, s.haptics, s.silentSounds);

  const testSound = (): void => {
    if (!s.soundVolume) return setResult({ level: 'warn', text: 'Sube el volumen de efectos para escuchar la prueba.' });
    unlockAudio();
    playSound('chime');
    window.setTimeout(() => {
      const state = audioState();
      if (state === 'unsupported') return setResult({ level: 'bad', text: d.soundUnsupported });
      if (state !== 'running') return setResult({ level: 'warn', text: d.soundLocked });
      const tip = ios && !s.silentSounds ? d.soundIosTip : d.soundTip;
      setResult({ level: 'ok', text: (s.sounds ? '' : d.soundOffNote) + tip });
    }, 250);
  };

  const testVibration = (): void => {
    if (haptics === 'vibrate') {
      const ok = vibrate([40, 70, 40]);
      setResult(ok ? { level: 'ok', text: d.vibrateOk } : { level: 'warn', text: d.vibrateRefused });
    } else if (haptics === 'ios-tap') {
      setResult({ level: s.haptics ? 'ok' : 'warn', text: s.haptics ? d.iosTapOk : d.iosTapOff });
    } else {
      setResult({ level: 'bad', text: d.vibrateNone });
    }
  };

  return (
    <div className={styles.wrap}>
      <Row icon="sound" tone="amber" label={t.settings.sounds}>
        <Switch label={t.settings.sounds} checked={s.sounds} onChange={(v) => s.set('sounds', v)} />
      </Row>
      {s.sounds && (
        <label className={styles.volume}>
          <span>Volumen de efectos</span>
          <strong>{s.soundVolume} %</strong>
          <input type="range" min={0} max={100} step={5} value={s.soundVolume}
            aria-label="Volumen de efectos" aria-valuetext={s.soundVolume + ' %'}
            onChange={(e) => s.set('soundVolume', e.currentTarget.valueAsNumber)}
            onPointerUp={() => playSound('page')}
            onKeyUp={(e) => { if (e.key.startsWith('Arrow')) playSound('page'); }} />
        </label>
      )}
      {ios && audioSessionSupported && (
        <>
          <Row icon="soundOn" tone="gold" label={d.silent}>
            <Switch label={d.silent} checked={s.silentSounds} onChange={(v) => s.set('silentSounds', v)} />
          </Row>
          <p className={styles.hint}>{d.silentHint}</p>
        </>
      )}
      {/* No motor here (a computer): nothing about vibration to switch or test. */}
      {canVibrate && (
        <Row icon="vibration" tone="violet" label={t.settings.haptics}>
          <Switch label={t.settings.haptics} checked={s.haptics} onChange={(v) => s.set('haptics', v)} />
        </Row>
      )}
      {haptics === 'ios-tap' && <p className={styles.hint}>{d.iosHapticsHint}</p>}

      <ul className={styles.checks} aria-label={d.title}>
        {checks.map((c) => (
          <li key={c.label} data-level={c.level}>
            <span className={styles.dot} aria-hidden />
            <span className={styles.checkLabel}>{c.label}</span>
            <span className={styles.checkValue}>{c.value}</span>
          </li>
        ))}
      </ul>

      <div className={styles.actions}>
        <Button icon="sound" onClick={testSound}>
          {d.testSound}
        </Button>
        {canVibrate && (
          <Button icon="vibration" onClick={testVibration}>
            {d.testVibration}
          </Button>
        )}
      </div>
      {result && (
        <p className={styles.result} data-level={result.level} role="status">
          {result.text}
        </p>
      )}
    </div>
  );
}

function diagnose(sounds: boolean, hapticsOn: boolean, silent: boolean): Check[] {
  const audio = audioState();
  const list: Check[] = [
    {
      label: d.sound,
      ...(!sounds
        ? { value: d.off, level: 'warn' as const }
        : audio === 'unsupported'
          ? { value: d.soundUnsupportedShort, level: 'bad' as const }
          : audio === 'running'
            ? { value: ios ? (silent ? d.readySilent : d.readyRinger) : d.ready, level: 'ok' as const }
            : { value: d.waitingTap, level: 'warn' as const }),
    },
    {
      label: d.vibration,
      ...(!hapticsOn
        ? { value: d.off, level: 'warn' as const }
        : haptics === 'vibrate'
          ? { value: d.vibrateApi, level: 'ok' as const }
          : haptics === 'ios-tap'
            ? { value: d.iosTapShort, level: 'warn' as const }
            : { value: d.noVibration, level: 'bad' as const }),
    },
  ];
  return canVibrate ? list : list.slice(0, 1);
}

const d = {
  title: 'Estado de sonido y vibración',
  silent: 'Sonar con el iPhone en silencio',
  silentHint:
    'Con el interruptor de silencio del iPhone puesto, Safari calla los sonidos de las webs. Actívalo para oírlos igualmente (la música de otras apps se pausa mientras suenan).',
  iosHapticsHint:
    'Safari en iPhone no permite vibrar a las webs. Lo más parecido: un toque háptico suave al pulsar botones e interruptores (iOS 18 o posterior, con «Vibración del sistema» activa en Ajustes del iPhone › Sonidos y vibraciones).',
  sound: 'Sonido',
  vibration: 'Vibración',
  off: 'Desactivado',
  ready: 'Listo',
  readyRinger: 'Listo · se oye solo sin modo silencio',
  readySilent: 'Listo · suena también en silencio',
  waitingTap: 'Se activa al tocar la pantalla',
  soundUnsupportedShort: 'Este navegador no reproduce audio',
  vibrateApi: 'Vibración del sistema',
  iosTapShort: 'Toque háptico al pulsar (iPhone)',
  noVibration: 'No disponible aquí',
  testSound: 'Probar sonido',
  testVibration: 'Probar vibración',
  soundTip: '¿Ha sonado una campanita? Si no, sube el volumen del dispositivo.',
  soundIosTip:
    '¿Ha sonado una campanita? Si no, mira el interruptor de silencio del iPhone (o el modo Concentración) o activa «Sonar con el iPhone en silencio», y sube el volumen.',
  soundOffNote: 'Ojo: los sonidos de toque están desactivados; esto era solo la prueba. ',
  soundLocked: 'El navegador aún no deja sonar. Vuelve a tocar «Probar sonido».',
  soundUnsupported: 'Este navegador no puede reproducir sonidos.',
  vibrateOk: 'Vibrando. Si no lo notas, revisa que el móvil no tenga la vibración desactivada o el ahorro de batería.',
  vibrateRefused: 'El navegador ha rechazado la vibración (vibración del sistema apagada o ahorro de batería).',
  vibrateNone: 'Este navegador o dispositivo no puede vibrar.',
  iosTapOk:
    '¿Has notado un toque suave al pulsar? Es la única vibración que Safari permite en iPhone. Si no, activa «Vibración del sistema» en Ajustes del iPhone › Sonidos y vibraciones (requiere iOS 18 o posterior).',
  iosTapOff: 'La vibración está desactivada en la app: actívala arriba y vuelve a probar.',
};
