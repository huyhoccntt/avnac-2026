import sharp from 'sharp';

// Recompose complete poses from alternate character artwork. Keeping each
// hand and its prop in the same image preserves the grip and occlusion.
export async function rebuildSecondSteps(source: Buffer, frame: number): Promise<Buffer> {
  const angles: Record<number, number> = { 4: -1.2, 5: 0.5, 6: 1.0, 7: -0.6, 8: -1.0 };
  if (!(frame in angles)) throw new Error('Expected frame 4–8');
  const image = `<image width="627" height="627" href="data:image/png;base64,${source.toString('base64')}"/>`;
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1254" height="1254" viewBox="0 0 627 627">
    <g transform="rotate(${angles[frame]} 285 437)">${image}</g>
  </svg>`);
  return sharp(svg).resize(627, 627, { kernel: 'lanczos3' }).png().toBuffer();
}
