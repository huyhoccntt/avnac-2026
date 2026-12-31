import sharp from 'sharp';
import { writeFile } from 'node:fs/promises';

// The native animation retains the keyed video resolution.
const source = 'public/sprites/shizuku_walk_animated.webp';
const meta = await sharp(source, { animated: true }).metadata();
const pageHeight = meta.pageHeight;
if (!pageHeight || meta.pages !== 34) throw Error('Expected 34 source frames');
const sheet = await sharp(source, { animated: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
// Remove residual green on antialiased edges while retaining teal shoes.
for (let p = 0; p < sheet.data.length; p += 4) {
  const r = sheet.data[p], g = sheet.data[p+1], b = sheet.data[p+2];
  const green = g - Math.max(r, b);
  if (green > 12) {
    sheet.data[p+3] = Math.round(sheet.data[p+3] * Math.max(0, 1 - (green-12)/35));
    sheet.data[p+1] = Math.min(g, Math.max(r,b)+8);
  }
}
const cells = [];
for (let i = 0; i < 8; i++) {
  const frame = Math.round(i * meta.pages / 8);
  const raw = await sharp(sheet.data, { raw: { width: sheet.info.width, height: sheet.info.height, channels: 4 } })
    .extract({ left: 0, top: frame * pageHeight, width: meta.width, height: pageHeight }).png().toBuffer();
  const resized = await sharp(raw).resize({ height: 488, kernel: 'lanczos3' })
    .sharpen({ sigma: 0.65, m1: 0.5, m2: 1.1 }).png().toBuffer();
  const { width, height } = await sharp(resized).metadata();
  cells.push({ input: resized, left: i * 512 + Math.round((512 - width) / 2), top: 496 - height });
}
const bytes = await sharp({ create: { width: 4096, height: 512, channels: 4, background: '#00000000' } })
  .composite(cells).webp({ quality: 97, alphaQuality: 100, effort: 6 }).toBuffer();
await writeFile('public/sprites/shizuku_walk.webp', bytes);
console.log('8 frames, 512 px:', bytes.length, 'bytes');
