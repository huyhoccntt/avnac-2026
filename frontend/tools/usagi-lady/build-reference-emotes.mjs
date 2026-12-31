import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const downloadRoot = 'C:/Users/pttru/Downloads';
const outputRoot = 'public/sprites/usagi-lady';
const sources = [
  ['angry', 'Usagi Lady Angry 1.png'],
  ['angry-rage', 'Usagi Lady Angry 2.png'],
  ['crying', 'Usagi Lady Crying.png'],
  ['shy', 'Usagi Lady Shy.png'],
  ['joy', 'a8b7d522-4686-462e-a8ae-e302abbc5412.webp'],
  ['confident', 'Sexy lady.png'],
];

function isBrightNeutral(data, offset) {
  const red = data[offset];
  const green = data[offset + 1];
  const blue = data[offset + 2];
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  return min >= 195 && max - min <= 58 && (red + green + blue) / 3 >= 215;
}

function removeTinyCutoutNoise(data, width, height) {
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  for (let start = 0; start < width * height; start++) {
    if (visited[start] || data[start * 4 + 3] <= 8) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    visited[start] = 1;
    while (head < tail) {
      const index = queue[head++];
      const x = index % width;
      const y = Math.floor(index / width);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const next = ny * width + nx;
          if (visited[next] || data[next * 4 + 3] <= 8) continue;
          visited[next] = 1;
          queue[tail++] = next;
        }
      }
    }
    if (tail < 8) {
      for (let i = 0; i < tail; i++) data[queue[i] * 4 + 3] = 0;
    }
  }
}

function softenConnectedBackdrop(data, width, height) {
  const total = width * height;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  const enqueue = (index) => {
    if (visited[index]) return;
    const offset = index * 4;
    if (!isBrightNeutral(data, offset)) return;
    visited[index] = 1;
    queue[tail++] = index;
  };

  for (let x = 0; x < width; x++) {
    enqueue(x);
    enqueue((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    enqueue(y * width);
    enqueue(y * width + width - 1);
  }

  while (head < tail) {
    const index = queue[head++];
    const x = index % width;
    const y = Math.floor(index / width);
    if (x > 0) enqueue(index - 1);
    if (x + 1 < width) enqueue(index + 1);
    if (y > 0) enqueue(index - width);
    if (y + 1 < height) enqueue(index + width);
  }

  for (let index = 0; index < total; index++) {
    if (!visited[index]) continue;
    const offset = index * 4;
    const brightness = (data[offset] + data[offset + 1] + data[offset + 2]) / 3;
    data[offset + 3] = Math.min(data[offset + 3], Math.max(0, Math.round((225 - brightness) * 5)));
  }
  removeTinyCutoutNoise(data, width, height);

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let index = 0; index < total; index++) {
    const offset = index * 4;
    if (data[offset + 3] > 8) {
      const x = index % width;
      const y = Math.floor(index / width);
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  if (maxX < minX || maxY < minY) throw new Error('The source sprite became empty during backdrop removal');
  return { left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

fs.mkdirSync(outputRoot, { recursive: true });
for (const [name, filename] of sources) {
  const sourcePath = path.join(downloadRoot, filename);
  if (!fs.existsSync(sourcePath)) throw new Error(`Missing user-provided reference ${sourcePath}`);
  const { data, info } = await sharp(sourcePath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const bbox = softenConnectedBackdrop(data, info.width, info.height);
  const padding = 16;
  const left = Math.max(0, bbox.left - padding);
  const top = Math.max(0, bbox.top - padding);
  const width = Math.min(info.width - left, bbox.width + padding * 2);
  const height = Math.min(info.height - top, bbox.height + padding * 2);
  const output = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .extract({ left, top, width, height })
    .resize(768, 768, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 }, kernel: 'lanczos3' })
    .webp({ quality: 94, alphaQuality: 100, effort: 4 })
    .toFile(path.join(outputRoot, `${name}.webp`));
  console.log(`${name}.webp ${output.width}x${output.height} ${output.size} bytes`);
}
