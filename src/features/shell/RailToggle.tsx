import { animate, motion, useAnimationControls, useMotionValue } from 'motion/react';
import { useEffect, useRef } from 'react';
import { useSettings } from '@/features/settings/settingsStore';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { spring } from '@/ui/motion';
import { useReducedEffects } from '@/ui/useReducedEffects';
import iconStyles from '@/ui/IconButton.module.css';
import { MenuGlyph } from './MenuGlyph';
import styles from './MenuGlyph.module.css';

/** The morph's spring: a confident start and one soft settle, never a wobble. */
export const MORPH_SPRING = { type: 'spring', stiffness: 210, damping: 24, mass: 0.9 } as const;

/** Desktop: ☰ while the sidebar is collapsed, ← (collapse) while it is open. */
export function RailToggle() {
  const collapsed = useSettings((s) => s.sidebarCollapsed);
  const reduced = useReducedEffects();
  const progress = useMotionValue(collapsed ? 0 : 1);
  const halo = useAnimationControls();
  const first = useRef(true);

  useEffect(() => {
    const target = collapsed ? 0 : 1;
    if (first.current || reduced) {
      first.current = false;
      progress.set(target);
      return;
    }
    const a = animate(progress, target, MORPH_SPRING);
    void halo.start({
      scale: [0.55, 1.18],
      opacity: [0.55, 0],
      transition: {
        scale: { duration: 0.7, ease: [0.22, 1, 0.36, 1] },
        opacity: { duration: 0.7, ease: 'easeOut' },
      },
    });
    return () => a.stop();
  }, [collapsed, progress, reduced, halo]);

  return (
    <motion.button
      type="button"
      className={iconStyles.button}
      data-size="md"
      data-variant="ghost"
      aria-label={t.nav.menu}
      aria-expanded={!collapsed}
      title={collapsed ? t.nav.unfoldMenu : t.nav.foldMenu}
      whileTap={{ scale: 0.9 }}
      transition={spring.snappy}
      onClick={(e) => {
        feedback('tap', e.currentTarget);
        const s = useSettings.getState();
        s.set('sidebarCollapsed', !s.sidebarCollapsed);
      }}
    >
      <motion.span className={styles.halo} initial={{ opacity: 0 }} animate={halo} aria-hidden="true" />
      <MenuGlyph progress={progress} variant="arrow" />
    </motion.button>
  );
}
