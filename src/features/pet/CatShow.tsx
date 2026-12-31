import { motion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { useSettings } from '@/features/settings/settingsStore';
import { feedback } from '@/features/sound/feedback';
import { HapticLayer } from '@/features/sound/haptics';
import { t } from '@/i18n';
import { pressScale, spring } from '@/ui/motion';
import { catPainter } from './catCanvas';
import { loadClip, readyClip, useCatShow } from './catShowStore';
import { usePet } from './petStore';
import head from './cat-head.webp?no-inline';
import css from './CatShow.module.css';

/** The cat's head in the top bar: tap it and the cat strolls in and meows. Hidden with the pet. */
export function CatButton() {
  const quiet = usePet((s) => s.quiet);
  const playing = useCatShow((s) => s.playing);
  useEffect(() => {
    if (quiet) return;
    // Ready before the first tap, without competing with the app's start.
    const timer = window.setTimeout(() => void loadClip().catch(() => undefined), 2500);
    return () => clearTimeout(timer);
  }, [quiet]);
  if (quiet) return null;
  return (
    <motion.button
      type="button"
      className={css.button}
      aria-label={t.pet.meow}
      aria-pressed={playing}
      title={t.pet.meow}
      whileTap={{ scale: pressScale }}
      whileHover={{ scale: 1.06 }}
      transition={spring.snappy}
      onClick={(e) => {
        // Only the meow is heard: no tap sound when the cat comes in.
        if (playing) feedback('soft', e.currentTarget);
        useCatShow.getState().toggle();
      }}
    >
      <img src={head} width={34} height={34} alt="" draggable={false} decoding="async" />
      <HapticLayer />
    </motion.button>
  );
}

/** The cat over the app, without background. Touches go through it, so the app stays usable. */
export function CatShow() {
  const quiet = usePet((s) => s.quiet);
  const playing = useCatShow((s) => s.playing);
  useEffect(() => {
    if (quiet) useCatShow.getState().stop();
  }, [quiet]);
  // Locking the app unmounts this: the cat must not reappear on unlocking.
  useEffect(() => () => useCatShow.getState().stop(), []);
  return playing && !quiet ? <Clip /> : null;
}

function Clip() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const sounds = useSettings((s) => s.sounds);
  const volume = useSettings((s) => s.soundVolume);

  useEffect(() => {
    if (!video.current) return;
    video.current.muted = !sounds;
    video.current.volume = volume / 100;
  }, [sounds, volume]);

  useEffect(() => {
    const v = video.current!;
    const { stop } = useCatShow.getState();
    const paint = catPainter(canvas.current!);
    if (!paint) return stop();
    let live = true;
    let frame = 0;
    let last = -1;
    const draw = () => {
      if (v.readyState >= 2 && v.currentTime !== last) {
        last = v.currentTime;
        paint(v);
      }
      frame = requestAnimationFrame(draw);
    };
    const play = async (url: string) => {
      v.src = url;
      try {
        await v.play();
      } catch {
        if (!live) return;
        // Sound refused (the clip arrived long after the tap): the cat still comes.
        v.muted = true;
        await v.play().catch(stop);
      }
    };
    const away = () => {
      if (document.hidden) stop();
    };
    if (readyClip()) void play(readyClip());
    else loadClip().then((url) => { if (live) void play(url); }, stop);
    frame = requestAnimationFrame(draw);
    document.addEventListener('visibilitychange', away);
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', away);
      v.pause();
      v.removeAttribute('src');
      v.load();
    };
  }, []);

  const { stop } = useCatShow.getState();
  return (
    <div className={css.show} aria-hidden="true" data-cat-show>
      <canvas ref={canvas} width={1080} height={352} className={css.canvas} />
      <video ref={video} className={css.video} playsInline preload="auto" disableRemotePlayback tabIndex={-1}
        onEnded={stop} onError={(e) => { if (e.currentTarget.hasAttribute('src')) stop(); }} />
    </div>
  );
}
