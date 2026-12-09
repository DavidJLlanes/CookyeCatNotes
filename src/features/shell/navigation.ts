import type { Section } from '@/features/notes/selectors';
import { t } from '@/i18n';
import type { GlyphName } from '@/ui/icons/glyphs';
import type { IconTone } from '@/ui/icons/Icon3D';

export interface SectionMeta {
  title: string;
  icon: GlyphName;
  tone: IconTone;
  empty: string;
}

export function sectionMeta(section: Section, labelName?: string): SectionMeta {
  switch (section.kind) {
    case 'notes':
      return { title: t.nav.notes, icon: 'note', tone: 'amber', empty: t.empty.notes };
    case 'reminders':
      return { title: t.nav.reminders, icon: 'bell', tone: 'violet', empty: t.empty.reminders };
    case 'archive':
      return { title: t.nav.archive, icon: 'archive', tone: 'teal', empty: t.empty.archive };
    case 'trash':
      return { title: t.nav.trash, icon: 'trash', tone: 'rose', empty: t.empty.trash };
    case 'label':
      return { title: labelName ?? t.nav.labels, icon: 'label', tone: 'blue', empty: t.empty.label };
  }
}
