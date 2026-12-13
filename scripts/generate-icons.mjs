// Reproducible favicon / PWA / Apple set from the approved portrait.
// npm run icons — transparent app art, opaque installation backgrounds.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';
const out = new URL('../public/icons/', import.meta.url);
const source = readFileSync(new URL('../src/ui/brand/art/cat.webp', import.meta.url));
mkdirSync(out, { recursive: true });
const png = async (size, fraction = 0.96, opaque = true) => {
  const width = Math.round(size * fraction);
  const cat = await sharp(source).resize({ width, height: width, fit: 'inside' }).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: opaque ? '#F6F2EC' : '#00000000' } })
    .composite([{ input: cat, gravity: 'centre' }]).png().toBuffer();
};
const save = (name, data) => writeFileSync(new URL(name, out), data);
for (const size of [48, 72, 96, 128, 144, 152, 192, 256, 384, 512, 1024]) save(`icon-${size}.png`, await png(size));
// All portrait pixels fit inside the central 80%-diameter safe circle.
for (const size of [192, 512]) save(`icon-maskable-${size}.png`, await png(size, 0.57));
for (const size of [120, 152, 167, 180]) save(size === 180 ? 'apple-touch-icon.png' : `apple-touch-icon-${size}.png`, await png(size, 0.94));
for (const size of [16, 32, 48, 64]) save(`favicon-${size}.png`, await png(size, 1, false));
const embedded = (await png(128, 1, false)).toString('base64');
save('favicon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><image width="128" height="128" href="data:image/png;base64,${embedded}"/></svg>`);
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
save('favicon.ico', Buffer.concat([header, ...entries]));
// Android notification badges require a white silhouette on transparency.
const alpha = await sharp(await png(96, 0.94, false)).extractChannel('alpha').threshold(80).toBuffer();
save('badge-96.png', await sharp({ create: { width: 96, height: 96, channels: 3, background: '#ffffff' } }).joinChannel(alpha).png().toBuffer());
console.log('Generated installation icons, safe maskable variants, favicons and notification badge.');
