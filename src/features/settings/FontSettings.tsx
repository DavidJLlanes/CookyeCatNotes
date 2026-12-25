import { useState } from 'react';
import { useUi } from '@/features/shell/uiStore';
import { feedback } from '@/features/sound/feedback';
import {
  AREAS,
  FONT_AREAS,
  FONT_GROUPS,
  fontOf,
  sharedFont,
  withFont,
  type FontArea,
  type FontId,
} from '@/features/theme/fonts';
import { useSettings } from './settingsStore';
import styles from './FontSettings.module.css';

/**
 * Ajustes › Tipografía: pick a part of the app, then its typeface. Everything
 * is written in the typeface it stands for: each name in its own, and each
 * part in the one it has now.
 */
export function FontSettings() {
  const fonts = useSettings((s) => s.fonts);
  // Starts on the section behind the dialog, where the change shows at once.
  const [area, setArea] = useState<FontArea | 'all'>(() => useUi.getState().section.kind);
  const current = area === 'all' ? sharedFont(fonts) : fontOf(fonts, area);

  const choose = (font: FontId): void => {
    feedback('pick');
    useSettings.getState().set('fonts', withFont(fonts, area, font));
  };

  const option = (id: FontId, name: string) => (
    <button
      key={id}
      type="button"
      role="radio"
      aria-checked={current === id}
      className={styles.font}
      data-font={id}
      onClick={() => choose(id)}
    >
      {name}
    </button>
  );

  return (
    <div className={styles.wrap}>
      <div className={styles.areas} role="group" aria-label="Sección">
        {(['all', ...AREAS] as const).map((a) => (
          <button
            key={a}
            type="button"
            aria-pressed={area === a}
            className={styles.area}
            data-font={a === 'all' ? (sharedFont(fonts) ?? 'original') : fontOf(fonts, a)}
            onClick={() => (feedback('tap'), setArea(a))}
          >
            {a === 'all' ? 'Toda la web' : FONT_AREAS[a]}
          </button>
        ))}
      </div>
      <div
        className={styles.fonts}
        role="radiogroup"
        aria-label={`Tipografía de ${area === 'all' ? 'toda la web' : FONT_AREAS[area]}`}
      >
        {option('original', 'Original')}
        {FONT_GROUPS.map((g) => (
          <div key={g.label} className={styles.family} role="group" aria-label={g.label}>
            <span className={styles.familyName} aria-hidden="true">
              {g.label}
            </span>
            {Object.entries(g.fonts).map(([id, name]) => option(id as FontId, name))}
          </div>
        ))}
      </div>
    </div>
  );
}
