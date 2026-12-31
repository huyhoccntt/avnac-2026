import sharp from 'sharp';

// Non-generative 2× resampling. Keep each frame's coordinates and alpha.
const source = 'public/sprites/shizuku_walk.webp';
const output = 'public/sprites/shizuku_walk_2x.webp';
const { width, height } = await sharp(source).metadata();
if (!height || width !== height * 8) throw Error('Expected eight square frames');

const cell = height;
const frames = [];
for (let i = 0; i < 8; i++) {
  const input = await sharp(source)
    .extract({ left: i * cell, top: 0, width: cell, height: cell })
    .resize(cell * 2, cell * 2, { kernel: 'lanczos3' })
    .sharpen({ sigma: 0.65, m1: 0.25, m2: 0.7 })
    .png().toBuffer();
  frames.push({ input, left: i * cell * 2, top: 0 });
}
await sharp({ create: { width: cell * 16, height: cell * 2, channels: 4, background: '#00000000' } })
  .composite(frames).webp({ quality: 98, alphaQuality: 100, effort: 6 }).toFile(output);
console.log(output);
