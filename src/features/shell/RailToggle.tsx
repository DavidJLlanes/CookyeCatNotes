import { animate, motion, useMotionValue } from 'motion/react';
import { useEffect } from 'react';
import { useSettings } from '@/features/settings/settingsStore';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { spring } from '@/ui/motion';
import iconStyles from '@/ui/IconButton.module.css';
import { MenuGlyph } from './MenuGlyph';

/** Desktop: ☰ while the sidebar is collapsed, ← (collapse) while it is open; springs between them. */
export function RailToggle() {
  const collapsed = useSettings((s) => s.sidebarCollapsed);
  const progress = useMotionValue(collapsed ? 0 : 1);
  useEffect(() => {
    const a = animate(progress, collapsed ? 0 : 1, { type: 'spring', stiffness: 420, damping: 22 });
    return () => a.stop();
  }, [collapsed, progress]);
  return (
    <motion.button
      type="button"
      className={iconStyles.button}
      data-size="md"
      data-variant="ghost"
      aria-label={t.nav.menu}
      aria-expanded={!collapsed}
      title={t.nav.menu}
      whileTap={{ scale: 0.88 }}
      transition={spring.snappy}
      onClick={(e) => {
        feedback('tap', e.currentTarget);
        const s = useSettings.getState();
        s.set('sidebarCollapsed', !s.sidebarCollapsed);
      }}
    >
      <MenuGlyph progress={progress} variant="arrow" />
    </motion.button>
  );
}
