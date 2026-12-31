import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'motion/react';
import { useRef, useState } from 'react';
import { useSettings, VIEW_MODES, type ViewMode } from '@/features/settings/settingsStore';
import { feedback } from '@/features/sound/feedback';
import { CatButton } from '@/features/pet/CatShow';
import { SyncBadge } from '@/features/sync/SyncBadge';
import { useFont } from '@/features/theme/fonts';
import { ThemeToggle } from '@/features/theme/ThemeToggle';
import { t } from '@/i18n';
import { Segmented } from '@/ui/Controls';
import { IconButton } from '@/ui/IconButton';
import { MenuButton } from './MenuButton';
import { RailToggle } from './RailToggle';
import { Icon } from '@/ui/icons/Icon';
import type { GlyphName } from '@/ui/icons/glyphs';
import { spring } from '@/ui/motion';
import { useIsMobile } from '@/ui/useMediaQuery';
import { Logo } from './Logo';
import type { Section } from '@/features/notes/selectors';
import { useUi } from './uiStore';
import styles from './TopBar.module.css';

export const VIEW_ICONS: Record<ViewMode, GlyphName> = {
  masonry: 'masonry',
  grid: 'grid',
  list: 'list',
  timeline: 'timeline',
};

/** Sections that show notes on the board, where the view modes apply. */
export function notesLike(kind: Section['kind']): boolean {
  return kind !== 'agenda' && kind !== 'shopping';
}

function SearchField() {
  const query = useUi((s) => s.query);
  const setQuery = useUi((s) => s.setQuery);
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <label className={styles.search}>
      <Icon name="search" size={20} className={styles.searchIcon} />
      <span className="visually-hidden">{t.search.placeholder}</span>
      <input
        ref={inputRef}
        type="search"
        enterKeyHint="search"
        value={query}
        placeholder={t.search.placeholder}
        onChange={(e) => {
          setQuery(e.target.value);
          // Search finds notes: from the notebook (agenda, shopping) typing takes you to them.
          const { section, setSection } = useUi.getState();
          if (e.target.value && !notesLike(section.kind)) setSection({ kind: 'notes' });
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setQuery('');
            inputRef.current?.blur();
          }
        }}
      />
      <AnimatePresence>
        {query && (
          <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={spring.jelly}>
            <IconButton
              icon="close"
              label={t.search.clear}
              size="sm"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
            />
          </motion.span>
        )}
      </AnimatePresence>
    </label>
  );
}

function ViewCycleButton() {
  const view = useSettings((s) => s.view);
  const next = VIEW_MODES[(VIEW_MODES.indexOf(view) + 1) % VIEW_MODES.length]!;
  return (
    <motion.button
      type="button"
      className={styles.cycle}
      aria-label={`${t.views.label}: ${t.views[view]} → ${t.views[next]}`}
      whileTap={{ scale: 0.88 }}
      onClick={() => {
        feedback('pick');
        useSettings.getState().set('view', next);
      }}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={view}
          initial={{ y: 16, opacity: 0, rotate: -30 }}
          animate={{ y: 0, opacity: 1, rotate: 0 }}
          exit={{ y: -16, opacity: 0, rotate: 30 }}
          transition={spring.jelly}
          style={{ display: 'grid' }}
        >
          <Icon name={VIEW_ICONS[view]} size={21} />
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}

export function TopBar() {
  const font = useFont('menu');
  const mobile = useIsMobile();
  const view = useSettings((s) => s.view);
  const board = useUi((s) => notesLike(s.section.kind));
  const { scrollY } = useScroll();
  const [hidden, setHidden] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useMotionValueEvent(scrollY, 'change', (y) => {
    const prev = scrollY.getPrevious() ?? 0;
    setScrolled(y > 4);
    if (!mobile) return;
    if (y > prev + 6 && y > 80) setHidden(true);
    else if (y < prev - 6) setHidden(false);
  });

  if (mobile) {
    return (
      <motion.header
        className={styles.mobileBar}
        data-font={font}
        data-scrolled={scrolled || undefined}
        animate={{ y: hidden ? -96 : 0 }}
        transition={spring.smooth}
      >
        <div className={styles.pill} data-scrolled={scrolled || undefined}>
          <MenuButton />
          <SearchField />
          {/* Its room stays in every section, so the search field never changes width. */}
          <span className={styles.cycleSlot} data-off={!board || undefined} aria-hidden={!board || undefined} inert={!board}>
            <ViewCycleButton />
          </span>
          <CatButton />
          <ThemeToggle />
        </div>
      </motion.header>
    );
  }

  return (
    <header className={styles.bar} data-font={font} data-scrolled={scrolled || undefined}>
      <div className={styles.left}>
        <RailToggle />
        <div className={styles.brandWrap}>
          <Logo size={38} />
          <span className={styles.brand}>{t.app.name}</span>
        </div>
      </div>
      <div className={styles.center}>
        <SearchField />
      </div>
      <div className={styles.right}>
        <AnimatePresence initial={false}>
          {board && (
            <motion.div
              key="views"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={spring.gentle}
            >
              <Segmented
                label={t.views.label}
                iconOnly
                value={view}
                onChange={(v) => useSettings.getState().set('view', v)}
                options={VIEW_MODES.map((v) => ({ value: v, label: t.views[v], icon: VIEW_ICONS[v] }))}
              />
            </motion.div>
          )}
        </AnimatePresence>
        <CatButton />
        <SyncBadge onClick={() => useUi.getState().openDialog('settings')} />
        <ThemeToggle />
        <IconButton icon="settings" label={t.nav.settings} onClick={() => useUi.getState().openDialog('settings')} />
      </div>
    </header>
  );
}
