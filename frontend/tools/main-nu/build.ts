import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { mainNuGuide } from './motion';
import { illustrator } from './render';
import { originalAngryWebp, originalIdleWebp } from './source';


async function sheet(frames: Buffer[], size: number) {
  const cells = await Promise.all(frames.map(frame =>
    sharp(frame).resize(size, size, { kernel: 'lanczos3' }).png().toBuffer()));
  const png = await sharp({create: {
    width: 8 * size, height: size, channels: 4, background: '#00000000',
  }}).composite(cells.map((input, i) => ({input, top: 0, left: i * size}))).png().toBuffer();
  for (let quality = 96; quality >= 80; quality -= 2) {
    const bytes = await sharp(png).webp({ quality, alphaQuality: 100, effort: 6, smartSubsample: true }).toBuffer();
    if (size > 256 || bytes.length < 150_000) return bytes;
  }
  throw new Error('Main Nữ walk sheet exceeds 150 KB');
}

export async function buildMainNu(outputRoot: string, publicRoot: string) {
  const out = path.join(outputRoot, 'main_nu');
  const guide = await mainNuGuide();
  const draw = await illustrator(guide);
  const frames: Buffer[] = [];
  for (const i of guide.frames.keys()) frames.push(await draw(i).png().toBuffer());
  const small = await sheet(frames, 256);
  const baseFile = path.join(publicRoot, 'main_nu_walk.webp');
  guide.referenceSheet = baseFile.split(path.sep).join('/');
  const poseFile = path.join(out, 'poses.json');

  await mkdir(out, {recursive: true});
  await mkdir(publicRoot, {recursive: true});
  await writeFile(baseFile, small);
  await writeFile(path.join(publicRoot, 'main_nu_idle.webp'), await originalIdleWebp());
  await writeFile(path.join(publicRoot, 'main_nu_angry.webp'), await originalAngryWebp());
  await writeFile(poseFile, JSON.stringify(guide, null, 2) + '\n');
  console.log(`Main Nữ: ${small.length} bytes in one eight-frame WebP`);
}
