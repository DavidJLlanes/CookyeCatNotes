import { completeAt } from '@/ui/burst';
import { memo, useRef, useState } from 'react';
import type { Product } from '@/core/shopping';
import { Popover } from '@/features/notebook/popover/Popover';
import { feedback } from '@/features/sound/feedback';
import { fmt, t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { ItemMenu } from './ItemMenu';
import { markBought, togglePending } from './shoppingActions';
import styles from './ItemRow.module.css';

/** How long the tick, the pen stroke and the row closing take before the product moves. */
const LEAVE_MS = 620;

interface ItemRowProps {
  item: Product;
  list: 'pending' | 'products';
  /** Added while the list was open: it writes itself in. */
  fresh?: boolean;
}

/**
 * One product on a ruled line. On the list to buy, ticking it draws the tick
 * and crosses the name out, then the line closes and it goes to the products.
 * On the products, ticking puts it on the list to buy (and it stays here).
 */
export const ItemRow = memo(function ItemRow({ item, list, fresh }: ItemRowProps) {
  const [leaving, setLeaving] = useState(false);
  const [menu, setMenu] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  const checked = list === 'pending' ? leaving : item.pending;

  const tick = (): void => {
    if (list === 'products') {
      togglePending(item.id);
      return;
    }
    if (leaving) return;
    feedback('stamp');
    setLeaving(true);
    window.setTimeout(() => markBought(item.id), LEAVE_MS);
  };

  return (
    <li className={styles.row} data-leaving={leaving || undefined} data-fresh={fresh || undefined} data-list={list}>
      <div className={styles.inner}>
        <button
          type="button"
          className={styles.check}
          role="checkbox"
          aria-checked={checked}
          aria-label={list === 'pending' ? fmt(t.shopping.markBought, { name: item.name }) : item.pending ? t.shopping.removeFromList : t.shopping.addToList}
          data-checked={checked || undefined}
          onClick={(e) => {
            if (list === 'pending' && !leaving) completeAt(e.currentTarget);
            tick();
          }}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M4.5 10.5l3.6 3.6 7.8-8.6" />
          </svg>
        </button>
        <button
          type="button"
          className={styles.name}
          onClick={list === 'products' ? tick : () => setMenu(true)}
          aria-label={list === 'products' ? undefined : fmt(t.shopping.options, { name: item.name })}
        >
          <span className={styles.text}>{item.name}</span>
          {list === 'pending' && item.qty && <span className={styles.qty}>×{item.qty.replace(/^x/i, '')}</span>}
          {list === 'products' && item.pending && <span className={styles.onList}>{t.shopping.onList}</span>}
        </button>
        <button
          ref={more}
          type="button"
          className={styles.more}
          aria-label={fmt(t.shopping.options, { name: item.name })}
          onClick={() => setMenu((m) => !m)}
        >
          <Icon name="more" size={17} />
        </button>
      </div>
      <Popover open={menu} anchor={more} onClose={() => setMenu(false)} label={fmt(t.shopping.options, { name: item.name })} width={286}>
        <ItemMenu item={item} list={list} onDone={() => setMenu(false)} />
      </Popover>
    </li>
  );
});
