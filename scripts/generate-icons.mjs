// Renders the PWA / favicon icon set from src/ui/brand/cookie-cat.svg.
// Usage: npm run icons
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const root = new URL('..', import.meta.url);
const out = new URL('public/icons/', root);
mkdirSync(out, { recursive: true });

const cat = readFileSync(new URL('src/ui/brand/cookie-cat.svg', root), 'utf8');
const inner = cat.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');

const background = (rounded) => `
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFF4E4"/>
      <stop offset="1" stop-color="#FFD9B0"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.38" r="0.6">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.9"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="512" height="512" rx="${rounded ? 112 : 0}" fill="url(#bg)"/>
  <rect width="512" height="512" rx="${rounded ? 112 : 0}" fill="url(#glow)"/>`;

const icon = ({ rounded, scale }) => {
  const offset = (512 - 512 * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${background(rounded)}
    <g transform="translate(${offset} ${offset + 10 * scale}) scale(${scale})">${inner}</g></svg>`;
};

const render = (svg, size, file) => {
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();
  writeFileSync(new URL(file, out), png);
  console.log('✓', file);
};

render(icon({ rounded: true, scale: 0.86 }), 192, 'icon-192.png');
render(icon({ rounded: true, scale: 0.86 }), 512, 'icon-512.png');
render(icon({ rounded: false, scale: 0.64 }), 512, 'icon-maskable-512.png');
render(icon({ rounded: false, scale: 0.8 }), 180, 'apple-touch-icon.png');
render(icon({ rounded: true, scale: 0.9 }), 64, 'favicon-64.png');

// Monochrome silhouette for the Android status-bar badge.
const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <g fill="#fff" stroke="#fff" stroke-width="34" stroke-linejoin="round">
    <path d="M100 222 L122 128 L204 168 Z"/><path d="M412 222 L390 128 L308 168 Z"/><ellipse cx="256" cy="290" rx="170" ry="148"/>
  </g></svg>`;
render(badge, 96, 'badge-96.png');

// Same art, plus a soft halo that only shows on dark browser chrome.
const halo = `$&\n  ${'<style>.halo{display:none}@media (prefers-color-scheme: dark){.halo{display:inline}}</style>'}\n  <circle class="halo" cx="256" cy="280" r="236" fill="#FFE2B0" fill-opacity="0.16"/>`;
writeFileSync(new URL('favicon.svg', out), cat.replace(/<svg[^>]*>/, halo));
console.log('✓ favicon.svg');
