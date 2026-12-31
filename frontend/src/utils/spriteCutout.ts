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
  const opaqueCorners: Array<[number, number, number]> = [];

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
    opaqueCorners.push([r, g, b]);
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

  // Detect uniform colored chroma/matte studio background (e.g., solid sage-green matte on combat robot art)
  let useColoredMatte = false;
  let bgR = lightCornerCount > 0 ? sumR / lightCornerCount : 255;
  let bgG = lightCornerCount > 0 ? sumG / lightCornerCount : 255;
  let bgB = lightCornerCount > 0 ? sumB / lightCornerCount : 255;

  if (lightCornerCount < 4 && opaqueCorners.length >= 6) {
    const avgR = opaqueCorners.reduce((acc, c) => acc + c[0], 0) / opaqueCorners.length;
    const avgG = opaqueCorners.reduce((acc, c) => acc + c[1], 0) / opaqueCorners.length;
    const avgB = opaqueCorners.reduce((acc, c) => acc + c[2], 0) / opaqueCorners.length;
    const maxSpread = opaqueCorners.reduce(
      (m, c) => Math.max(m, Math.abs(c[0] - avgR) + Math.abs(c[1] - avgG) + Math.abs(c[2] - avgB)),
      0
    );
    if (maxSpread <= 42) {
      useColoredMatte = true;
      bgR = avgR;
      bgG = avgG;
      bgB = avgB;
    }
  }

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

    const dr = Math.abs(r - bgR);
    const dg = Math.abs(g - bgG);
    const db = Math.abs(b - bgB);
    const dist = dr + dg + db;

    if (useColoredMatte) {
      // Generous tolerance handles JPEG compression noise on chroma green / neutral gray studios
      // while keeping pure white fur (dist > 250 from green) and dark ink (dist > 200) 100% opaque
      return dist <= 88;
    }

    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC - minC;

    // Must be fairly neutral (protects pastel pink hair, light blue highlights, skin blush)
    if (sat > 26) return false;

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

  // Detect open-bottom bust stickers (e.g., white meme hamsters whose black outline touches the bottom
  // edge without a closing line): do NOT flood-fill upward through the open white belly between
  // the leftmost and rightmost dark outline pixels along the bottom edge!
  let bottomSealMinX = -1;
  let bottomSealMaxX = -1;
  if (!useColoredMatte) {
    const scanStartY = Math.max(0, height - 6);
    for (let y = scanStartY; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        if (data[idx + 3] < 128) continue;
        const bright = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
        if (bright < 125) {
          if (bottomSealMinX === -1 || x < bottomSealMinX) bottomSealMinX = x;
          if (x > bottomSealMaxX) bottomSealMaxX = x;
        }
      }
    }
    if (bottomSealMinX !== -1 && bottomSealMaxX - bottomSealMinX < Math.round(width * 0.16)) {
      bottomSealMinX = -1;
      bottomSealMaxX = -1;
    }
  }

  for (let x = 0; x < width; x++) {
    enqueue(x, 0);
    // Only seed bottom edge outside any open-bottom white character bust
    if (bottomSealMinX === -1 || x < bottomSealMinX || x > bottomSealMaxX) {
      enqueue(x, height - 1);
    }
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

  // Clean 1px anti-aliased halo adjacent to removed background while keeping dark outlines crisp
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

      if (useColoredMatte) {
        const dist = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
        if (dist < 145) {
          const nextAlpha = Math.max(0, Math.min(255, Math.round(((dist - 62) / 83) * 255)));
          data[idx + 3] = Math.min(data[idx + 3], nextAlpha);
          // Subtle green/chroma spill neutralization on remaining dark outline edge pixels
          if (bgG > bgR + 30 && g > Math.max(r, b)) {
            data[idx + 1] = Math.round((r + b) * 0.5);
          }
        }
        continue;
      }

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

/**
 * Removes tiny disconnected stray fragments touching the left or right crop border on
 * multi-character sprite sheets (e.g., a neighboring character's hair tip or tail corner).
 */
export function pruneSmallCropEdgeIslands(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  cropLeftX: number,
  cropRightX: number
): void {
  const totalPixels = width * height;
  const labels = new Int32Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  let totalOpaque = 0;

  for (let p = 0; p < totalPixels; p++) {
    if (data[p * 4 + 3] >= 32) totalOpaque += 1;
  }
  if (totalOpaque < 50) return;

  const maxStraySize = Math.floor(totalOpaque * 0.12);
  let nextLabel = 1;

  for (let start = 0; start < totalPixels; start++) {
    if (labels[start] !== 0 || data[start * 4 + 3] < 32) continue;
    const label = nextLabel++;
    let head = 0;
    let tail = 0;
    let touchesSideBorder = false;

    labels[start] = label;
    queue[tail++] = start;

    while (head < tail) {
      const p = queue[head++];
      const px = p % width;
      const py = (p - px) / width;
      if (px <= cropLeftX + 1 || px >= cropRightX - 1) {
        touchesSideBorder = true;
      }

      const tryNeighbor = (np: number) => {
        if (labels[np] !== 0 || data[np * 4 + 3] < 32) return;
        labels[np] = label;
        queue[tail++] = np;
      };

      if (px > 0) tryNeighbor(p - 1);
      if (px < width - 1) tryNeighbor(p + 1);
      if (py > 0) tryNeighbor(p - width);
      if (py < height - 1) tryNeighbor(p + width);
    }

    if (touchesSideBorder && tail <= maxStraySize) {
      for (let i = 0; i < tail; i++) {
        data[queue[i] * 4 + 3] = 0;
      }
    }
  }
}

export interface NormalizedCropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function parseSpriteCropSpec(src: string): {
  baseUrl: string;
  crop: NormalizedCropRect | null;
} {
  const hashIdx = src.indexOf('#crop=');
  if (hashIdx === -1) return { baseUrl: src, crop: null };
  const baseUrl = src.slice(0, hashIdx);
  const parts = src
    .slice(hashIdx + 6)
    .split(',')
    .map((v) => Number(v));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
    return { baseUrl, crop: null };
  }
  const [x, y, w, h] = parts;
  if (w <= 0 || h <= 0) return { baseUrl, crop: null };
  return {
    baseUrl,
    crop: {
      x: Math.max(0, Math.min(1, x)),
      y: Math.max(0, Math.min(1, y)),
      w: Math.max(0.05, Math.min(1, w)),
      h: Math.max(0.05, Math.min(1, h)),
    },
  };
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

  const { baseUrl, crop } = parseSpriteCropSpec(src);

  const promise = (async (): Promise<string> => {
    try {
      let img: HTMLImageElement;
      try {
        img = await loadImageElement(baseUrl);
      } catch {
        img = await loadImageViaFetchBlob(baseUrl);
      }

      const naturalW = img.naturalWidth || 320;
      const naturalH = img.naturalHeight || 320;
      const sx = crop ? Math.round(crop.x * naturalW) : 0;
      const sy = crop ? Math.round(crop.y * naturalH) : 0;
      const sw = crop ? Math.max(4, Math.round(crop.w * naturalW)) : naturalW;
      const sh = crop ? Math.max(4, Math.round(crop.h * naturalH)) : naturalH;

      const maxDim = 360;
      const scale = Math.min(1, maxDim / Math.max(sw, sh));
      const drawW = Math.max(1, Math.round(sw * scale));
      const drawH = Math.max(1, Math.round(sh * scale));

      const width = crop ? Math.max(drawW, drawH) : drawW;
      const height = crop ? Math.max(drawW, drawH) : drawH;

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return baseUrl;

      let cropLeftX = 0;
      let cropRightX = width - 1;

      if (crop) {
        const dx = Math.round((width - drawW) / 2);
        const dy = Math.round((height - drawH) / 2);
        cropLeftX = dx;
        cropRightX = dx + drawW - 1;

        // Draw cropped panel first, then sample its actual top-left backdrop pixel to pad seamlessly
        // (works identically for pure-white sheets AND flat-gray / chroma-green studio art!)
        ctx.drawImage(img, sx, sy, sw, sh, dx, dy, drawW, drawH);
        const cornerPx = ctx.getImageData(
          Math.min(width - 1, dx + 2),
          Math.min(height - 1, dy + 2),
          1,
          1
        ).data;
        const padColor =
          cornerPx[3] >= 24
            ? `rgb(${cornerPx[0]}, ${cornerPx[1]}, ${cornerPx[2]})`
            : '#FFFFFF';
        ctx.fillStyle = padColor;
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, sx, sy, sw, sh, dx, dy, drawW, drawH);
      } else {
        ctx.drawImage(img, 0, 0, width, height);
      }

      const imageData = ctx.getImageData(0, 0, width, height);
      const changed = removeSolidBackgroundFromImageData(imageData.data, width, height);

      if (crop) {
        pruneSmallCropEdgeIslands(imageData.data, width, height, cropLeftX, cropRightX);
      }

      if (!changed && !crop) {
        // Already transparent PNG (or non-white full artwork) — cache original
        cutoutCache.set(src, baseUrl);
        return baseUrl;
      }

      ctx.putImageData(imageData, 0, 0);
      const url = canvas.toDataURL('image/png');
      cutoutCache.set(src, url);
      return url;
    } catch {
      // Never poison pendingCache on transient failure so future attempts can retry cleanly
      pendingCache.delete(src);
      return baseUrl;
    }
  })();

  pendingCache.set(src, promise);
  return promise;
}
