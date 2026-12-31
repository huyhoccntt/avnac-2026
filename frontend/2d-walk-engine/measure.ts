export const heightLimit = 6;
export const groundLimit = 2;

// Alpha is the fourth channel in both Canvas ImageData and Sharp RGBA.
export function measure(data: ArrayLike<number>, count = 8, cell = 256) {
  const width = count * cell;
  if (data.length !== width * cell * 4) throw Error('Kích thước sheet không hợp lệ.');
  const frames = Array.from({ length: count }, (_, i) => {
    let top = cell, bottom = -1;
    for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) {
      if (data[(y * width + i * cell + x) * 4 + 3] <= 64) continue;
      top = Math.min(top, y);
      bottom = y;
    }
    if (bottom < 0) throw Error('Khung trống ' + (i + 1));
    return { top: Math.round(top * 256 / cell), bottom: Math.round(bottom * 256 / cell), height: Math.round((bottom - top + 1) * 256 / cell) };
  });
  return frames.map((frame, i) => {
    const next = frames[(i + 1) % count];
    const delta = next.height - frame.height;
    const ground = next.bottom - frame.bottom;
    const warning = Math.abs(delta) > heightLimit || Math.abs(ground) > groundLimit;
    return { ...frame, delta, ground, warning };
  });
}
