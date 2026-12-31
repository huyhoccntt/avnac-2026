import sharp from 'sharp';

// Ease the forward leg down from the hip while moving the shoe as a unit.
export async function lowerFemmeFrame8(source: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const output = Buffer.from(data);
  for (let y = 440; y < info.height; y++) for (let x = 0; x < 300; x++) {
    const side = Math.max(0, Math.min(1, (300 - x) / 22));
    const shift = 7 * Math.max(0, Math.min(1, (y - 440) / 65)) * side;
    const sourceY = Math.round(y - shift);
    const dst = (y * info.width + x) * 4;
    const src = (sourceY * info.width + x) * 4;
    data.copy(output, dst, src, src + 4);
  }
  return sharp(output, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
}
