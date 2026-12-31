import sharp from 'sharp';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const FRAME_SIZE = 256;
const FRAME_COUNT = 8;
const WALKING_HEIGHT = 204;
const GROUND_Y = 230;
const INPUT = fileURLToPath(new URL('../../public/sprites/usagi_lady.webp', import.meta.url));
const OUTPUT = fileURLToPath(new URL('../../public/sprites/usagi_lady_walk.webp', import.meta.url));

// The leash and dog are part of the same master illustration. Use a small, grounded
// whole-sprite waddle so the linked pair stays intact across every WebP frame.
const walkPoses = [
  { dx: -3, tilt: -2.4 },
  { dx: -2, tilt: -1.2 },
  { dx: -1, tilt: 0 },
  { dx: 0, tilt: 1.2 },
  { dx: 3, tilt: 2.4 },
  { dx: 2, tilt: 1.2 },
  { dx: 1, tilt: 0 },
  { dx: 0, tilt: -1.2 },
];

const panels = await Promise.all(walkPoses.map(async ({ dx, tilt }, frameIndex) => {
  const rotated = await sharp(INPUT)
    .rotate(tilt, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .resize(224, 224, { fit: 'contain' })
    .png()
    .toBuffer();

  const { data, info } = await sharp(rotated).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let minX = info.width;
  let minY = info.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] <= 32) continue;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  if (maxX < minX || maxY < minY) throw new Error(`Frame ${frameIndex + 1} is empty.`);

  const bounds = { left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
  const targetWidth = Math.round(bounds.width * WALKING_HEIGHT / bounds.height);
  if (targetWidth > FRAME_SIZE - 20) throw new Error(`Frame ${frameIndex + 1} is too wide.`);
  const panel = await sharp(rotated)
    .extract(bounds)
    .resize(targetWidth, WALKING_HEIGHT, { fit: 'fill' })
    .png()
    .toBuffer();

  return {
    input: panel,
    left: frameIndex * FRAME_SIZE + Math.round((FRAME_SIZE - targetWidth) / 2) + dx,
    top: GROUND_Y - WALKING_HEIGHT,
  };
}));

await sharp({
  create: {
    width: FRAME_SIZE * FRAME_COUNT,
    height: FRAME_SIZE,
    channels: 4,
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  },
})
  .composite(panels)
  .webp({ quality: 88, alphaQuality: 100, effort: 6 })
  .toFile(OUTPUT);

const metadata = await sharp(OUTPUT).metadata();
if (metadata.width !== FRAME_SIZE * FRAME_COUNT || metadata.height !== FRAME_SIZE || !metadata.hasAlpha) {
  throw new Error('Usagi Lady walk sheet must be an 8 × 1 transparent 256 px WebP.');
}
console.log(`Built ${metadata.width}×${metadata.height} transparent WebP (${(await stat(OUTPUT)).size} bytes).`);
