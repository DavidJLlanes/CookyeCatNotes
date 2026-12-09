import { animate, motion, useMotionValue, useTransform } from 'motion/react';
import { useRef } from 'react';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { spring } from '@/ui/motion';
import iconStyles from '@/ui/IconButton.module.css';
import { MenuGlyph } from './MenuGlyph';
import { drawerProgress } from './Sidebar';
import { useUi } from './uiStore';

/**
 * Mobile hamburger. Opens on touch-down, not on click: iOS swallows the click
 * of a tap that lands while the page is still coasting from a scroll, which
 * made the menu "sometimes not open". The bars start twisting towards ✕ the
 * instant the finger lands, then follow the drawer.
 */
export function MenuButton() {
  const nudge = useMotionValue(0);
  const progress = useTransform(() => Math.max(drawerProgress.get(), nudge.get()));
  const touched = useRef(false);

  const open = (el: HTMLElement): void => {
    if (useUi.getState().drawerOpen) return;
    feedback('tap', el);
    void animate(nudge, [0, 0.35, 0], { duration: 0.45, ease: [0.32, 0.72, 0, 1] });
    useUi.getState().setDrawer(true);
  };

  return (
    <motion.button
      type="button"
      className={iconStyles.button}
      data-size="md"
      data-variant="ghost"
      aria-label={t.nav.menu}
      title={t.nav.menu}
      whileTap={{ scale: 0.88 }}
      transition={spring.snappy}
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse') return;
        touched.current = true;
        open(e.currentTarget);
      }}
      onClick={(e) => {
        // Keyboard / mouse. A touch already opened it on pointer-down.
        if (touched.current) {
          touched.current = false;
          return;
        }
        open(e.currentTarget);
      }}
    >
      <MenuGlyph progress={progress} />
    </motion.button>
  );
}
