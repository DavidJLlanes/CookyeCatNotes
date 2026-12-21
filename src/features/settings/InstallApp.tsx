import { usePet } from '@/features/pet/petStore';
import { useId, useState, useSyncExternalStore } from 'react';
import { installState, requestInstall, subscribeInstall } from '@/app/installPrompt';
import { isIos, isStandalone } from '@/features/reminders/notifications';
import { feedback } from '@/features/sound/feedback';
import { Icon } from '@/ui/icons/Icon';
import cat from '@/ui/brand/art/logo-120.webp?no-inline';
import styles from './SettingsDialog.module.css';

export function InstallApp() {
  const quiet = usePet((s) => s.quiet);
  const state = useSyncExternalStore(subscribeInstall, installState);
  const [help, setHelp] = useState(false);
  const [busy, setBusy] = useState(false);
  const instructions = useId();
  const installed = state === 'installed' || isStandalone();

  const install = async () => {
    feedback('soft');
    if (installed || state !== 'ready') {
      setHelp(!help);
      return;
    }
    setBusy(true);
    const result = await requestInstall();
    setBusy(false);
    setHelp(result === 'manual');
  };

  return (
    <div className={styles.install}>
      <button type="button" className={styles.installButton} disabled={busy}
        aria-expanded={installed || state === 'manual' ? help : undefined}
        aria-controls={instructions} onClick={install}>
        <span className={styles.installMark} aria-hidden="true">
          {quiet ? <Icon name="note" size={26} /> : <img src={cat} width="42" height="42" alt="" />}
          <span><Icon name={installed ? 'check' : 'download'} size={15} strokeWidth={2.5} /></span>
        </span>
        <span className={styles.installTitle}>{installed ? 'Web app instalada' : 'Instalar CookyeCat Notes'}</span>
        <Icon name="arrowRight" size={18} />
      </button>
      <div id={instructions} hidden={!help} className={styles.installHelp}>
        {installed ? (
          <p>CookyeCat Notes ya está instalada. Puedes abrirla desde el icono de la aplicación en tu dispositivo.</p>
        ) : isIos() ? (
          <ol>
            <li>Abre esta página en Safari y toca <b>Compartir</b>. Si no aparece, toca primero los tres puntos.</li>
            <li>Elige <b>Añadir a pantalla de inicio</b>.</li>
            <li>Activa <b>Abrir como app web</b> si aparece y toca <b>Añadir</b>.</li>
          </ol>
        ) : /Android/i.test(navigator.userAgent) ? (
          <p>En Chrome, abre el menú de tres puntos y elige <b>Añadir a pantalla de inicio</b> o <b>Instalar aplicación</b>. Confirma la instalación.</p>
        ) : /Safari/i.test(navigator.userAgent) && !/Chrome|Chromium|Edg/i.test(navigator.userAgent) ? (
          <p>En Safari, abre <b>Archivo</b> y elige <b>Añadir al Dock</b> si está disponible.</p>
        ) : (
          <p>Busca el icono de instalación en la barra de direcciones o la opción <b>Instalar</b> en el menú del navegador. Si no aparece, comprueba si ya tienes la app instalada o abre esta página en Chrome o Edge.</p>
        )}
      </div>
    </div>
  );
}
