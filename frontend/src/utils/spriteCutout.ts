/**
 * Universal transparent background cutout engine for Anva World character sprites.
 * - Preserves already-transparent PNG sprites without altering their alpha channel.
 * - Automatically samples corner backdrop colors (white, off-white, light neutral) and removes
 *   edge-connected background pixels for ALL current & future characters while keeping white
 *   clothing/gloves/highlights inside dark cel-shaded outlines 100% intact.
 * - Same-origin safe: never attaches `crossOrigin="anonymous"` to same-origin URLs so Cloud Run /
 *   session-authenticated asset requests never fail CORS or taint-cache collisions.
 */
const cutoutCache = new Map<string, string>();
const pendingCache = new Map<string, Promise<string>>();

export function getCachedTransparentSpriteUrl(src: string): string | null {
  return cutoutCache.get(src) ?? null;
}

/**
 * Pure pixel-buffer background remover (unit-testable in Node without DOM Canvas).
 * Mutates `data` in place (RGBA Uint8ClampedArray) and returns true if background pixels were removed.
 */
export function removeSolidBackgroundFromImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number
): boolean {
  if (width < 4 || height < 4 || data.length < width * height * 4) return false;

  // 1. Check 4 corner regions: if the image ALREADY has a transparent border (e.g., native PNG cutout),
  // keep it untouched!
  const sampleCoords = [
    [0, 0],
    [1, 1],
    [width - 1, 0],
    [width - 2, 1],
    [0, height - 1],
    [1, height - 2],
    [width - 1, height - 1],
    [width - 2, height - 2],
  ];
  let transparentCorners = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let lightCornerCount = 0;

  for (const [cx, cy] of sampleCoords) {
    const idx = (cy * width + cx) * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const a = data[idx + 3];
    if (a < 24) {
      transparentCorners += 1;
      continue;
    }
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    // Count neutral bright / light studio backdrops (pure white, off-white, subtle warm/cool gray)
    if (maxC >= 205 && maxC - minC <= 32) {
      sumR += r;
      sumG += g;
      sumB += b;
      lightCornerCount += 1;
    }
  }

  // Already a transparent PNG sprite -> do not re-key
  if (transparentCorners >= 4) return false;

  // Fallback to pure white if corners were mostly bright
  const bgR = lightCornerCount > 0 ? sumR / lightCornerCount : 255;
  const bgG = lightCornerCount > 0 ? sumG / lightCornerCount : 255;
  const bgB = lightCornerCount > 0 ? sumB / lightCornerCount : 255;

  // Guard: if none of the corners look like a light backdrop, still try pure white threshold
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  const isBackdropPixel = (idx: number): boolean => {
    const a = data[idx + 3];
    if (a < 16) return true;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC - minC;

    // Must be fairly neutral (protects pastel pink hair, light blue highlights, skin blush)
    if (sat > 26) return false;

    const dr = Math.abs(r - bgR);
    const dg = Math.abs(g - bgG);
    const db = Math.abs(b - bgB);
    const dist = dr + dg + db;

    // Close to sampled backdrop OR very bright near-white
    return (dist <= 66 && minC >= 208) || (r >= 232 && g >= 232 && b >= 232 && sat <= 20);
  };

  const enqueue = (x: number, y: number) => {
    const p = y * width + x;
    if (visited[p]) return;
    if (!isBackdropPixel(p * 4)) return;
    visited[p] = 1;
    queue[tail++] = p;
  };

  for (let x = 0; x < width; x++) {
    enqueue(x, 0);
    enqueue(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    enqueue(0, y);
    enqueue(width - 1, y);
  }

  let removedCount = 0;
  while (head < tail) {
    const p = queue[head++];
    const px = p % width;
    const py = (p - px) / width;
    data[p * 4 + 3] = 0;
    removedCount += 1;

    if (px > 0) enqueue(px - 1, py);
    if (px < width - 1) enqueue(px + 1, py);
    if (py > 0) enqueue(px, py - 1);
    if (py < height - 1) enqueue(px, py + 1);
  }

  if (removedCount === 0) return false;

  // Clean 1px anti-aliased bright halo adjacent to removed background while keeping dark outlines crisp
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      if (visited[p]) continue;
      const touchesBg =
        visited[p - 1] ||
        visited[p + 1] ||
        visited[p - width] ||
        visited[p + width] ||
        visited[p - width - 1] ||
        visited[p - width + 1] ||
        visited[p + width - 1] ||
        visited[p + width + 1];
      if (!touchesBg) continue;

      const idx = p * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const bright = (r + g + b) / 3;

      if (bright > 205 && maxC - minC <= 28) {
        const nextAlpha = Math.max(0, Math.min(255, Math.round(((250 - bright) / 45) * 255)));
        data[idx + 3] = Math.min(data[idx + 3], nextAlpha);
      }
    }
  }

  return true;
}

function isCrossOriginUrl(src: string): boolean {
  if (typeof window === 'undefined') return false;
  if (src.startsWith('/') || src.startsWith('data:') || src.startsWith('blob:')) return false;
  try {
    return new URL(src, window.location.href).origin !== window.location.origin;
  } catch {
    return false;
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    // Only set crossOrigin for truly external origins; same-origin requests MUST keep cookies/auth intact!
    if (isCrossOriginUrl(src)) {
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load sprite: ${src}`));
    img.src = src;
  });
}

async function loadImageViaFetchBlob(src: string): Promise<HTMLImageElement> {
  const res = await fetch(src, { credentials: 'same-origin' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Blob image decode failed'));
      img.src = blobUrl;
    });
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

export function getTransparentSpriteUrl(src: string): Promise<string> {
  if (!src) return Promise.resolve(src);

  const existing = cutoutCache.get(src);
  if (existing) return Promise.resolve(existing);

  const pending = pendingCache.get(src);
  if (pending) return pending;

  const promise = (async (): Promise<string> => {
    try {
      let img: HTMLImageElement;
      try {
        img = await loadImageElement(src);
      } catch {
        img = await loadImageViaFetchBlob(src);
      }

      const naturalW = img.naturalWidth || 320;
      const naturalH = img.naturalHeight || 320;
      const maxDim = 360;
      const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
      const width = Math.max(1, Math.round(naturalW * scale));
      const height = Math.max(1, Math.round(naturalH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return src;

      ctx.drawImage(img, 0, 0, width, height);
      const imageData = ctx.getImageData(0, 0, width, height);
      const changed = removeSolidBackgroundFromImageData(imageData.data, width, height);

      if (!changed) {
        // Already transparent PNG (or non-white full artwork) — cache original
        cutoutCache.set(src, src);
        return src;
      }

      ctx.putImageData(imageData, 0, 0);
      const url = canvas.toDataURL('image/png');
      cutoutCache.set(src, url);
      return url;
    } catch {
      // Never poison pendingCache on transient failure so future attempts can retry cleanly
      pendingCache.delete(src);
      return src;
    }
  })();

  pendingCache.set(src, promise);
  return promise;
}
