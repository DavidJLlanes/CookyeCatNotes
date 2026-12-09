import { motion, useTransform } from 'motion/react';
import { useRef } from 'react';
import { createAndOpen } from '@/features/notes/Composer';
import { sectionKey, type Section } from '@/features/notes/selectors';
import { feedback } from '@/features/sound/feedback';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import type { GlyphName } from '@/ui/icons/glyphs';
import { spring } from '@/ui/motion';
import { useIsMobile } from '@/ui/useMediaQuery';
import { drawerProgress } from './Sidebar';
import { useUi } from './uiStore';
import styles from './TabBar.module.css';

const TABS: { section: Section; icon: GlyphName; label: string }[] = [
  { section: { kind: 'notes' }, icon: 'note', label: t.nav.notes },
  { section: { kind: 'reminders' }, icon: 'bell', label: t.nav.reminders },
  { section: { kind: 'archive' }, icon: 'archive', label: t.nav.archive },
  { section: { kind: 'trash' }, icon: 'trash', label: t.nav.trash },
];

function Tab({ section, icon, label }: (typeof TABS)[number]) {
  const current = useUi((s) => s.section);
  const active = sectionKey(current) === sectionKey(section);
  return (
    <motion.button
      type="button"
      className={styles.tab}
      data-active={active || undefined}
      aria-current={active ? 'page' : undefined}
      aria-label={label}
      whileTap={{ scale: 0.86 }}
      transition={spring.snappy}
      onClick={() => {
        if (active) {
          feedback('soft');
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        }
        feedback('pick');
        useUi.getState().setSection(section);
        window.scrollTo({ top: 0 });
      }}
    >
      {active && <motion.span layoutId="tab-active" className={styles.indicator} transition={spring.bouncy} />}
      <motion.span
        className={styles.icon}
        animate={active ? { y: -1, scale: 1.08 } : { y: 0, scale: 1 }}
        transition={spring.jelly}
      >
        <Icon name={icon} size={23} strokeWidth={active ? 2.2 : 1.9} />
      </motion.span>
    </motion.button>
  );
}

/** Floating glass island for phones: sections + a raised create button. */
export function TabBar() {
  const mobile = useIsMobile();
  const createRef = useRef<HTMLButtonElement>(null);
  const editing = useUi((s) => !!s.editor);
  // Recedes with the page while the side menu is open.
  const opacity = useTransform(drawerProgress, [0, 0.6], [1, 0]);
  const visibility = useTransform(drawerProgress, (v) => (v > 0.6 ? 'hidden' : 'visible'));
  if (!mobile || editing) return null;
  const [a, b, c, d] = TABS;
  return (
    <motion.nav
      className={styles.bar}
      aria-label={t.nav.menu}
      style={{ opacity, visibility }}
      initial={{ y: 120 }}
      animate={{ y: 0 }}
      transition={{ ...spring.smooth, delay: 0.9 }}
    >
      <Tab {...a!} />
      <Tab {...b!} />
      <motion.button
        ref={createRef}
        type="button"
        className={styles.create}
        aria-label={t.composer.newNote}
        whileTap={{ scale: 0.86, rotate: 90 }}
        transition={spring.jelly}
        onClick={() => {
          const { section, setSection } = useUi.getState();
          const labelId = section.kind === 'label' ? section.labelId : undefined;
          if (section.kind !== 'notes' && section.kind !== 'label') setSection({ kind: 'notes' });
          createAndOpen(createRef.current, { labelId });
        }}
      >
        <span className={styles.createShine} />
        <Icon name="plus" size={28} strokeWidth={2.6} />
      </motion.button>
      <Tab {...c!} />
      <Tab {...d!} />
    </motion.nav>
  );
}
