import { useMemo, useRef } from 'react';
import { catalogGroups, pendingList, type Product } from '@/core/shopping';
import { Inkwell, SmallBasket } from '@/features/notebook/Engravings';
import { Flourish } from '@/features/notebook/Ornaments';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { AddItem } from './AddItem';
import { ItemRow } from './ItemRow';
import { addToCatalog, addToPending } from './shoppingActions';
import { useShoppingView, type ShoppingTab } from './viewStore';
import styles from './ListSheet.module.css';

/** Products that appeared after the list opened write themselves in; the first render does not animate. */
function useFresh(ids: readonly string[]): (id: string) => boolean {
  const seen = useRef<Set<string> | null>(null);
  if (!seen.current) seen.current = new Set(ids);
  return (id) => !seen.current!.has(id);
}

function PendingList({ items }: { items: Product[] }) {
  const list = useMemo(() => pendingList(items), [items]);
  const fresh = useFresh(list.map((i) => i.id));
  return (
    <>
      <AddItem placeholder={t.shopping.addPending} onAdd={addToPending} />
      <div className={styles.scroller}>
        {list.length ? (
          <ul className={styles.list}>
            {list.map((item) => (
              <ItemRow key={item.id} item={item} list="pending" fresh={fresh(item.id)} />
            ))}
          </ul>
        ) : (
          <div className={styles.emptyArt}>
            <SmallBasket className={styles.engraving} />
            <p className={styles.empty}>{t.shopping.emptyPending}</p>
          </div>
        )}
      </div>
    </>
  );
}

function ProductList({ items }: { items: Product[] }) {
  const query = useShoppingView((s) => s.query);
  const groups = useMemo(() => catalogGroups(items, query), [items, query]);
  const total = useMemo(() => items.filter((i) => i.inCatalog).length, [items]);
  const fresh = useFresh(items.map((i) => i.id));
  return (
    <>
      <AddItem placeholder={t.shopping.addProduct} onAdd={addToCatalog} />
      {total > 6 && (
        <label className={styles.search}>
          <Icon name="search" size={15} />
          <input
            type="search"
            value={query}
            placeholder={t.shopping.search}
            aria-label={t.shopping.search}
            onChange={(e) => useShoppingView.getState().setQuery(e.target.value)}
          />
        </label>
      )}
      <div className={styles.scroller}>
        {groups.length ? (
          groups.map((g) => (
            <section key={g.letter} className={styles.group} aria-label={g.letter}>
              <h3 className={styles.letter}>{g.letter}</h3>
              <ul className={styles.list}>
                {g.items.map((item) => (
                  <ItemRow key={item.id} item={item} list="products" fresh={fresh(item.id)} />
                ))}
              </ul>
            </section>
          ))
        ) : (
          <div className={styles.emptyArt}>
            {!total && <Inkwell className={styles.engraving} />}
            <p className={styles.empty}>{total ? t.shopping.noMatch : t.shopping.emptyProducts}</p>
          </div>
        )}
      </div>
    </>
  );
}

/**
 * The right page: the open list, with its own scroll. Only the lines move
 * while scrolling; the page, the notebook and the app stay put.
 */
export function ListSheet({ tab, items }: { tab: ShoppingTab; items: Product[] }) {
  return (
    <section className={styles.sheet} aria-label={tab === 'pending' ? t.shopping.pendingTitle : t.shopping.productsTitle}>
      <header className={styles.head}>
        <h2 className={styles.title}>{tab === 'pending' ? t.shopping.pendingTitle : t.shopping.productsTitle}</h2>
        <Flourish className={styles.flourish} />
      </header>
      {tab === 'pending' ? <PendingList key="p" items={items} /> : <ProductList key="c" items={items} />}
      <Flourish className={styles.foot} />
    </section>
  );
}
