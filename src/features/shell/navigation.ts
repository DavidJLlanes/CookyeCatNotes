import type { Section } from '@/features/notes/selectors';
import { t } from '@/i18n';
import type { GlyphName } from '@/ui/icons/glyphs';
import type { IconTone } from '@/ui/icons/Icon3D';


import type { CatScene } from '@/ui/brand/CookieCat';

export interface SectionMeta {
  scene: CatScene;
  title: string;
  icon: GlyphName;
  tone: IconTone;
  empty: string;
}

export function sectionMeta(section: Section, labelName?: string): SectionMeta {
  switch (section.kind) {
    case 'notes':
      return { scene: 'idle', title: t.nav.notes, icon: 'note', tone: 'amber', empty: t.empty.notes };
    case 'reminders':
      return { scene: 'clock', title: t.nav.reminders, icon: 'bell', tone: 'violet', empty: t.empty.reminders };
    case 'agenda':
      return { scene: 'clock', title: t.nav.agenda, icon: 'calendar', tone: 'green', empty: t.agenda.emptyDay };
    case 'shopping':
      return { scene: 'idle', title: t.nav.shopping, icon: 'basket', tone: 'teal', empty: t.shopping.emptyPending };
    case 'archive':
      return { scene: 'sleep', title: t.nav.archive, icon: 'archive', tone: 'teal', empty: t.empty.archive };
    case 'trash':
      return { scene: 'clean', title: t.nav.trash, icon: 'trash', tone: 'rose', empty: t.empty.trash };
    case 'label':
      return { scene: 'tag', title: labelName ?? t.nav.labels, icon: 'label', tone: 'blue', empty: t.empty.label };
  }
}
