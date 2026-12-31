import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { removeSolidBackgroundFromImageData } from '../../src/utils/spriteCutout';

// Usage: npx tsx tools/tomato-boy/build-emojis.ts <thumbs-up> <crying> <sassy> <flex> <drooling>
// The source drawings stay local. Only the transparent WebP exports are added to the app.
const OUTPUT_DIR = 'public/sprites';
const OUTPUT_SIZE = 256;
const entries = [
  { name: 'tomato_boy_thumbs_up.webp', input: process.argv[2] },
  { name: 'tomato_boy_crying.webp', input: process.argv[3] },
  { name: 'tomato_boy_sassy.webp', input: process.argv[4] },
  { name: 'tomato_boy_flex.webp', input: process.argv[5] },
  { name: 'tomato_boy_drooling.webp', input: process.argv[6], cropTop: 42 },
];

async function main() {
  if (entries.some((entry) => !entry.input)) {
    throw new Error('Provide five source paths in order: thumbs-up, crying, sassy, flex, drooling.');
  }

  await mkdir(OUTPUT_DIR, { recursive: true });
  for (const entry of entries) {
    const source = sharp(entry.input!).ensureAlpha();
    const metadata = await source.metadata();
    const cropTop = entry.cropTop ?? 0;
    const sourceHeight = metadata.height ?? 0;
    const sourceWidth = metadata.width ?? 0;
    const { data, info } = await source
      .extract({ left: 0, top: cropTop, width: sourceWidth, height: sourceHeight - cropTop })
      .raw()
      .toBuffer({ resolveWithObject: true });
    const pixels = new Uint8ClampedArray(data);
    if (!removeSolidBackgroundFromImageData(pixels, info.width, info.height)) {
      throw new Error(`Could not remove the white background from ${entry.input}`);
    }

    let left = info.width;
    let top = info.height;
    let right = -1;
    let bottom = -1;
    for (let y = 0; y < info.height; y++) {
      for (let x = 0; x < info.width; x++) {
        if (pixels[(y * info.width + x) * 4 + 3] < 24) continue;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
    if (right < left || bottom < top) throw new Error(`No artwork remained in ${entry.input}`);

    const padding = 3;
    left = Math.max(0, left - padding);
    top = Math.max(0, top - padding);
    right = Math.min(info.width - 1, right + padding);
    bottom = Math.min(info.height - 1, bottom + padding);
    const cropWidth = right - left + 1;
    const cropHeight = bottom - top + 1;
    const sourceBuffer = Buffer.from(pixels);
    const output = await sharp(sourceBuffer, {
      raw: { width: info.width, height: info.height, channels: 4 },
    })
      .extract({ left, top, width: cropWidth, height: cropHeight })
      .resize(240, 240, { fit: 'inside', kernel: 'lanczos3' })
      .extend({
        top: 8,
        bottom: 8,
        left: 8,
        right: 8,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .resize(OUTPUT_SIZE, OUTPUT_SIZE, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: 93, alphaQuality: 100, effort: 6 })
      .toBuffer();
    const destination = path.join(OUTPUT_DIR, entry.name);
    await writeFile(destination, output);
    console.log(`${destination} ${output.byteLength} bytes`);
  }
}

await main();
