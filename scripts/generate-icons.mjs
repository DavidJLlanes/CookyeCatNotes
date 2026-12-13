// Reproducible mascot art + favicon / PWA / Apple set from the approved portrait.
// npm run icons — transparent app art (AVIF/WebP), opaque installation backgrounds (PNG).
//
// Sources (scripts/art, never bundled):
//   cat.webp         lossless portrait on transparency, same 1.094:1 template as the
//                    mascot's SVG (eyes at 176/337 × 272 in its 512 viewBox).
//   eyes-*.webp      closed-eye patches (1024-wide template, crop x224 y392) used by the
//                    blink/sleep/happy overlays.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';
const art = (name) => new URL(`./art/${name}`, import.meta.url);
const out = new URL('../public/icons/', import.meta.url);
const brand = new URL('../src/ui/brand/art/', import.meta.url);
const source = readFileSync(art('cat.webp'));
mkdirSync(out, { recursive: true });
mkdirSync(brand, { recursive: true });
const save = (dir, name, data) => writeFileSync(new URL(name, dir), data);

// ── In-app art ─────────────────────────────────────────────────────────────
// Mascot (SVG <image>, up to 132 CSS px → 512 px covers 3x screens). WebP keeps alpha everywhere.
const webp = { quality: 88, alphaQuality: 100, effort: 6, smartSubsample: true };
const avif = { quality: 62, effort: 9, chromaSubsampling: '4:4:4' };
const template = await sharp(source).resize(1024, 936).png().toBuffer();
save(brand, 'cat.webp', await sharp(template).resize(512, 468).webp(webp).toBuffer());
// Closed eyes: only the band the eyelid mask can reveal (viewBox x112–400, y218–326).
const lens = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="576" height="216"><filter id="b"><feGaussianBlur stdDeviation="6"/></filter><g filter="url(#b)"><ellipse cx="128" cy="108" rx="96" ry="80"/><ellipse cx="450" cy="108" rx="96" ry="80"/></g></svg>`);
const band = await sharp(template).extract({ left: 224, top: 392, width: 576, height: 216 }).png().toBuffer();
for (const mood of ['sleep', 'happy']) {
  const eyes = await sharp(readFileSync(art(`eyes-${mood}.webp`))).composite([{ input: lens, blend: 'dest-in' }]).png().toBuffer();
  const merged = await sharp(band).composite([{ input: eyes }]).png().toBuffer();
  save(brand, `cat-${mood}.webp`, await sharp(merged).resize(288, 108).webp(webp).toBuffer());
}
// Logo (36–38 CSS px): 1x/2x/3x in AVIF with WebP fallback, like the menu icons.
for (const px of [40, 80, 120]) {
  const img = sharp(template).resize({ width: px });
  save(brand, `logo-${px}.avif`, await img.clone().avif(avif).toBuffer());
  save(brand, `logo-${px}.webp`, await img.clone().webp(webp).toBuffer());
}

// ── Installation icons ─────────────────────────────────────────────────────
const png = async (size, fraction = 0.96, opaque = true) => {
  const width = Math.round(size * fraction);
  const cat = await sharp(source).resize({ width, height: width, fit: 'inside' }).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: opaque ? '#F6F2EC' : '#00000000' } })
    .composite([{ input: cat, gravity: 'centre' }]).png({ compressionLevel: 9, effort: 10 }).toBuffer();
};
const icon = (name, data) => save(out, name, data);
// Cream paper of the app (--bg / theme-color): iOS and most launchers show no transparency.
for (const size of [48, 72, 96, 128, 144, 152, 192, 256, 384, 512, 1024]) icon(`icon-${size}.png`, await png(size, 0.9));
// All portrait pixels fit inside the central 80%-diameter safe circle.
for (const size of [48, 72, 96, 128, 192, 384, 512]) icon(`icon-maskable-${size}.png`, await png(size, 0.62));
// Android 13+ themed icons (purpose "monochrome"): the silhouette, tinted by the launcher.
const silhouette = async (size, fraction) => {
  const mask = await sharp(await png(size, fraction, false)).extractChannel('alpha').threshold(80).toBuffer();
  return sharp({ create: { width: size, height: size, channels: 3, background: '#ffffff' } }).joinChannel(mask).png({ compressionLevel: 9 }).toBuffer();
};
for (const size of [192, 512]) icon(`icon-monochrome-${size}.png`, await silhouette(size, 0.62));
// iOS rounds ~22% of the corners: keep the ear tips clear of them.
for (const size of [120, 152, 167, 180]) icon(size === 180 ? 'apple-touch-icon.png' : `apple-touch-icon-${size}.png`, await png(size, 0.88));
for (const size of [16, 32, 48, 64]) icon(`favicon-${size}.png`, await png(size, 1, false));
const embedded = (await sharp(await png(96, 1, false)).webp({ ...webp, quality: 90 }).toBuffer()).toString('base64');
icon('favicon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><image width="96" height="96" href="data:image/webp;base64,${embedded}"/></svg>`);
// Modern ICO containers accept lossless PNG entries.
const sizes = [16, 32, 48];
const entries = await Promise.all(sizes.map(size => png(size, 1, false)));
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
entries.forEach((data, i) => {
  const pos = 6 + i * 16;
  header[pos] = sizes[i]; header[pos + 1] = sizes[i];
  header.writeUInt16LE(1, pos + 4); header.writeUInt16LE(32, pos + 6);
  header.writeUInt32LE(data.length, pos + 8); header.writeUInt32LE(offset, pos + 12);
  offset += data.length;
});
icon('favicon.ico', Buffer.concat([header, ...entries]));
// Android notification badges require a white silhouette on transparency.
icon('badge-96.png', await silhouette(96, 0.94));
// iOS launch screens (apple-touch-startup-image): one per device, light and dark paper.
// Listed in index.html by scripts/splash-devices.json; kept out of the offline precache.
const splashDir = new URL('../public/splash/', import.meta.url);
mkdirSync(splashDir, { recursive: true });
const devices = JSON.parse(readFileSync(new URL('./splash-devices.json', import.meta.url), 'utf8'));
for (const [w, h, dpr] of devices) {
  const [pw, ph] = [w * dpr, h * dpr];
  const width = Math.round(Math.min(w, 400) * 0.42 * dpr);
  const cat = await sharp(source).resize({ width }).png().toBuffer();
  for (const [theme, background] of [['light', '#F6F2EC'], ['dark', '#14110F']])
    save(splashDir, `splash-${pw}x${ph}-${theme}.png`, await sharp({ create: { width: pw, height: ph, channels: 3, background } })
      .composite([{ input: cat, gravity: 'centre' }]).png({ compressionLevel: 9, palette: true, quality: 90, effort: 10, dither: 0.6 }).toBuffer());
}
console.log('Generated mascot art, logo set, installation icons, maskable variants, favicons and notification badge.');
