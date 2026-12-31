import sharp, { type OverlayOptions } from 'sharp';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { removeSolidBackgroundFromImageData } from '../src/utils/spriteCutout';

// Build the runtime sheet from the reviewed per-character source map.
const characterRoot = 'art/walk-cycles/tieu_dat';
const output = 'public/sprites/tieu_dat_walk.webp';
const cell = 256;
const sourceCellSize = 627;
const idleReference = 'src/assets/images/tieu_dat_iris_chibi_1798401403885.jpg';

type Sequence = {
  source_sheets: string[];
  order_zero_based: [number, number][];
};

type Pose = {
  pixels: Buffer; width: number; height: number;
  bounds: { left: number; top: number; width: number; height: number };
  headX: number; headWidth: number;
};

async function getIdleRegistration() {
  const { data, info } = await sharp(idleReference).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const pixels = new Uint8ClampedArray(data);
  if (!removeSolidBackgroundFromImageData(pixels, info.width, info.height)) {
    throw new Error('Could not derive Tiêu Dật idle sprite bounds');
  }
  let top = info.height, bottom = -1;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    if (pixels[(y * info.width + x) * 4 + 3] <= 32) continue;
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  if (bottom < top) throw new Error('Tiêu Dật idle sprite is empty after cutout');
  return {
    targetHeight: (bottom - top + 1) * cell / info.height,
    baseline: Math.round((bottom + 1) * cell / info.height),
  };
}

async function readPose(index: number, file: string, grid = 2): Promise<Pose> {
  const col = index % grid;
  const row = Math.floor(index / grid);
  const left = col * sourceCellSize;
  const top = row * sourceCellSize;
  const w = sourceCellSize;
  const h = sourceCellSize;
  const pixels = await sharp(file).extract({ left, top, width: w, height: h })
    .ensureAlpha().raw().toBuffer();

  // Remove isolated matte specks while retaining the antialiased character.
  const seen = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  const components: number[][] = [];
  for (let p = 0; p < seen.length; p++) {
    if (seen[p] || pixels[p * 4 + 3] < 16) continue;
    let start = 0, end = 0;
    const component: number[] = [];
    queue[end++] = p;
    seen[p] = 1;
    while (start < end) {
      const current = queue[start++];
      component.push(current);
      const x = current % w, y = Math.floor(current / w);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
        const next = ny * w + nx;
        if (!seen[next] && pixels[next * 4 + 3] >= 16) {
          seen[next] = 1;
          queue[end++] = next;
        }
      }
    }
    components.push(component);
  }
  const largest = Math.max(...components.map(c => c.length));
  for (const component of components) {
    if (component.length < Math.max(64, largest * 0.001)) {
      for (const p of component) pixels[p * 4 + 3] = 0;
    }
  }
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (pixels[(y * w + x) * 4 + 3] < 32) continue;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  if (x1 < x0) throw new Error(`Empty reference cell ${index + 1}`);
  const headBottom = y0 + Math.floor((y1 - y0) * 0.35);
  let hx0 = w, hx1 = -1;
  for (let y = y0; y <= headBottom; y++) for (let x = 0; x < w; x++) {
    if (pixels[(y * w + x) * 4 + 3] >= 64) { hx0 = Math.min(hx0, x); hx1 = Math.max(hx1, x); }
  }
  return { pixels, width: w, height: h, headX: (hx0 + hx1) / 2, headWidth: hx1 - hx0 + 1,
    bounds: { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 } };
}

async function main() {
  const idle = await getIdleRegistration();
  const sequence = JSON.parse(await readFile(path.join(characterRoot, 'sequence.json'), 'utf8')) as Sequence;
  if (sequence.order_zero_based.length !== 8 || sequence.source_sheets.length === 0) {
    throw new Error('Tiêu Dật sequence must define eight poses and at least one source sheet');
  }
  const used = new Set<string>();
  const poses = await Promise.all(sequence.order_zero_based.map(async ([sheetIndex, poseIndex]) => {
    const filename = sequence.source_sheets[sheetIndex];
    if (!Number.isInteger(sheetIndex) || sheetIndex < 0 || !filename || path.basename(filename) !== filename || !filename.endsWith('.png')) {
      throw new Error(`Invalid Tiêu Dật source sheet index ${sheetIndex}`);
    }
    if (!Number.isInteger(poseIndex) || poseIndex < 0 || poseIndex > 3) {
      throw new Error(`Invalid Tiêu Dật pose index ${poseIndex}`);
    }
    const key = `${sheetIndex}:${poseIndex}`;
    if (used.has(key)) throw new Error(`Tiêu Dật repeats source pose ${key}`);
    used.add(key);
    const file = path.join(characterRoot, filename);
    const meta = await sharp(file).metadata();
    if (meta.width !== sourceCellSize * 2 || meta.height !== sourceCellSize * 2 || !meta.hasAlpha) {
      throw new Error(`Tiêu Dật source ${filename} must be a transparent 2×2 sheet of ${sourceCellSize}px cells`);
    }
    return readPose(poseIndex, file);
  }));
  const maxHeight = Math.max(...poses.map(p => p.bounds.height));
  const maxRadius = Math.max(...poses.map(p => Math.max(
    p.headX - p.bounds.left, p.bounds.left + p.bounds.width - p.headX,
  )));
  // A shared scale, head-centre anchor and foot baseline keep the poses registered.
  const scale = idle.targetHeight / maxHeight;
  if (maxRadius * scale > cell / 2 - 8) {
    throw new Error('Tiêu Dật walk pose would overflow its cell at idle-matched scale');
  }
  const composites: OverlayOptions[] = [];
  for (const [i, pose] of poses.entries()) {
    const b = pose.bounds;
    const width = Math.round(b.width * scale), height = Math.round(b.height * scale);
    const image = await sharp(pose.pixels, { raw: { width: pose.width, height: pose.height, channels: 4 } })
      .extract(b).resize(width, height, { kernel: 'lanczos3' }).png().toBuffer();
    const x = Math.round(cell / 2 + (b.left - pose.headX) * scale);
    const y = idle.baseline - height;
    if (x < 0 || x + width > cell || y < 0) throw new Error(`Pose ${i + 1} exceeds cell`);
    composites.push({ input: image, left: i * cell + x, top: y });
  }
  const sheet = await sharp({ create: { width: cell * 8, height: cell, channels: 4,
    background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(composites).png().toBuffer();
  let webp: Buffer | undefined;
  let quality = 90;
  for (; quality >= 45; quality -= 5) {
    webp = await sharp(sheet).webp({ quality, alphaQuality: 100, effort: 6 }).toBuffer();
    if (webp.length < 150_000) break;
  }
  if (!webp || webp.length >= 150_000) throw new Error('Could not meet the 150 KB limit');
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, webp);
  console.log(`${output} ${cell * 8}×${cell}, ${webp.length} bytes, quality ${quality}`);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
