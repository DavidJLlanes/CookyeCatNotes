import { AnimatePresence, motion } from 'motion/react';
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

function NavItem({ section, label, collapsed }: { section: Section; label?: string; collapsed: boolean }) {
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

function NavList({ collapsed }: { collapsed: boolean }) {
  const labels = useNotes((s) => s.labels);
  return (
    <nav className={styles.nav} aria-label={t.nav.menu}>
      <NavItem section={{ kind: 'notes' }} collapsed={collapsed} />
      <NavItem section={{ kind: 'reminders' }} collapsed={collapsed} />
      {labels.map((l) => (
        <NavItem key={l.id} section={{ kind: 'label', labelId: l.id }} label={l.name} collapsed={collapsed} />
      ))}
      <motion.button
        type="button"
        className={styles.item}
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
      <NavItem section={{ kind: 'archive' }} collapsed={collapsed} />
      <NavItem section={{ kind: 'trash' }} collapsed={collapsed} />
    </nav>
  );
}

export function Sidebar() {
  const mobile = useIsMobile();
  const collapsed = useSettings((s) => s.sidebarCollapsed);
  const drawerOpen = useUi((s) => s.drawerOpen);
  const setDrawer = useUi((s) => s.setDrawer);

  if (!mobile) {
    return (
      // Width snaps (no per-frame reflow); the cards then glide to their new slots on springs.
      <aside className={styles.rail} style={{ width: collapsed ? 84 : 264 }}>
        <NavList collapsed={collapsed} />
      </aside>
    );
  }

  return (
    <AnimatePresence>
      {drawerOpen && (
        <div className={styles.drawerRoot}>
          <motion.div
            className={styles.scrim}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setDrawer(false)}
          />
          <motion.aside
            className={styles.drawer}
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={spring.smooth}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={{ left: 0.8, right: 0.05 }}
            onDragEnd={(_, info) => {
              if (info.offset.x < -80 || info.velocity.x < -500) {
                feedback('soft');
                setDrawer(false);
              }
            }}
          >
            <div className={styles.drawerHeader}>
              <Logo size={40} />
              <span className={styles.brand}>{t.app.name}</span>
            </div>
            <NavList collapsed={false} />
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
