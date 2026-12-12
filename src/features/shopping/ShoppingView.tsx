import { useMemo } from 'react';
import { IndexTabs } from '@/features/notebook/IndexTabs';
import { Notebook } from '@/features/notebook/Notebook';
import { SectionTabs } from '@/features/notebook/SectionTabs';
import { t } from '@/i18n';
import { useMediaQuery } from '@/ui/useMediaQuery';
import { CoverPage } from './CoverPage';
import { ListSheet } from './ListSheet';
import { useShopping } from './useShopping';
import { useShoppingView, type ShoppingTab } from './viewStore';
import styles from './ShoppingView.module.css';

/** Two pages side by side from here up (as in the agenda). */
const SPREAD_QUERY = '(min-width: 1080px)';

/**
 * The shopping list: the planner opened at its divider, with the title page
 * on the left and the list on the right (just the list on phones). The index
 * tabs switch between the list to buy and the permanent list of products.
 */
export function ShoppingView() {
  const spread = useMediaQuery(SPREAD_QUERY);
  const items = useShopping();
  const tab = useShoppingView((s) => s.tab);
  const pending = useMemo(() => items.filter((i) => i.pending).length, [items]);
  const products = useMemo(() => items.filter((i) => i.inCatalog).length, [items]);

  const tabs = (
    <IndexTabs<ShoppingTab>
      side="top"
      label={t.shopping.tabs}
      active={tab}
      onChange={(id) => useShoppingView.getState().setTab(id)}
      tabs={[
        { id: 'pending', label: t.shopping.pending, count: pending },
        { id: 'products', label: t.shopping.products, count: products },
      ]}
    />
  );

  return (
    <div className={styles.view}>
      <Notebook spread={spread} topTabs={tabs} sideTabs={<SectionTabs />}>
        <div className={styles.spread} data-spread={spread || undefined}>
          {spread && <CoverPage pending={pending} products={products} />}
          <ListSheet key={tab} tab={tab} items={items} />
        </div>
      </Notebook>
    </div>
  );
}
