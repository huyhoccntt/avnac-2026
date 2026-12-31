import sharp from 'sharp';

// Build Up L from Contact R (frame 5). Frame 3 provides the preceding
// passing pose. No pixels from the discarded frame 4 enter this renderer.
export async function rebuildFemmeFrame4(contact: Buffer, passing: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(contact).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const previous = await sharp(passing).ensureAlpha().raw().toBuffer();
  const footCenter = (pixels: Buffer) => {
    let sum = 0, count = 0;
    for (let y = 550; y < 610; y++) for (let x = 130; x < 280; x++) {
      if (pixels[(y * 627 + x) * 4 + 3] > 128) { sum += x; count++; }
    }
    return count ? sum / count : 210;
  };
  const advance = Math.max(12, Math.min(24, (footCenter(previous) - footCenter(data)) * .32));
  const result = Buffer.from(data);
  const smooth = (v: number) => { const t = Math.max(0, Math.min(1, v)); return t*t*(3-2*t); };
  // Move each lower leg and its shoe together. Fade displacement into the
  // thigh above the knee and leave the skirt, bottle and tail untouched.
  for (let y = 465; y < info.height; y++) for (let x = 100; x < 450; x++) {
    const front = 1 - smooth((x - 265) / 40);
    const rear = smooth((x - 265) / 40) * (1 - smooth((x - 420) / 30));
    const weight = smooth((y - 465) / 70);
    const dx = (advance * front - 16 * rear) * weight;
    const dy = (-3 * front + 8 * rear) * weight;
    const sx = x - dx, sy = y - dy;
    const x0 = Math.floor(sx), y0 = Math.floor(sy);
    const fx = sx - x0, fy = sy - y0;
    const dest = (y * 627 + x) * 4;
    let alpha = 0;
    const color = [0, 0, 0];
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const src = ((y0 + j) * 627 + x0 + i) * 4;
      const w = (i ? fx : 1-fx) * (j ? fy : 1-fy) * data[src+3] / 255;
      alpha += w;
      for (let c = 0; c < 3; c++) color[c] += data[src+c] * w;
    }
    for (let c = 0; c < 3; c++) result[dest+c] = alpha ? Math.round(color[c] / alpha) : 0;
    result[dest+3] = Math.round(alpha * 255);
  }
  return sharp(result, { raw: { width: 627, height: 627, channels: 4 } }).png().toBuffer();
}
