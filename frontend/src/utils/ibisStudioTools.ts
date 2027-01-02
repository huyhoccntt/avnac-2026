// Pure math & pixel utilities inspired by ibisPaint X for Anva Studio & Anva Mobile Studio.

export type StudioUiMode = 'pc' | 'mobile';
export type StabilizerMode = 'smooth' | 'string';
export type ProRulerKind = 'none' | 'straight' | 'circle' | 'radial';

export interface TouchPoint2D {
  x: number;
  y: number;
}

export interface ProRulerState {
  kind: ProRulerKind;
  cx: number;
  cy: number;
  angleDeg: number; // straight ruler angle in degrees
  radiusX: number; // circle/ellipse horizontal radius
  radiusY: number; // circle/ellipse vertical radius
  locked: boolean; // when true, ruler handles are hidden/locked against accidental drag
}

export function detectRecommendedStudioUiMode(
  viewportWidth: number,
  hasCoarsePointer: boolean
): StudioUiMode {
  return viewportWidth <= 1024 || hasCoarsePointer ? 'mobile' : 'pc';
}

// ---------- Pull-String Stabilizer (ibisPaint / Lazy Nezumi) ----------

export function applyPullStringStabilizer(
  anchor: TouchPoint2D,
  target: TouchPoint2D,
  stringRadiusPx: number
): { x: number; y: number; moved: boolean } {
  if (!Number.isFinite(stringRadiusPx) || stringRadiusPx <= 0.5) {
    return { x: target.x, y: target.y, moved: true };
  }
  const dx = target.x - anchor.x;
  const dy = target.y - anchor.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= stringRadiusPx || dist < 1e-6) {
    return { x: anchor.x, y: anchor.y, moved: false };
  }
  const advance = dist - stringRadiusPx;
  const inv = advance / dist;
  return {
    x: anchor.x + dx * inv,
    y: anchor.y + dy * inv,
    moved: true,
  };
}

// ---------- Magnetic Rulers (Straight / Circle-Ellipse / Radial Focus) ----------

export function createDefaultRuler(
  kind: ProRulerKind,
  canvasWidth: number,
  canvasHeight: number
): ProRulerState {
  const cx = Math.round(canvasWidth * 0.5);
  const cy = Math.round(canvasHeight * 0.5);
  const baseRadius = Math.max(40, Math.round(Math.min(canvasWidth, canvasHeight) * 0.24));
  return {
    kind,
    cx,
    cy,
    angleDeg: 0,
    radiusX: baseRadius,
    radiusY: baseRadius,
    locked: false,
  };
}

export function snapPointToRuler(
  pt: TouchPoint2D,
  ruler: ProRulerState,
  strokeOrigin?: TouchPoint2D | null
): TouchPoint2D {
  if (ruler.kind === 'none') {
    return pt;
  }

  if (ruler.kind === 'straight') {
    const rad = (ruler.angleDeg * Math.PI) / 180;
    const ux = Math.cos(rad);
    const uy = Math.sin(rad);
    const vx = pt.x - ruler.cx;
    const vy = pt.y - ruler.cy;
    const proj = vx * ux + vy * uy;
    return {
      x: ruler.cx + proj * ux,
      y: ruler.cy + proj * uy,
    };
  }

  if (ruler.kind === 'circle') {
    const rx = Math.max(4, ruler.radiusX);
    const ry = Math.max(4, ruler.radiusY);
    const nx = (pt.x - ruler.cx) / rx;
    const ny = (pt.y - ruler.cy) / ry;
    if (Math.hypot(nx, ny) < 1e-6) {
      return { x: ruler.cx + rx, y: ruler.cy };
    }
    const theta = Math.atan2(ny, nx);
    return {
      x: ruler.cx + Math.cos(theta) * rx,
      y: ruler.cy + Math.sin(theta) * ry,
    };
  }

  // 'radial' — speedline / focus ray locked along the stroke's origin angle from (cx, cy)
  const origin = strokeOrigin ?? pt;
  const odx = origin.x - ruler.cx;
  const ody = origin.y - ruler.cy;
  if (Math.hypot(odx, ody) < 1e-6) {
    return pt;
  }
  const theta = Math.atan2(ody, odx);
  const ux = Math.cos(theta);
  const uy = Math.sin(theta);
  const proj = (pt.x - ruler.cx) * ux + (pt.y - ruler.cy) * uy;
  return {
    x: ruler.cx + proj * ux,
    y: ruler.cy + proj * uy,
  };
}

// ---------- Multi-Touch 2-Finger Simultaneous Pinch-Zoom + Rotate + Pan ----------

function normalizeAngleRad(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function computeTwoFingerTransform(
  prevA: TouchPoint2D,
  prevB: TouchPoint2D,
  currA: TouchPoint2D,
  currB: TouchPoint2D,
  currentZoom: number,
  currentPan: TouchPoint2D,
  currentRotationDeg: number,
  viewportCenter: TouchPoint2D,
  minZoom = 0.12,
  maxZoom = 8
): { zoom: number; pan: TouchPoint2D; rotationDeg: number } {
  const prevMidX = (prevA.x + prevB.x) * 0.5;
  const prevMidY = (prevA.y + prevB.y) * 0.5;
  const currMidX = (currA.x + currB.x) * 0.5;
  const currMidY = (currA.y + currB.y) * 0.5;

  const prevDist = Math.hypot(prevB.x - prevA.x, prevB.y - prevA.y);
  const currDist = Math.hypot(currB.x - currA.x, currB.y - currA.y);

  const safeZoom = Math.max(minZoom, currentZoom);
  const scale = prevDist > 4 ? currDist / prevDist : 1;
  const nextZoom = Math.max(minZoom, Math.min(maxZoom, safeZoom * scale));
  const ratio = nextZoom / safeZoom;

  const prevAng = Math.atan2(prevB.y - prevA.y, prevB.x - prevA.x);
  const currAng = Math.atan2(currB.y - currA.y, currB.x - currA.x);
  const deltaRad = prevDist > 4 && currDist > 4 ? normalizeAngleRad(currAng - prevAng) : 0;
  const nextRotationDeg = (((currentRotationDeg + (deltaRad * 180) / Math.PI) % 360) + 360) % 360;

  // Pivot around prevMid relative to viewport center so pixels under fingers stay anchored.
  const prevOffX = prevMidX - viewportCenter.x;
  const prevOffY = prevMidY - viewportCenter.y;
  const currOffX = currMidX - viewportCenter.x;
  const currOffY = currMidY - viewportCenter.y;

  const relX = currentPan.x - prevOffX;
  const relY = currentPan.y - prevOffY;

  const cos = Math.cos(deltaRad);
  const sin = Math.sin(deltaRad);
  const rotScaledX = (relX * cos - relY * sin) * ratio;
  const rotScaledY = (relX * sin + relY * cos) * ratio;

  return {
    zoom: nextZoom,
    pan: {
      x: currOffX + rotScaledX,
      y: currOffY + rotScaledY,
    },
    rotationDeg: nextRotationDeg,
  };
}

// ---------- Binary Mask Morphology (Fill Gap Closing & Expand 0..4px) ----------

export function dilateBinaryMask(
  mask: Uint8Array,
  width: number,
  height: number,
  radiusPx: number
): Uint8Array {
  const r = Math.max(0, Math.min(6, Math.round(radiusPx)));
  if (r === 0) return new Uint8Array(mask);

  const total = width * height;
  const temp = new Uint8Array(total);
  const out = new Uint8Array(total);

  // Horizontal pass
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      const start = Math.max(0, x - r);
      const end = Math.min(width - 1, x + r);
      let found = 0;
      for (let kx = start; kx <= end; kx += 1) {
        if (mask[row + kx]) {
          found = 1;
          break;
        }
      }
      temp[row + x] = found;
    }
  }

  // Vertical pass
  for (let y = 0; y < height; y += 1) {
    const startY = Math.max(0, y - r);
    const endY = Math.min(height - 1, y + r);
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      let found = 0;
      for (let ky = startY; ky <= endY; ky += 1) {
        if (temp[ky * width + x]) {
          found = 1;
          break;
        }
      }
      out[row + x] = found;
    }
  }

  return out;
}

export function erodeBinaryMask(
  mask: Uint8Array,
  width: number,
  height: number,
  radiusPx: number
): Uint8Array {
  const r = Math.max(0, Math.min(6, Math.round(radiusPx)));
  if (r === 0) return new Uint8Array(mask);

  const total = width * height;
  const temp = new Uint8Array(total);
  const out = new Uint8Array(total);

  // Horizontal pass
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      const start = Math.max(0, x - r);
      const end = Math.min(width - 1, x + r);
      let allSet = 1;
      for (let kx = start; kx <= end; kx += 1) {
        if (!mask[row + kx]) {
          allSet = 0;
          break;
        }
      }
      temp[row + x] = allSet;
    }
  }

  // Vertical pass
  for (let y = 0; y < height; y += 1) {
    const startY = Math.max(0, y - r);
    const endY = Math.min(height - 1, y + r);
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      let allSet = 1;
      for (let ky = startY; ky <= endY; ky += 1) {
        if (!temp[ky * width + x]) {
          allSet = 0;
          break;
        }
      }
      out[row + x] = allSet;
    }
  }

  return out;
}

/**
 * Pure iterative scanline flood-fill that outputs a binary mask (`1` = fill pixel).
 * Supports Reference Layer sampling (via caller-supplied `sampleData`),
 * morphological Gap Closing (`gapClosePx`), and anti-aliasing halo removal (`expandPx`).
 */
export function computeReferenceFloodFillMask(
  sampleData: Uint8ClampedArray,
  width: number,
  height: number,
  startX: number,
  startY: number,
  tolerance = 24,
  gapClosePx = 0,
  expandPx = 0
): Uint8Array | null {
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (sx < 0 || sx >= width || sy < 0 || sy >= height) return null;

  const total = width * height;
  const tol = Math.max(0, Math.min(255, Math.round(tolerance)));
  const startIdx = (sy * width + sx) * 4;
  const tr = sampleData[startIdx];
  const tg = sampleData[startIdx + 1];
  const tb = sampleData[startIdx + 2];
  const ta = sampleData[startIdx + 3];

  const closeR = Math.max(0, Math.min(6, Math.round(gapClosePx)));
  let wall: Uint8Array | null = null;
  if (closeR > 0) {
    const rawWall = new Uint8Array(total);
    for (let i = 0; i < total; i += 1) {
      const off = i * 4;
      const matches =
        Math.abs(sampleData[off] - tr) <= tol &&
        Math.abs(sampleData[off + 1] - tg) <= tol &&
        Math.abs(sampleData[off + 2] - tb) <= tol &&
        Math.abs(sampleData[off + 3] - ta) <= tol;
      if (!matches) {
        rawWall[i] = 1;
      }
    }
    // Morphological closing bridges gaps up to 2 * closeR pixels while keeping interior intact.
    wall = erodeBinaryMask(dilateBinaryMask(rawWall, width, height, closeR), width, height, closeR);
    // Guarantee the seed pixel itself isn't accidentally closed off.
    if (wall[sy * width + sx]) {
      return null;
    }
  }

  const filled = new Uint8Array(total);
  const canFill = (pixelIndex: number): boolean => {
    if (filled[pixelIndex]) return false;
    if (wall) return wall[pixelIndex] === 0;
    const off = pixelIndex * 4;
    return (
      Math.abs(sampleData[off] - tr) <= tol &&
      Math.abs(sampleData[off + 1] - tg) <= tol &&
      Math.abs(sampleData[off + 2] - tb) <= tol &&
      Math.abs(sampleData[off + 3] - ta) <= tol
    );
  };

  if (!canFill(sy * width + sx)) return null;

  const stack: number[] = [sx, sy];
  let modified = false;

  while (stack.length > 0) {
    const y = stack.pop()!;
    let x = stack.pop()!;
    const rowBase = y * width;
    if (!canFill(rowBase + x)) continue;

    while (x > 0 && canFill(rowBase + x - 1)) {
      x -= 1;
    }

    let spanAbove = false;
    let spanBelow = false;

    while (x < width && canFill(rowBase + x)) {
      const pIdx = rowBase + x;
      filled[pIdx] = 1;
      modified = true;

      if (y > 0) {
        const upMatches = canFill(pIdx - width);
        if (!spanAbove && upMatches) {
          stack.push(x, y - 1);
          spanAbove = true;
        } else if (spanAbove && !upMatches) {
          spanAbove = false;
        }
      }

      if (y < height - 1) {
        const downMatches = canFill(pIdx + width);
        if (!spanBelow && downMatches) {
          stack.push(x, y + 1);
          spanBelow = true;
        } else if (spanBelow && !downMatches) {
          spanBelow = false;
        }
      }

      x += 1;
    }
  }

  if (!modified) return null;

  const expandR = Math.max(0, Math.min(6, Math.round(expandPx)));
  if (expandR > 0) {
    return dilateBinaryMask(filled, width, height, expandR);
  }
  return filled;
}
