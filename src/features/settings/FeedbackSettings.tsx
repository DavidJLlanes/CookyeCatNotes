import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  lastTiltEventAt,
  requestTiltPermission,
  tiltPermission,
  tiltSupported,
} from '@/features/board/deviceTilt';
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

function Row({ icon, tone, label, children }: { icon: GlyphName; tone: IconTone; label: string; children: ReactNode }) {
  return (
    <div className={styles.row}>
      <Icon3D name={icon} tone={tone} size={34} />
      <span className={styles.label}>{label}</span>
      {children}
    </div>
  );
}

/** Sound, vibration and tilt switches plus a live diagnosis and test buttons. */
export function FeedbackSettings() {
  const s = useSettings();
  const [result, setResult] = useState<{ text: string; level: Level } | null>(null);
  const [probe, setProbe] = useState(false);
  const [, refresh] = useState(0);

  // Audio and sensor states change on their own (first tap, returning to the app).
  useEffect(() => {
    const id = window.setInterval(() => refresh((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const checks = diagnose(s.sounds, s.haptics, s.tilt, s.silentSounds);

  const testSound = (): void => {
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

  const testTilt = async (): Promise<void> => {
    if (!tiltSupported) return setResult({ level: 'bad', text: d.tiltUnsupported });
    const ok = await requestTiltPermission();
    if (!ok) return setResult({ level: 'bad', text: tiltPermission() === 'denied' ? d.tiltDenied : d.tiltAsk });
    setProbe(true);
    setResult({ level: 'ok', text: d.tiltProbe });
  };

  return (
    <div className={styles.wrap}>
      <Row icon="bell" tone="amber" label={t.settings.sounds}>
        <Switch label={t.settings.sounds} checked={s.sounds} onChange={(v) => s.set('sounds', v)} />
      </Row>
      {ios && audioSessionSupported && (
        <>
          <Row icon="bellPlus" tone="gold" label={d.silent}>
            <Switch label={d.silent} checked={s.silentSounds} onChange={(v) => s.set('silentSounds', v)} />
          </Row>
          <p className={styles.hint}>{d.silentHint}</p>
        </>
      )}
      <Row icon="sparkle" tone="violet" label={t.settings.haptics}>
        <Switch label={t.settings.haptics} checked={s.haptics} onChange={(v) => s.set('haptics', v)} />
      </Row>
      {haptics !== 'vibrate' && <p className={styles.hint}>{haptics === 'ios-tap' ? d.iosHapticsHint : d.vibrateNone}</p>}
      {tiltSupported && (
        <Row icon="sparkle" tone="teal" label={t.settings.tilt}>
          <Switch
            label={t.settings.tilt}
            checked={s.tilt}
            onChange={(v) => {
              if (!v) return s.set('tilt', false);
              void requestTiltPermission().then((ok) => {
                s.set('tilt', ok);
                if (!ok) setResult({ level: 'bad', text: tiltPermission() === 'denied' ? d.tiltDenied : d.tiltAsk });
              });
            }}
          />
        </Row>
      )}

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
        <Button icon="bell" onClick={testSound}>
          {d.testSound}
        </Button>
        <Button icon="sparkle" onClick={testVibration}>
          {d.testVibration}
        </Button>
        <Button icon="focus" onClick={() => void testTilt()}>
          {d.testTilt}
        </Button>
      </div>
      {probe && <TiltLevel />}
      {result && (
        <p className={styles.result} data-level={result.level} role="status">
          {result.text}
        </p>
      )}
    </div>
  );
}

/** A little bubble level that follows the phone, to see the sensor is alive. */
function TiltLevel() {
  const dot = useRef<HTMLSpanElement>(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    let raf = 0;
    let x = 0;
    let y = 0;
    const onOrient = (e: DeviceOrientationEvent): void => {
      if (e.beta === null || e.gamma === null) return;
      setLive(true);
      x = Math.max(-1, Math.min(1, e.gamma / 30));
      y = Math.max(-1, Math.min(1, (e.beta - 45) / 30));
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (dot.current) dot.current.style.transform = `translate(${(x * 22).toFixed(1)}px, ${(y * 22).toFixed(1)}px)`;
        });
    };
    window.addEventListener('deviceorientation', onOrient);
    return () => {
      window.removeEventListener('deviceorientation', onOrient);
      cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <div className={styles.level} data-live={live || undefined}>
      <span className={styles.levelRing}>
        <span ref={dot} className={styles.levelDot} />
      </span>
      <span>{live ? d.tiltLive : d.tiltWaiting}</span>
    </div>
  );
}

function diagnose(sounds: boolean, hapticsOn: boolean, tilt: boolean, silent: boolean): Check[] {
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
  if (tiltSupported) {
    const perm = tiltPermission();
    const recent = lastTiltEventAt() > 0 && performance.now() - lastTiltEventAt() < 3000;
    list.push({
      label: d.tilt,
      ...(!tilt
        ? { value: d.off, level: 'warn' as const }
        : perm === 'denied'
          ? { value: d.permDenied, level: 'bad' as const }
          : perm !== 'granted'
            ? { value: d.permPending, level: 'warn' as const }
            : recent
              ? { value: d.sensorLive, level: 'ok' as const }
              : { value: d.sensorQuiet, level: 'warn' as const }),
    });
  } else {
    list.push({ label: d.tilt, value: d.tiltNoSensor, level: 'warn' });
  }
  return list;
}

const d = {
  title: 'Estado de sonido, vibración e inclinación',
  silent: 'Sonar con el iPhone en silencio',
  silentHint:
    'Con el interruptor de silencio del iPhone puesto, Safari calla los sonidos de las webs. Actívalo para oírlos igualmente (la música de otras apps se pausa mientras suenan).',
  iosHapticsHint:
    'Safari en iPhone no permite vibrar a las webs. Lo más parecido: un toque háptico suave al pulsar botones e interruptores (iOS 18 o posterior, con «Vibración del sistema» activa en Ajustes del iPhone › Sonidos y vibraciones).',
  sound: 'Sonido',
  vibration: 'Vibración',
  tilt: 'Inclinación',
  off: 'Desactivado',
  ready: 'Listo',
  readyRinger: 'Listo · se oye solo sin modo silencio',
  readySilent: 'Listo · suena también en silencio',
  waitingTap: 'Se activa al tocar la pantalla',
  soundUnsupportedShort: 'Este navegador no reproduce audio',
  vibrateApi: 'Vibración del sistema',
  iosTapShort: 'Toque háptico al pulsar (iPhone)',
  noVibration: 'No disponible aquí',
  permDenied: 'Permiso de movimiento denegado',
  permPending: 'Falta el permiso: toca la pantalla',
  sensorLive: 'Recibiendo movimiento',
  sensorQuiet: 'Permiso dado · mueve el móvil',
  tiltNoSensor: 'Solo en móvil o tablet',
  testSound: 'Probar sonido',
  testVibration: 'Probar vibración',
  testTilt: 'Probar inclinación',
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
  tiltUnsupported: 'Este dispositivo no tiene giroscopio accesible desde el navegador.',
  tiltDenied:
    'El permiso de movimiento está denegado. Cierra la pestaña (o la app) y vuelve a abrirla para que el iPhone lo pregunte otra vez.',
  tiltAsk: 'Hace falta un toque para pedir el permiso: vuelve a pulsar.',
  tiltProbe: 'Inclina el móvil: la bolita debe moverse.',
  tiltLive: 'El giroscopio funciona',
  tiltWaiting: 'Esperando datos del sensor…',
};
