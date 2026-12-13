import { displayTitle } from '@/core/content';
import { isListedNote, type Label, type Note } from '@/core/note';
import { haystackOf, normalize, queryWords } from '@/features/notes/search';
import type { Section } from '@/features/notes/selectors';
import { fmt, t } from '@/i18n';
import type { GlyphName } from '@/ui/icons/glyphs';

const p = t.palette;

export type CommandRun =
  | { type: 'create'; checklist: boolean }
  | { type: 'go'; section: Section }
  | { type: 'search'; query: string }
  | { type: 'dialog'; dialog: 'settings' | 'labels' }
  | { type: 'theme'; to: 'light' | 'dark' }
  | { type: 'open'; noteId: string };

export interface Command {
  id: string;
  label: string;
  icon: GlyphName;
  group: string;
  run: CommandRun;
  /** Extra words it answers to (folded). */
  keywords?: string;
}

/** Most notes listed for one query: the palette is for jumping, not browsing. */
export const MAX_NOTES = 8;

interface Context {
  query: string;
  theme: 'light' | 'dark';
  labels: readonly Label[];
  notes: readonly Note[];
  unlocked: boolean;
}

function fixedCommands({ theme, labels }: Context): Command[] {
  const go = (kind: Exclude<Section['kind'], 'label'>, label: string, icon: GlyphName, keywords = ''): Command => ({
    id: `go:${kind}`,
    label,
    icon,
    group: p.groupGo,
    run: { type: 'go', section: { kind } },
    keywords,
  });
  return [
    { id: 'new', label: p.newNote, icon: 'plus', group: p.groupActions, run: { type: 'create', checklist: false }, keywords: 'crear escribir' },
    { id: 'new-list', label: p.newList, icon: 'taskList', group: p.groupActions, run: { type: 'create', checklist: true }, keywords: 'crear checklist tareas' },
    theme === 'dark'
      ? { id: 'theme', label: p.toLight, icon: 'sun', group: p.groupActions, run: { type: 'theme', to: 'light' }, keywords: 'tema claro' }
      : { id: 'theme', label: p.toDark, icon: 'moon', group: p.groupActions, run: { type: 'theme', to: 'dark' }, keywords: 'tema noche' },
    { id: 'settings', label: p.settings, icon: 'settings', group: p.groupActions, run: { type: 'dialog', dialog: 'settings' }, keywords: 'preferencias opciones copia sincronizacion' },
    { id: 'labels', label: p.labels, icon: 'label', group: p.groupActions, run: { type: 'dialog', dialog: 'labels' } },
    go('notes', t.nav.notes, 'note', 'inicio muro'),
    go('reminders', t.nav.reminders, 'bell', 'avisos'),
    go('agenda', t.nav.agenda, 'calendar', 'calendario dia mes'),
    go('shopping', t.nav.shopping, 'basket', 'compra super'),
    go('archive', t.nav.archive, 'archive', 'archivadas'),
    go('trash', t.nav.trash, 'trash', 'borradas'),
    ...labels.map<Command>((l) => ({
      id: `label:${l.id}`,
      label: fmt(p.goLabel, { name: l.name }),
      icon: 'label',
      group: p.groupGo,
      run: { type: 'go', section: { kind: 'label', labelId: l.id } },
    })),
  ];
}

function matches(words: string[], text: string): boolean {
  return words.every((w) => text.includes(w));
}

/** What the palette lists for a query: commands first, then matching notes, then a full search. */
export function paletteCommands(ctx: Context): Command[] {
  const words = queryWords(ctx.query);
  const fixed = fixedCommands(ctx).filter(
    (c) => !words.length || matches(words, normalize(`${c.label} ${c.keywords ?? ''}`)),
  );
  if (!words.length) return fixed;
  const notes: Command[] = [];
  for (const note of ctx.notes) {
    if (note.trashedAt !== null || !isListedNote(note)) continue;
    if (!matches(words, haystackOf(note, ctx.unlocked))) continue;
    notes.push({
      id: `note:${note.id}`,
      label: displayTitle(note, ctx.unlocked),
      icon: note.agenda ? 'calendar' : 'note',
      group: p.groupNotes,
      run: { type: 'open', noteId: note.id },
    });
    if (notes.length >= MAX_NOTES) break;
  }
  const search: Command = {
    id: 'search',
    label: fmt(p.searchFor, { q: ctx.query.trim() }),
    icon: 'search',
    group: p.groupNotes,
    run: { type: 'search', query: ctx.query.trim() },
  };
  return [...fixed, ...notes, search];
}
