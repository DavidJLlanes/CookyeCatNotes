import type { GlyphName } from './glyphs';

/**
 * Hand-painted brass-and-leather notebook icons for the menu sections.
 * Each one ships at 40/80/120 px (1x/2x/3x for the 34–40 px slots) in AVIF,
 * with a WebP fallback for browsers without AVIF. Both keep the alpha, so the
 * rounded brass frame sits cleanly on the light and the dark theme.
 */
const files = import.meta.glob<string>('../../assets/menu-icons/*.{avif,webp}', {
  eager: true,
  query: '?no-inline',
  import: 'default',
});

export const ART_SIZES = [40, 80, 120] as const;

export interface ArtSources {
  avif: string;
  webp: string;
  /** Smallest WebP, for the <img> fallback src. */
  src: string;
}

const ART_NAMES = ['note', 'bell', 'calendar', 'basket', 'edit', 'archive', 'trash', 'settings'] as const;
type ArtName = (typeof ART_NAMES)[number];

function srcset(name: ArtName, ext: 'avif' | 'webp'): string {
  return ART_SIZES.map((px) => `${files[`../../assets/menu-icons/${name}-${px}.${ext}`]} ${px}w`).join(', ');
}

const art = Object.fromEntries(
  ART_NAMES.map((n) => [
    n,
    { avif: srcset(n, 'avif'), webp: srcset(n, 'webp'), src: files[`../../assets/menu-icons/${n}-40.webp`]! },
  ]),
) as Record<ArtName, ArtSources>;

export function artFor(name: GlyphName): ArtSources | undefined {
  return (art as Partial<Record<GlyphName, ArtSources>>)[name];
}
