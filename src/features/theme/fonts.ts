import { useSettings } from '@/features/settings/settingsStore';
import type { Section } from '@/features/notes/selectors';

/**
 * Typefaces people can pick for each part of the app. The faces and the CSS
 * variables behind every id live in styles/fonts.css, under [data-font].
 */
export const FONT_GROUPS = [
  {
    label: 'Sencillas',
    fonts: { jakarta: 'Plus Jakarta Sans', inter: 'Inter', atkinson: 'Atkinson Hyperlegible' },
  },
  {
    label: 'Redondeadas',
    fonts: { nunito: 'Nunito', quicksand: 'Quicksand', fredoka: 'Fredoka' },
  },
  {
    label: 'De libro',
    fonts: { fraunces: 'Fraunces', lora: 'Lora', literata: 'Literata', garamond: 'EB Garamond', playfair: 'Playfair Display' },
  },
  {
    label: 'A mano',
    fonts: { caveat: 'Caveat', patrick: 'Patrick Hand', dancing: 'Dancing Script' },
  },
  {
    label: 'De máquina',
    fonts: { elite: 'Special Elite', courier: 'Courier Prime', jetbrains: 'JetBrains Mono' },
  },
] as const;

type KeysOf<T> = T extends unknown ? keyof T : never;
export type FontId = 'original' | KeysOf<(typeof FONT_GROUPS)[number]['fonts']>;

const FONT_IDS: ReadonlySet<string> = new Set(['original', ...FONT_GROUPS.flatMap((g) => Object.keys(g.fonts))]);

/** Parts of the app with a typeface of their own: every section, plus what surrounds them. */
export const FONT_AREAS = {
  notes: 'Notas',
  reminders: 'Recordatorios',
  agenda: 'Agenda',
  shopping: 'Compra',
  label: 'Etiquetas',
  archive: 'Archivo',
  trash: 'Papelera',
  menu: 'Menú y barras',
  settings: 'Ajustes',
  lock: 'Bloqueo',
} as const satisfies Record<Section['kind'] | 'menu' | 'settings' | 'lock', string>;

export type FontArea = keyof typeof FONT_AREAS;
export type FontChoices = Partial<Record<FontArea, FontId>>;
export const AREAS = Object.keys(FONT_AREAS) as FontArea[];

/** An area without a choice, or with one this version doesn't know, keeps the original design. */
export function fontOf(fonts: FontChoices | undefined, area: FontArea): FontId {
  const id = fonts?.[area];
  return id && FONT_IDS.has(id) ? id : 'original';
}

/** The typeface every area shares, or null when they differ. */
export function sharedFont(fonts: FontChoices): FontId | null {
  const first = fontOf(fonts, AREAS[0]!);
  return AREAS.every((a) => fontOf(fonts, a) === first) ? first : null;
}

export function withFont(fonts: FontChoices, area: FontArea | 'all', font: FontId): FontChoices {
  return area === 'all' ? Object.fromEntries(AREAS.map((a) => [a, font])) : { ...fonts, [area]: font };
}

export function useFont(area: FontArea): FontId {
  return useSettings((s) => fontOf(s.fonts, area));
}

/** Downloads the chosen faces ahead of time, so entering a section never shows a fallback first. */
export async function loadChosenFonts(fonts: FontChoices): Promise<void> {
  const ids = new Set(AREAS.map((a) => fontOf(fonts, a)));
  ids.delete('original');
  const probe = document.createElement('span');
  probe.hidden = true;
  document.body.append(probe);
  const families = [...ids].map((id) => {
    probe.dataset.font = id;
    return getComputedStyle(probe).fontFamily;
  });
  probe.remove();
  await Promise.all(families.flatMap((f) => [document.fonts.load(`400 1em ${f}`), document.fonts.load(`700 1em ${f}`)]));
}
