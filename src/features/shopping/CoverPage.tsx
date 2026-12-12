import { memo } from 'react';
import { Flourish, Laurel } from '@/features/notebook/Ornaments';
import { fmt, t } from '@/i18n';
import { Basket } from './Basket';
import styles from './CoverPage.module.css';

/** The left page: the list's title page, with its engraving and a count of what is on each list. */
export const CoverPage = memo(function CoverPage({ pending, products }: { pending: number; products: number }) {
  return (
    <section className={styles.page} aria-hidden="true">
      <Laurel className={styles.laurel} />
      <h2 className={styles.title}>{t.shopping.title}</h2>
      <Flourish className={styles.flourish} />
      <Basket className={styles.basket} />
      <p className={styles.counts}>
        <span>{pending === 1 ? t.shopping.pendingOne : fmt(t.shopping.pendingCount, { n: pending })}</span>
        <span className={styles.dot}>·</span>
        <span>{products === 1 ? t.shopping.productsOne : fmt(t.shopping.productsCount, { n: products })}</span>
      </p>
      <Flourish className={styles.foot} />
    </section>
  );
});
