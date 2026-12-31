import sharp from 'sharp';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildMainNu } from './main-nu/build';
import { rebuildSecondSteps } from './femme-soule/rebuild-second-steps';

const CELL_SIZE = 627;
const OUTPUT_SIZE = 256;
const OUTPUT_BASELINE = 238;
const MAX_WEBP_BYTES = 150_000;

type SourceSequence = {
  source_sheets: string[];
  order_zero_based: [number, number][];
  rebuilt_poses_zero_based?: [number, number][];
};

async function sourceCell(file: string, cell: number): Promise<Buffer> {
  const left = cell % 2 * CELL_SIZE;
  const top = Math.floor(cell / 2) * CELL_SIZE;
  const { data } = await sharp(file)
    .extract({ left, top, width: CELL_SIZE, height: CELL_SIZE })
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const count = CELL_SIZE * CELL_SIZE;
  const alpha = (pixel: number) => data[pixel * 4 + 3];

  // Remove chroma-key pixels and low-alpha matte noise without softening clean outlines.
  for (let pixel = 0; pixel < count; pixel++) {
    const offset = pixel * 4;
    const [r, g, b, a] = data.subarray(offset, offset + 4);
    const neonRed = r > 170 && g < 95 && b < 100 && r > g * 1.7;
    const neonGold = r > 180 && g > 130 && b < 85 && r > b * 2;
    if (a < 32 || neonRed || neonGold) data[offset + 3] = 0;
  }

  // Keep the main connected character and discard tiny detached matte fragments.
  const seen = new Uint8Array(count);
  const queue = new Int32Array(count);
  for (let pixel = 0; pixel < count; pixel++) {
    if (seen[pixel] || alpha(pixel) < 32) continue;
    let head = 0, tail = 0;
    queue[tail++] = pixel;
    seen[pixel] = 1;
    while (head < tail) {
      const current = queue[head++];
      const x = current % CELL_SIZE, y = Math.floor(current / CELL_SIZE);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= CELL_SIZE || ny < 0 || ny >= CELL_SIZE) continue;
        const next = ny * CELL_SIZE + nx;
        if (!seen[next] && alpha(next) >= 32) {
          seen[next] = 1;
          queue[tail++] = next;
        }
      }
    }
    if (tail < 160) for (let i = 0; i < tail; i++) data[queue[i] * 4 + 3] = 0;
  }
  return sharp(data, { raw: { width: CELL_SIZE, height: CELL_SIZE, channels: 4 } }).png().toBuffer();
}

async function registerFrame(source: Buffer, poseKey: string, targetHeadWidth?: number): Promise<Buffer> {
  const resized = await sharp(source)
    .resize(OUTPUT_SIZE, OUTPUT_SIZE, { kernel: 'lanczos3' })
    .png().toBuffer();
  const { data, info } = await sharp(resized).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let headMinX = info.width, headMaxX = -1, groundY = -1;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    if (data[(y * info.width + x) * 4 + 3] < 64) continue;
    if (y < 132) { headMinX = Math.min(headMinX, x); headMaxX = Math.max(headMaxX, x); }
    // The lower centre band contains both shoes and leaves the curled tail out of the baseline.
    if (y > 170 && x >= 38 && x <= 210) groundY = Math.max(groundY, y);
  }
  if (headMaxX < headMinX || groundY < 0) throw new Error(`Could not register Femme Soule pose ${poseKey}`);

  const scale = targetHeadWidth ? targetHeadWidth / (headMaxX - headMinX + 1) : 1;
  const scaledSize = Math.round(OUTPUT_SIZE * scale);
  const scaled = scale === 1 ? resized : await sharp(resized)
    .resize(scaledSize, scaledSize, { kernel: 'lanczos3' }).png().toBuffer();
  const left = Math.round(OUTPUT_SIZE / 2 - ((headMinX + headMaxX) / 2) * scale);
  const top = Math.round(OUTPUT_BASELINE - groundY * scale);
  const registered = scale === 1
    ? await sharp({
      create: {
        width: OUTPUT_SIZE, height: OUTPUT_SIZE, channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    }).composite([{ input: scaled, left, top }]).png().toBuffer()
    : await sharp(Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${OUTPUT_SIZE}" height="${OUTPUT_SIZE}"><image x="${left}" y="${top}" width="${scaledSize}" height="${scaledSize}" href="data:image/png;base64,${scaled.toString('base64')}"/></svg>`,
    )).png().toBuffer();
  return registered;
}

async function registerUpFrame(source: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let top = info.height, bottom = -1, headLeft = info.width, headRight = -1;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    if (data[(y * info.width + x) * 4 + 3] < 64) continue;
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
    if (y < 320) { headLeft = Math.min(headLeft, x); headRight = Math.max(headRight, x); }
  }
  if (bottom <= top || headRight < headLeft) throw new Error('Invalid rebuilt Femme Soule frame');
  // Match the height between adjacent poses while keeping proportions intact.
  const scale = (OUTPUT_BASELINE - 7) / (bottom - top);
  const size = info.width * scale;
  const left = OUTPUT_SIZE / 2 - (headLeft + headRight) / 2 * scale;
  // Map the bottom pixel's centre to the centre of the target row.
  const y = OUTPUT_BASELINE + 0.5 - (bottom + 0.5) * scale;
  const render = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 256 256">
    <image x="${left}" y="${y}" width="${size}" height="${size}" href="data:image/png;base64,${source.toString('base64')}"/>
    </svg>`);
  return sharp(render).resize(OUTPUT_SIZE, OUTPUT_SIZE, { kernel: 'lanczos3' }).png().toBuffer();
}

async function buildFemmeSoule(publicRoot: string) {
  const characterRoot = 'art/walk-cycles/femme_soul';
  const sequence = JSON.parse(await readFile(path.join(characterRoot, 'sequence.json'), 'utf8')) as SourceSequence;
  if (sequence.order_zero_based.length !== 8 || sequence.source_sheets.length !== 3) {
    throw new Error('Femme Soule must provide eight ordered source poses across three sheets');
  }

  const used = new Set<string>();
  const frames: Buffer[] = [];
  for (const [frameIndex, [sheetIndex, cell]] of sequence.order_zero_based.entries()) {
    if (!Number.isInteger(sheetIndex) || sheetIndex < 0 || sheetIndex >= sequence.source_sheets.length ||
        !Number.isInteger(cell) || cell < 0 || cell > 3) {
      throw new Error(`Invalid Femme Soule source pose ${sheetIndex}:${cell}`);
    }
    const sheetName = sequence.source_sheets[sheetIndex];
    if (path.basename(sheetName) !== sheetName || !sheetName.endsWith('.png')) {
      throw new Error(`Invalid Femme Soule source sheet name ${sheetName}`);
    }
    const key = `${sheetIndex}:${cell}`;
    if (used.has(key)) throw new Error(`Femme Soule repeats source pose ${key}`);
    used.add(key);
    if (frameIndex >= 3) {
      const rebuiltPoses = sequence.rebuilt_poses_zero_based;
      if (!rebuiltPoses || rebuiltPoses.length !== 5) throw new Error('Expected five rebuilt Femme Soule poses');
      const [alternateSheet, alternateCell] = rebuiltPoses[frameIndex - 3];
      if (!Number.isInteger(alternateSheet) || alternateSheet < 0 || alternateSheet >= sequence.source_sheets.length ||
          !Number.isInteger(alternateCell) || alternateCell < 0 || alternateCell > 3) {
        throw new Error(`Invalid rebuilt pose ${alternateSheet}:${alternateCell}`);
      }
      const art = await sourceCell(path.join(characterRoot, sequence.source_sheets[alternateSheet]), alternateCell);
      const rebuilt = await rebuildSecondSteps(art, frameIndex + 1);
      frames.push(await registerUpFrame(rebuilt));
    } else {
      frames.push(await registerFrame(await sourceCell(path.join(characterRoot, sheetName), cell), key));
    }
  }

  const sheet = await sharp({
    create: {
      width: OUTPUT_SIZE * 8, height: OUTPUT_SIZE, channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  }).composite(frames.map((input, index) => ({ input, left: index * OUTPUT_SIZE, top: 0 }))).png().toBuffer();

  let quality = 90;
  let webp = await sharp(sheet).webp({ quality, alphaQuality: 100, effort: 6 }).toBuffer();
  while (webp.length >= MAX_WEBP_BYTES && quality > 45) {
    quality -= 5;
    webp = await sharp(sheet).webp({ quality, alphaQuality: 100, effort: 6 }).toBuffer();
  }
  if (webp.length >= MAX_WEBP_BYTES) throw new Error('Femme Soule WebP exceeded the 150 KB target');
  await mkdir(publicRoot, { recursive: true });
  await writeFile(path.join(publicRoot, 'femme_soul_walk.webp'), webp);
  console.log(`femme_soul: ${webp.length} bytes in one eight-frame WebP at quality ${quality}`);
}

async function main() {
  const outputRoot = process.argv[2] ?? 'art/walk-cycles/controlnet/characters';
  const publicRoot = process.argv[3] ?? 'public/sprites';
  const ids = process.argv[4] ? [process.argv[4]] : ['main_nu', 'femme_soul'];
  for (const id of ids) {
    if (id === 'main_nu') await buildMainNu(outputRoot, publicRoot);
    else if (id === 'femme_soul') await buildFemmeSoule(publicRoot);
    else throw new Error(`Unknown character: ${id}`);
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
