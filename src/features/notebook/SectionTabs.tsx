import { useSettings } from '@/features/settings/settingsStore';
import { dividerOrder, type Divider } from './binding/binding';
import { sectionKey, type Section } from '@/features/notes/selectors';
import { useUi } from '@/features/shell/uiStore';
import { t } from '@/i18n';
import { IndexTabs } from './IndexTabs';

export const dividerLabels = {
  agenda:t.nav.agenda, shopping:t.nav.shoppingShort, reminders:t.nav.remindersShort, notes:t.nav.notes,
};

const SECTIONS: Record<Divider, Section> = {
  agenda: { kind: 'agenda' },
  shopping: { kind: 'shopping' },
  notes: { kind: 'notes' },
  reminders: { kind: 'reminders' },
};

/**
 * The planner's dividers down its right edge (wide screens): each section of
 * the app is a tab, so moving between them is turning to another divider.
 * On phones the menu does this job and the page keeps its width.
 */
export function SectionTabs() {
  const order = useSettings(s => s.binding.order);
  const current = useUi((s) => sectionKey(s.section));
  const active = (Object.keys(SECTIONS) as Divider[]).find((k) => sectionKey(SECTIONS[k]) === current) ?? 'agenda';
  return (
    <IndexTabs<Divider>
      side="right"
      label={t.nav.menu}
      active={active}
      onChange={(id) => {
        useUi.getState().setSection(SECTIONS[id]);
        window.scrollTo({ top: 0 });
      }}
      tabs={dividerOrder(order).map(id => ({ id, label: dividerLabels[id] }))}
    />
  );
}
