import { useState } from 'react';
import { t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import styles from './AddItem.module.css';

/** The line at the top of the sheet to write a product down. */
export function AddItem({ placeholder, onAdd }: { placeholder: string; onAdd(text: string): void }) {
  const [text, setText] = useState('');
  const submit = (): void => {
    if (!text.trim()) return;
    onAdd(text);
    setText('');
  };
  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <span className={styles.box} aria-hidden="true">
        <Icon name="plus" size={13} strokeWidth={2.4} />
      </span>
      <input
        className={styles.input}
        value={text}
        placeholder={placeholder}
        aria-label={placeholder}
        title={t.shopping.addHint}
        enterKeyHint="done"
        autoComplete="off"
        data-shop-add=""
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit" className={styles.add} aria-label={t.shopping.add} data-ready={text.trim() ? '' : undefined}>
        <Icon name="arrowRight" size={17} strokeWidth={2.6} />
      </button>
    </form>
  );
}
