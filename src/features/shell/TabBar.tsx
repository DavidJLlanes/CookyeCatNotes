import { Composer } from '@/features/notes/Composer';
import { useIsMobile } from '@/ui/useMediaQuery';
import { motion, useTransform } from 'motion/react';
import { drawerProgress } from './Sidebar';
import { useUi } from './uiStore';

export function TabBar() {
  const mobile = useIsMobile();
  const section = useUi((s) => s.section);
  const editing = useUi((s) => !!s.editor);
  const opacity = useTransform(drawerProgress, [0, 0.6], [1, 0]);
  const visibility = useTransform(drawerProgress, (v) => (v > 0.6 ? 'hidden' : 'visible'));
  if (!mobile || editing) return null;
  return (
    <motion.div style={{ opacity, visibility }}>
      <Composer dock labelId={section.kind === 'label' ? section.labelId : undefined} />
    </motion.div>
  );
}
