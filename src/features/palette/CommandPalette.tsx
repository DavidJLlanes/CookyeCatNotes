import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { createAndOpen } from '@/features/notes/Composer';
import { useNotes } from '@/features/notes/notesStore';
import { useUnlocked } from '@/features/privacy/privacyStore';
import { useUi } from '@/features/shell/uiStore';
import { switchTheme, useResolvedTheme } from '@/features/theme/theme';
import { fmt, t } from '@/i18n';
import { Icon } from '@/ui/icons/Icon';
import { Sheet } from '@/ui/Sheet';
import { paletteCommands, type Command } from './commands';
import styles from './CommandPalette.module.css';

const p = t.palette;

export const usePalette = create<{ open: boolean; setOpen(open: boolean): void }>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

function run(command: Command): void {
  const ui = useUi.getState();
  const r = command.run;
  switch (r.type) {
    case 'create':
      createAndOpen(null, { checklist: r.checklist });
      break;
    case 'go':
      ui.setQuery('');
      ui.setSection(r.section);
      break;
    case 'search':
      ui.setSection({ kind: 'notes' });
      ui.setQuery(r.query);
      break;
    case 'dialog':
      ui.openDialog(r.dialog);
      break;
    case 'theme':
      switchTheme(r.to);
      break;
    case 'open':
      ui.openEditor(r.noteId, null);
      break;
  }
}

/**
 * Ctrl+K (⌘K on a Mac): one box to create, go anywhere, switch the theme or
 * jump to a note, all from the keyboard. A combobox with a listbox, so screen
 * readers announce the highlighted entry as the arrows move.
 */
export function CommandPalette() {
  const open = usePalette((s) => s.open);
  const setOpen = usePalette((s) => s.setOpen);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const theme = useResolvedTheme();
  const unlocked = useUnlocked();
  const labels = useNotes((s) => s.labels);
  const notesMap = useNotes((s) => s.notes);

  // Ctrl+K / ⌘K toggles it from anywhere except an open note.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return;
      const ui = useUi.getState();
      if (ui.editor || (ui.dialog && !usePalette.getState().open)) return;
      e.preventDefault();
      usePalette.getState().setOpen(!usePalette.getState().open);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
  }, [open]);

  const commands = useMemo(() => {
    if (!open) return [];
    // Newest notes first, so a short query lands on what was written lately.
    const notes = Object.values(notesMap).sort((a, b) => (b.editedAt ?? b.updatedAt) - (a.editedAt ?? a.updatedAt));
    return paletteCommands({ query, theme, labels, notes, unlocked });
  }, [open, query, theme, labels, notesMap, unlocked]);

  const current = Math.min(active, Math.max(0, commands.length - 1));

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [current, commands]);

  const choose = (command: Command | undefined): void => {
    if (!command) return;
    setOpen(false);
    // Let the sheet hand the focus back before the next view takes it.
    requestAnimationFrame(() => run(command));
  };

  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((current + step + commands.length) % Math.max(1, commands.length));
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      setActive(e.key === 'Home' ? 0 : commands.length - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(commands[current]);
    }
  };

  let lastGroup = '';
  const optionId = (i: number): string => `${listId}-${i}`;

  return (
    <Sheet open={open} onClose={() => setOpen(false)} title={p.title} width={560}>
      <div className={styles.field}>
        <Icon name="search" size={20} />
        <input
          className={styles.input}
          type="text"
          role="combobox"
          aria-label={p.placeholder}
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={commands.length ? optionId(current) : undefined}
          placeholder={p.placeholder}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
        <kbd className={styles.kbd}>{p.hint}</kbd>
      </div>
      <p className="visually-hidden" aria-live="polite">
        {commands.length === 1 ? p.oneResult : fmt(p.results, { n: commands.length })}
      </p>
      <ul id={listId} ref={listRef} role="listbox" aria-label={p.title} className={styles.list}>
        {commands.length === 0 && <li className={styles.none}>{p.none}</li>}
        {commands.map((c, i) => {
          const heading = c.group !== lastGroup ? c.group : null;
          lastGroup = c.group;
          return (
            <li key={c.id} role="presentation">
              {heading && (
                <span className={styles.group} aria-hidden="true">
                  {heading}
                </span>
              )}
              <div
                id={optionId(i)}
                role="option"
                aria-selected={i === current}
                className={styles.option}
                onPointerMove={() => i !== current && setActive(i)}
                onClick={() => choose(c)}
              >
                <Icon name={c.icon} size={20} />
                <span className={styles.label}>{c.label}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
