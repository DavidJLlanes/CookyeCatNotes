import { feedback } from '@/features/sound/feedback';
import styles from './IndexTabs.module.css';

export interface IndexTab<T extends string> {
  id: T;
  label: string;
  /** Small number under the label (items on that list). */
  count?: number;
}

interface IndexTabsProps<T extends string> {
  tabs: readonly IndexTab<T>[];
  active: T;
  onChange(id: T): void;
  label: string;
  /** Desktop spread: down the right edge of the page. Otherwise along its top edge. */
  side: 'right' | 'top';
}

/**
 * Paper index tabs, as on a ring binder's dividers. The open one is part of
 * the page in front; the others peek out from behind it.
 */
export function IndexTabs<T extends string>({ tabs, active, onChange, label, side }: IndexTabsProps<T>) {
  return (
    <div className={styles.tabs} data-side={side} role="tablist" aria-label={label}>
      {tabs.map((tab, i) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.id === active}
          className={styles.tab}
          data-active={tab.id === active || undefined}
          style={{ zIndex: tab.id === active ? 2 : -2 - i }}
          onClick={() => {
            if (tab.id === active) return;
            if (side === 'top') feedback('page');
            onChange(tab.id);
          }}
        >
          <span className={styles.ornament} aria-hidden="true" />
          <span className={styles.label}>{tab.label}</span>
          {tab.count !== undefined && <span className={styles.count}>{tab.count}</span>}
        </button>
      ))}
    </div>
  );
}
