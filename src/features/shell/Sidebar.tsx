import { animate, motion, motionValue, useMotionValue, useTransform } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNotes } from '@/features/notes/notesStore';
import { sectionKey, type Section } from '@/features/notes/selectors';
import { useSettings } from '@/features/settings/settingsStore';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { Icon3D } from '@/ui/icons/Icon3D';
import { spring } from '@/ui/motion';
import { useIsMobile } from '@/ui/useMediaQuery';
import { Logo } from './Logo';
import { sectionMeta } from './navigation';
import { useUi } from './uiStore';
import styles from './Sidebar.module.css';

/**
 * Drawer openness, 0 (closed) → 1 (open), shared with the app stage so the
 * page recedes in depth exactly in step with the drawer and the finger.
 */
export const drawerProgress = motionValue(0);

/** Physically damped: settles in ~350 ms without wobble, 60 fps on transforms only. */
const DRAWER_SPRING = { type: 'spring', stiffness: 380, damping: 38, mass: 0.9 } as const;

/** In the drawer, items cascade in from the left. */
const cascade = {
  hidden: { opacity: 0, x: -28, scale: 0.96 },
  shown: (i: number) => ({ opacity: 1, x: 0, scale: 1, transition: { ...spring.bouncy, delay: 0.06 + i * 0.035 } }),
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
        feedback(active ? 'soft' : 'pick');
        useUi.getState().setSection(section);
        window.scrollTo({ top: 0, behavior: 'smooth' });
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
      {labels.map((l, i) => (
        <NavItem key={l.id} section={{ kind: 'label', labelId: l.id }} label={l.name} collapsed={collapsed} index={2 + i} />
      ))}
      <motion.button
        type="button"
        className={styles.item}
        variants={cascade}
        custom={2 + n}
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
  const mobile = useIsMobile();
  const collapsed = useSettings((s) => s.sidebarCollapsed);
  if (!mobile) {
    return (
      // Width snaps (no per-frame reflow); the cards then glide to their new slots on springs.
      <aside className={styles.rail} style={{ width: collapsed ? 84 : 264 }}>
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
  const open = useUi((s) => s.drawerOpen);
  const setDrawer = useUi((s) => s.setDrawer);
  const [mounted, setMounted] = useState(open);
  const panelRef = useRef<HTMLElement>(null);
  const width = useRef(340);
  const x = useMotionValue(-400);
  const scrimOpacity = useTransform(drawerProgress, [0, 1], [0, 1]);
  const sheen = useTransform(drawerProgress, [0, 1], [0.6, 1]);

  // x → shared progress
  useEffect(() => x.on('change', (v) => drawerProgress.set(Math.max(0, Math.min(1, 1 + v / width.current)))), [x]);

  useEffect(() => {
    if (open) setMounted(true);
    else if (mounted) {
      void animate(x, -width.current, { ...DRAWER_SPRING, stiffness: 460 }).then(() => {
        if (!useUi.getState().drawerOpen) setMounted(false);
      });
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    if (!mounted || !open) return;
    width.current = (panelRef.current?.offsetWidth ?? 320) + 24;
    x.jump(-width.current);
    void animate(x, 0, DRAWER_SPRING);
  }, [mounted]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!mounted) return null;
  // Portalled out of the page so the page can recede in depth behind it.
  return createPortal(
    <div className={styles.drawerRoot} data-open={open || undefined}>
      <motion.div className={styles.scrim} style={{ opacity: scrimOpacity }} onClick={() => setDrawer(false)} />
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
          <Logo size={40} />
          <span className={styles.brand}>{t.app.name}</span>
        </motion.div>
        <NavList collapsed={false} animated />
      </motion.aside>
    </div>,
    document.body,
  );
}
