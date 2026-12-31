const spriteTopCache = new Map<string, Promise<number>>();

/** Returns the highest visible alpha pixel in a square avatar's display coordinates. */
export function getSpriteVisualTopPx(src: string, frameCount = 1, displaySize = 112): Promise<number> {
  const key = `${src}|${frameCount}|${displaySize}`;
  const cached = spriteTopCache.get(key);
  if (cached) return cached;

  const result = new Promise<number>((resolve) => {
    const image = new Image();
    image.onload = () => {
      try {
        const sampleCell = 64;
        const count = Math.max(1, frameCount);
        const canvas = document.createElement('canvas');
        canvas.width = sampleCell * count;
        canvas.height = sampleCell;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) return resolve(0);
        context.clearRect(0, 0, canvas.width, canvas.height);

        if (count > 1 && image.naturalWidth / image.naturalHeight === count) {
          context.drawImage(image, 0, 0, canvas.width, sampleCell);
        } else {
          const scale = Math.min(sampleCell / image.naturalWidth, sampleCell / image.naturalHeight);
          const width = image.naturalWidth * scale;
          const height = image.naturalHeight * scale;
          context.drawImage(image, 0, (sampleCell - height) / 2, width, height);
        }

        const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
        let top = sampleCell;
        for (let y = 0; y < sampleCell && top === sampleCell; y++) {
          for (let x = 0; x < canvas.width; x++) {
            if (data[(y * canvas.width + x) * 4 + 3] > 12) {
              top = y;
              break;
            }
          }
        }
        resolve(top === sampleCell ? 0 : (top * displaySize) / sampleCell);
      } catch {
        resolve(0);
      }
    };
    image.onerror = () => resolve(0);
    image.src = src;
    if (image.complete) image.onload?.(new Event('load'));
  });
  spriteTopCache.set(key, result);
  return result;
}

export async function getHighestSpriteVisualTopPx(
  sources: readonly string[],
  displaySize = 112,
): Promise<number> {
  const tops = await Promise.all(sources.map((src) => getSpriteVisualTopPx(src, 1, displaySize)));
  return tops.length ? Math.min(...tops) : 0;
}
