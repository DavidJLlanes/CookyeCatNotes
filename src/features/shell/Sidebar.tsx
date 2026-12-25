import { animate, motion, motionValue, useMotionValue, useTransform } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNotes } from '@/features/notes/notesStore';
import { sectionKey, type Section } from '@/features/notes/selectors';
import { useSettings } from '@/features/settings/settingsStore';
import { feedback } from '@/features/sound/feedback';
import { useFont } from '@/features/theme/fonts';
import { t } from '@/i18n';
import { Icon3D } from '@/ui/icons/Icon3D';
import { spring } from '@/ui/motion';
import { useIsMobile } from '@/ui/useMediaQuery';
import { Logo } from './Logo';
import { MenuGlyph } from './MenuGlyph';
import { sectionMeta } from './navigation';
import { inNotebook, useUi } from './uiStore';
import styles from './Sidebar.module.css';

/**
 * Drawer openness, 0 (closed) → 1 (open), shared with the app stage so the
 * page recedes in depth exactly in step with the drawer and the finger.
 */
export const drawerProgress = motionValue(0);

/** Physically damped: settles in ~350 ms without wobble, 60 fps on transforms only. */
const DRAWER_SPRING = { type: 'spring', stiffness: 420, damping: 40, mass: 0.9, restDelta: 0.5, restSpeed: 20 } as const;

/** In the drawer, items cascade in from the left. */
const cascade = {
  // Translate + opacity only: no re-raster of the 3D icons on any frame.
  hidden: { opacity: 0, x: -24 },
  shown: (i: number) => ({ opacity: 1, x: 0, transition: { ...spring.smooth, delay: 0.05 + i * 0.03 } }),
};

function NavItem({ section, label, collapsed, index = 0 }: { section: Section; label?: string; collapsed: boolean; index?: number }) {
  const current = useUi((s) => s.section);
  const active = sectionKey(current) === sectionKey(section);
  const meta = sectionMeta(section, label);
  return (
    <motion.button
      type="button"
      className={styles.item}
      data-active={active || undefined}
      aria-current={active ? 'page' : undefined}
      title={collapsed ? meta.title : undefined}
      variants={cascade}
      custom={index}
      whileTap={{ scale: 0.96 }}
      transition={spring.snappy}
      onClick={() => {
        if (active || (!inNotebook(current.kind) && !inNotebook(section.kind))) feedback(active ? 'soft' : 'pick');
        useUi.getState().setSection(section);
        // A new section starts at the top at once: scrolling smoothly while it fades in made it slide up.
        window.scrollTo(active ? { top: 0, behavior: 'smooth' } : { top: 0 });
      }}
    >
      {active && <motion.span layoutId="nav-active" className={styles.activeBg} transition={spring.bouncy} />}
      <Icon3D name={meta.icon} tone={meta.tone} size={34} active={active} />
      {!collapsed && <span className={styles.itemLabel}>{meta.title}</span>}
    </motion.button>
  );
}

function NavList({ collapsed, animated = false }: { collapsed: boolean; animated?: boolean }) {
  const labels = useNotes((s) => s.labels);
  const n = labels.length;
  return (
    <motion.nav className={styles.nav} aria-label={t.nav.menu} initial={animated ? 'hidden' : false} animate="shown">
      <NavItem section={{ kind: 'notes' }} collapsed={collapsed} index={0} />
      <NavItem section={{ kind: 'reminders' }} collapsed={collapsed} index={1} />
      <NavItem section={{ kind: 'agenda' }} collapsed={collapsed} index={2} />
      <NavItem section={{ kind: 'shopping' }} collapsed={collapsed} index={3} />
      {labels.map((l, i) => (
        <NavItem key={l.id} section={{ kind: 'label', labelId: l.id }} label={l.name} collapsed={collapsed} index={4 + i} />
      ))}
      <motion.button
        type="button"
        className={styles.item}
        variants={cascade}
        custom={4 + n}
        whileTap={{ scale: 0.96 }}
        title={collapsed ? t.nav.editLabels : undefined}
        onClick={() => {
          feedback('tap');
          useUi.getState().openDialog('labels');
        }}
      >
        <Icon3D name="edit" tone="slate" size={34} />
        {!collapsed && <span className={styles.itemLabel}>{t.nav.editLabels}</span>}
      </motion.button>
      <NavItem section={{ kind: 'archive' }} collapsed={collapsed} index={3 + n} />
      <NavItem section={{ kind: 'trash' }} collapsed={collapsed} index={4 + n} />
    </motion.nav>
  );
}

export function Sidebar() {
  const font = useFont('menu');
  const mobile = useIsMobile();
  const collapsed = useSettings((s) => s.sidebarCollapsed);
  if (!mobile) {
    return (
      // Width snaps (no per-frame reflow); the cards then glide to their new slots on springs.
      <aside className={styles.rail} data-font={font} data-collapsed={collapsed || undefined} style={{ width: collapsed ? 84 : 264 }}>
        <NavList collapsed={collapsed} />
      </aside>
    );
  }
  return <Drawer />;
}

/**
 * Mobile drawer: a floating glass panel. One motion value (x) drives
 * everything (panel, scrim, the page's depth), so opening, closing and
 * dragging with the finger are the same continuous, interruptible motion.
 */
function Drawer() {
  const font = useFont('menu');
  const open = useUi((s) => s.drawerOpen);
  const setDrawer = useUi((s) => s.setDrawer);
  const [mounted, setMounted] = useState(open);
  const panelRef = useRef<HTMLElement>(null);
  const width = useRef(340);
  const x = useMotionValue(-400);
  const scrimOpacity = useTransform(drawerProgress, [0, 1], [0, 1]);
  const sheen = useTransform(drawerProgress, [0, 1], [0.6, 1]);
  // ☰ → ✕ as the panel lands.
  const closeMorph = useTransform(drawerProgress, [0.35, 1], [0, 1]);

  // x → shared progress
  useEffect(() => x.on('change', (v) => drawerProgress.set(Math.max(0, Math.min(1, 1 + v / width.current)))), [x]);

  // Mount as soon as it should open; the layout effect below then drives it.
  if (open && !mounted) setMounted(true);

  // The menu opens on touch-down, so the same finger's lift lands on the
  // scrim: that click must not close it again.
  const openedAt = useRef(0);
  useEffect(() => {
    if (open) openedAt.current = performance.now();
  }, [open]);
  const closeFromScrim = (): void => {
    if (performance.now() - openedAt.current < 500) return;
    setDrawer(false);
  };

  // One controller for both directions. Any tap mid-animation simply
  // retargets the same spring from where it is, so the menu always answers
  // the first tap (no waiting for a previous close to finish).
  useLayoutEffect(() => {
    if (!mounted) return;
    if (open) {
      width.current = (panelRef.current?.offsetWidth ?? 320) + 24;
      if (drawerProgress.get() === 0) x.jump(-width.current);
      const a = animate(x, 0, DRAWER_SPRING);
      return () => a.stop();
    }
    const a = animate(x, -width.current, { ...DRAWER_SPRING, stiffness: 520, damping: 44 });
    void a.then(() => {
      if (useUi.getState().drawerOpen) return;
      x.jump(-width.current); // exact rest: progress 0, page layer released
      drawerProgress.set(0);
      setMounted(false);
    });
    return () => a.stop();
  }, [open, mounted]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!mounted) return null;
  // Portalled out of the page so the page can recede in depth behind it.
  return createPortal(
    <div className={styles.drawerRoot} data-font={font} data-open={open || undefined}>
      <motion.div className={styles.scrim} style={{ opacity: scrimOpacity }} onClick={closeFromScrim} />
      <motion.aside
        ref={panelRef}
        className={styles.drawer}
        style={{ x }}
        drag="x"
        dragConstraints={{ left: -9999, right: 0 }}
        dragElastic={{ left: 0, right: 0.08 }}
        dragMomentum={false}
        onDragEnd={(_, info) => {
          const shouldClose = x.get() < -width.current * 0.35 || info.velocity.x < -450;
          if (shouldClose) {
            feedback('soft');
            setDrawer(false);
          } else void animate(x, 0, { ...DRAWER_SPRING, velocity: info.velocity.x });
        }}
      >
        <motion.span className={styles.sheen} style={{ opacity: sheen }} aria-hidden="true" />
        <motion.div
          className={styles.drawerHeader}
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...spring.bouncy, delay: 0.04 }}
        >
          <Logo size={36} />
          <span className={styles.brand}>{t.app.name}</span>
          <motion.button
            type="button"
            className={styles.close}
            aria-label={t.common.close}
            onClick={() => {
              feedback('soft');
              setDrawer(false);
            }}
            whileTap={{ scale: 0.86 }}
            transition={spring.snappy}
          >
            <MenuGlyph progress={closeMorph} />
          </motion.button>
        </motion.div>
        <NavList collapsed={false} animated />
        <motion.div
          className={styles.drawerFooter}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...spring.smooth, delay: 0.18 }}
        >
          <motion.button
            type="button"
            className={styles.item}
            whileTap={{ scale: 0.96 }}
            transition={spring.snappy}
            onClick={() => {
              feedback('tap');
              useUi.getState().openDialog('settings');
            }}
          >
            <Icon3D name="settings" tone="slate" size={34} />
            <span className={styles.itemLabel}>{t.nav.settings}</span>
          </motion.button>
        </motion.div>
      </motion.aside>
    </div>,
    document.body,
  );
}
