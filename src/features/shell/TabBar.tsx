import { HapticLayer, vibrate } from '@/features/sound/haptics';
import { AnimatePresence, motion, useTransform } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Capture, type CaptureRequest } from '@/features/media/Capture';
import { createAndOpen } from '@/features/notes/Composer';
import { sectionKey, type Section } from '@/features/notes/selectors';
import { feedback } from '@/features/sound/feedback';
import { useFont } from '@/features/theme/fonts';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import type { GlyphName } from '@/ui/icons/glyphs';
import { spring } from '@/ui/motion';
import { useIsMobile } from '@/ui/useMediaQuery';
import { drawerProgress } from './Sidebar';
import { inNotebook, useUi } from './uiStore';
import { useTyping } from './useTyping';
import { useAgendaView } from '@/features/agenda/viewStore';
import { ADD_FIELD, useShoppingView } from '@/features/shopping/viewStore';
import { flushSync } from 'react-dom';
import styles from './TabBar.module.css';

/** The four places used every day. Archive and trash live in the menu. */
const TABS: { section: Section; icon: GlyphName; label: string }[] = [
  { section: { kind: 'notes' }, icon: 'note', label: t.nav.notes },
  { section: { kind: 'agenda' }, icon: 'calendar', label: t.nav.agenda },
  { section: { kind: 'shopping' }, icon: 'basket', label: t.nav.shopping },
  { section: { kind: 'reminders' }, icon: 'bell', label: t.nav.reminders },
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
        if (!inNotebook(current.kind) && !inNotebook(section.kind)) feedback('pick');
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
      <HapticLayer />
    </motion.button>
  );
}

const HOLD_MS = 380;

/** Only the app's launch waits for the splash; afterwards (e.g. leaving a note) the island returns at once. */
let launched = false;

/** What a long press on + offers, fanned out in an arc above it. */
const QUICK: { id: 'list' | 'photo' | 'audio'; icon: GlyphName; label: string; x: number; y: number }[] = [
  { id: 'list', icon: 'taskList', label: 'Lista', x: -76, y: -74 },
  { id: 'photo', icon: 'camera', label: 'Foto', x: 0, y: -112 },
  { id: 'audio', icon: 'mic', label: 'Voz', x: 76, y: -74 },
];

/**
 * Floating glass island for phones: sections + a raised create button.
 * Tap + for a note; hold it to fan out list, photo and voice.
 */
export function TabBar() {
  const font = useFont('menu');
  const mobile = useIsMobile();
  const createRef = useRef<HTMLButtonElement>(null);
  // Hidden only while a note is open; it returns the moment the editor starts closing.
  const editorOpen = useUi((s) => !!s.editor && !s.editor.leaving);
  // Away while the editor is open, and while typing anywhere (it would ride up on the keyboard).
  const typing = useTyping();
  const editing = editorOpen || typing;
  const inAgenda = useUi((s) => s.section.kind === 'agenda');
  const inShopping = useUi((s) => s.section.kind === 'shopping');
  const sectionLabel = useUi((s) => (s.section.kind === 'label' ? s.section.labelId : undefined));
  const [menu, setMenu] = useState(false);
  const [capture, setCapture] = useState<CaptureRequest | null>(null);
  const hold = useRef<number | undefined>(undefined);
  const held = useRef(false);
  // Recedes with the page while the side menu is open.
  const opacity = useTransform(drawerProgress, [0, 0.6], [1, 0]);
  const veilOpacity = opacity;
  const visibility = useTransform(drawerProgress, (v) => (v > 0.6 ? 'hidden' : 'visible'));
  useEffect(() => () => window.clearTimeout(hold.current), []);
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menu]);
  if (!mobile) return null;
  const [a, b, c, d] = TABS;
  const labelId = () => {
    const { section, setSection } = useUi.getState();
    if (section.kind !== 'notes' && section.kind !== 'label') setSection({ kind: 'notes' });
    return section.kind === 'label' ? section.labelId : undefined;
  };
  const cancelHold = () => window.clearTimeout(hold.current);
  const pick = (id: (typeof QUICK)[number]['id']) => {
    setMenu(false);
    if (id === 'list') {
      createAndOpen(createRef.current, { labelId: labelId(), checklist: true });
      return;
    }
    feedback('pick');
    labelId();
    setCapture((r) => ({ kind: id, n: (r?.n ?? 0) + 1 }));
  };
  return (
    <>
      <AnimatePresence>
        {menu && (
          <motion.div
            key="scrim"
            className={styles.scrim}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onPointerDown={() => {
              feedback('soft');
              setMenu(false);
            }}
          />
        )}
      </AnimatePresence>
      <motion.div
        className={styles.veil}
        style={{ opacity: veilOpacity }}
        data-away={editing || undefined}
        aria-hidden="true"
      />
      <motion.nav
        className={styles.bar}
        data-font={font}
        aria-label={t.nav.menu}
        style={{ opacity, visibility }}
        // Never unmounted while editing: it just slides under the editor and
        // back, so it can't blink or lag behind the editor's exit.
        inert={editing || undefined}
        aria-hidden={editing || undefined}
        data-away={editing || undefined}
        initial={{ y: 120 }}
        animate={{ y: editing ? 120 : 0 }}
        transition={
          editing
            ? { duration: 0.2, ease: [0.4, 0, 1, 1] }
            : launched
              ? { duration: 0.34, ease: [0.32, 0.72, 0, 1] }
              : { ...spring.smooth, delay: 0.9 }
        }
        onAnimationComplete={() => {
          launched = true;
        }}
      >
        <Tab {...a!} />
        <Tab {...b!} />
        <div className={styles.createSlot}>
          <AnimatePresence>
            {menu &&
              QUICK.map((q, i) => (
                <motion.button
                  key={q.id}
                  type="button"
                  className={styles.quick}
                  aria-label={q.label}
                  initial={{ x: 0, y: 0, scale: 0.3, opacity: 0 }}
                  animate={{ x: q.x, y: q.y, scale: 1, opacity: 1 }}
                  exit={{ x: 0, y: 0, scale: 0.3, opacity: 0, transition: { duration: 0.16 } }}
                  transition={{ ...spring.jelly, delay: i * 0.035 }}
                  whileTap={{ scale: 0.88 }}
                  onClick={() => pick(q.id)}
                >
                  <span className={styles.quickIcon}>
                    <Icon name={q.icon} size={22} />
                  </span>
                  <span className={styles.quickLabel}>{q.label}</span>
                  <HapticLayer />
                </motion.button>
              ))}
          </AnimatePresence>
          <motion.button
            ref={createRef}
            type="button"
            className={styles.create}
            aria-label={inAgenda ? t.agenda.sendTitle : inShopping ? t.shopping.addPending : t.composer.newNote}
            aria-expanded={menu}
            aria-description={inAgenda || inShopping ? undefined : 'Mantén pulsado para lista, foto o voz'}
            whileTap={{ scale: 0.86 }}
            transition={spring.jelly}
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={() => {
              held.current = false;
              cancelHold();
              if (menu || inAgenda || inShopping) return;
              hold.current = window.setTimeout(() => {
                held.current = true;
                feedback('pop');
                vibrate(12);
                setMenu(true);
              }, HOLD_MS);
            }}
            onPointerUp={cancelHold}
            onPointerCancel={cancelHold}
            onPointerLeave={cancelHold}
            onClick={() => {
              if (held.current) {
                held.current = false;
                return;
              }
              if (menu) {
                feedback('soft');
                setMenu(false);
                return;
              }
              if (inAgenda) {
                feedback('pop');
                useAgendaView.getState().setAdding(true);
                return;
              }
              if (inShopping) {
                // Straight to the line to write on, in the same tap so the phone's keyboard opens.
                feedback('pop');
                flushSync(() => useShoppingView.getState().setTab('pending'));
                document.querySelector<HTMLInputElement>(`[${ADD_FIELD}]`)?.focus();
                return;
              }
              createAndOpen(createRef.current, { labelId: labelId() });
            }}
          >
            <span className={styles.createShine} />
            <motion.span style={{ display: 'grid' }} animate={{ rotate: menu ? 135 : 0 }} transition={spring.jelly}>
              <Icon name="plus" size={28} strokeWidth={2.6} />
            </motion.span>
            <HapticLayer />
          </motion.button>
          <Capture bare labelId={sectionLabel} ask={capture} />
        </div>
        <Tab {...c!} />
        <Tab {...d!} />
      </motion.nav>
    </>
  );
}
