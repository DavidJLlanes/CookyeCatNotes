import { useState } from 'react';
import type { Product } from '@/core/shopping';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import shared from '@/features/notebook/popover/shared.module.css';
import { deleteProduct, removeFromPending, rename, setQty } from './shoppingActions';
import styles from './ItemMenu.module.css';

/** A product's options: its name, the amount to buy, and taking it off a list. */
export function ItemMenu({ item, list, onDone }: { item: Product; list: 'pending' | 'products'; onDone(): void }) {
  const [name, setName] = useState(item.name);
  const [qty, setQtyText] = useState(item.qty ?? '');
  const save = (): void => {
    rename(item.id, name);
    if (list === 'pending' && qty !== (item.qty ?? '')) setQty(item.id, qty);
    onDone();
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className={shared.head}>
        <span className={shared.kicker}>{t.shopping.menuTitle}</span>
      </div>
      <label className={styles.field}>
        <span>{t.shopping.rename}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} enterKeyHint="done" />
      </label>
      {list === 'pending' && (
        <label className={styles.field}>
          <span>{t.shopping.qty}</span>
          <input value={qty} placeholder={t.shopping.qtyPlaceholder} onChange={(e) => setQtyText(e.target.value)} enterKeyHint="done" />
        </label>
      )}
      <div className={styles.actions}>
        {item.pending && (
          <button
            type="button"
            className={styles.action}
            onClick={() => {
              onDone();
              removeFromPending(item.id);
            }}
          >
            <Icon name="close" size={16} /> {t.shopping.remove}
          </button>
        )}
        {item.inCatalog && (
          <button
            type="button"
            className={styles.action}
            data-danger
            onClick={() => {
              onDone();
              deleteProduct(item.id);
            }}
          >
            <Icon name="trash" size={16} /> {t.shopping.deleteProduct}
          </button>
        )}
      </div>
      <div className={shared.foot}>
        <span />
        <button type="submit" className={shared.done}>
          {t.shopping.save}
        </button>
      </div>
    </form>
  );
}
