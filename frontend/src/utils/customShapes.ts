import type { CustomShapePresetId } from '../types/board.ts';

export interface NormalizedPoint {
  x: number;
  y: number;
}

export const CUSTOM_SHAPE_PRESETS: Record<
  Exclude<CustomShapePresetId, 'freeform'>,
  { vi: string; en: string; points: NormalizedPoint[] }
> = {
  heart: {
    vi: 'Trái tim',
    en: 'Heart',
    points: [
      { x: 50, y: 92 },
      { x: 24, y: 70 },
      { x: 8, y: 50 },
      { x: 5, y: 31 },
      { x: 14, y: 14 },
      { x: 30, y: 9 },
      { x: 44, y: 18 },
      { x: 50, y: 28 },
      { x: 56, y: 18 },
      { x: 70, y: 9 },
      { x: 86, y: 14 },
      { x: 95, y: 31 },
      { x: 92, y: 50 },
      { x: 76, y: 70 },
    ],
  },
  cloud: {
    vi: 'Đám mây',
    en: 'Cloud',
    points: [
      { x: 22, y: 82 },
      { x: 10, y: 76 },
      { x: 5, y: 63 },
      { x: 9, y: 49 },
      { x: 20, y: 43 },
      { x: 24, y: 28 },
      { x: 37, y: 18 },
      { x: 53, y: 18 },
      { x: 66, y: 27 },
      { x: 76, y: 31 },
      { x: 88, y: 40 },
      { x: 95, y: 54 },
      { x: 92, y: 70 },
      { x: 80, y: 82 },
    ],
  },
  speech: {
    vi: 'Khung thoại',
    en: 'Speech Bubble',
    points: [
      { x: 12, y: 10 },
      { x: 88, y: 10 },
      { x: 96, y: 18 },
      { x: 96, y: 64 },
      { x: 88, y: 72 },
      { x: 42, y: 72 },
      { x: 20, y: 93 },
      { x: 26, y: 72 },
      { x: 12, y: 72 },
      { x: 4, y: 64 },
      { x: 4, y: 18 },
    ],
  },
  bolt: {
    vi: 'Tia sét',
    en: 'Lightning Bolt',
    points: [
      { x: 58, y: 4 },
      { x: 16, y: 54 },
      { x: 47, y: 54 },
      { x: 36, y: 96 },
      { x: 84, y: 44 },
      { x: 52, y: 44 },
    ],
  },
  pentagon: {
    vi: 'Ngũ giác',
    en: 'Pentagon',
    points: [
      { x: 50, y: 4 },
      { x: 96, y: 38 },
      { x: 78, y: 94 },
      { x: 22, y: 94 },
      { x: 4, y: 38 },
    ],
  },
};

export function getCustomShapePoints(
  customPoints?: NormalizedPoint[] | null,
  fallbackPreset: Exclude<CustomShapePresetId, 'freeform'> = 'pentagon'
): NormalizedPoint[] {
  if (Array.isArray(customPoints) && customPoints.length >= 3) {
    return customPoints;
  }
  return CUSTOM_SHAPE_PRESETS[fallbackPreset].points;
}

function perpendicularDistance(
  p: NormalizedPoint,
  a: NormalizedPoint,
  b: NormalizedPoint
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-6) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return Math.hypot(p.x - projX, p.y - projY);
}

function douglasPeucker(pts: NormalizedPoint[], epsilon: number): NormalizedPoint[] {
  if (pts.length <= 2) return pts;
  let maxDist = -1;
  let splitIdx = 0;
  const first = pts[0];
  const last = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i += 1) {
    const d = perpendicularDistance(pts[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      splitIdx = i;
    }
  }
  if (maxDist > epsilon) {
    const left = douglasPeucker(pts.slice(0, splitIdx + 1), epsilon);
    const right = douglasPeucker(pts.slice(splitIdx), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

/**
 * Converts a user's freehand closed shape stroke in world coordinates into a normalized
 * bounding box + crisp 0..100 polygon vertices suitable for ShapeItem (`kind: 'custom'`).
 */
export function buildCustomShapeFromWorldPoints(
  rawPoints: ReadonlyArray<{ x: number; y: number }>
): {
  x: number;
  y: number;
  width: number;
  height: number;
  customPoints: NormalizedPoint[];
} | null {
  if (!rawPoints || rawPoints.length < 3) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of rawPoints) {
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  const width = maxX - minX;
  const height = maxY - minY;
  if (!Number.isFinite(width) || !Number.isFinite(height) || (width < 16 && height < 16)) {
    return null;
  }

  const safeW = Math.max(24, width);
  const safeH = Math.max(24, height);
  const diag = Math.hypot(safeW, safeH);
  const epsilon = Math.max(2.2, diag * 0.012);

  const simplified = douglasPeucker(
    rawPoints.map((p) => ({ x: p.x, y: p.y })),
    epsilon
  );

  // Uniformly downsample if still over 88 vertices
  let finalPts = simplified;
  if (finalPts.length > 88) {
    const step = finalPts.length / 88;
    const sampled: NormalizedPoint[] = [];
    for (let i = 0; i < 88; i += 1) {
      sampled.push(finalPts[Math.min(finalPts.length - 1, Math.floor(i * step))]);
    }
    finalPts = sampled;
  }

  if (finalPts.length < 3) return null;

  const pad = 3;
  const span = 100 - pad * 2;
  const customPoints = finalPts.map((p) => ({
    x: Math.round((pad + ((p.x - minX) / safeW) * span) * 10) / 10,
    y: Math.round((pad + ((p.y - minY) / safeH) * span) * 10) / 10,
  }));

  return {
    x: Math.round(minX),
    y: Math.round(minY),
    width: Math.round(safeW),
    height: Math.round(safeH),
    customPoints,
  };
}

/**
 * Cleans a Pro Studio lasso polygon by clamping to canvas bounds, removing micro-duplicates,
 * and pruning spurious zero-area hairpin spikes (e.g. stylus lift-off jumps) while preserving
 * the exact traced contour.
 */
export function cleanLassoPolygon(
  rawPoints: ReadonlyArray<{ x: number; y: number }>,
  canvasWidth: number,
  canvasHeight: number
): NormalizedPoint[] {
  if (!rawPoints || rawPoints.length < 3) return [];

  const clamped: NormalizedPoint[] = [];
  for (const p of rawPoints) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const cx = Math.max(0, Math.min(canvasWidth, p.x));
    const cy = Math.max(0, Math.min(canvasHeight, p.y));
    const prev = clamped[clamped.length - 1];
    if (!prev || Math.hypot(cx - prev.x, cy - prev.y) >= 0.6) {
      clamped.push({ x: cx, y: cy });
    }
  }
  if (clamped.length < 3) return clamped;

  // Drop closing duplicate if last point sits right on top of first point
  if (
    clamped.length > 3 &&
    Math.hypot(
      clamped[clamped.length - 1].x - clamped[0].x,
      clamped[clamped.length - 1].y - clamped[0].y
    ) < 1.2
  ) {
    clamped.pop();
  }

  // Iteratively prune razor-thin hairpin spikes (A -> B -> C where B shoots out and returns right back to A/C)
  let pts = clamped;
  for (let pass = 0; pass < 3 && pts.length >= 4; pass += 1) {
    const next: NormalizedPoint[] = [];
    const n = pts.length;
    let removedAny = false;
    for (let i = 0; i < n; i += 1) {
      const a = pts[(i - 1 + n) % n];
      const b = pts[i];
      const c = pts[(i + 1) % n];
      const ab = Math.hypot(b.x - a.x, b.y - a.y);
      const bc = Math.hypot(c.x - b.x, c.y - b.y);
      const ac = Math.hypot(c.x - a.x, c.y - a.y);
      const longLeg = Math.max(ab, bc);
      const shortLeg = Math.min(ab, bc);
      if (longLeg >= 18 && shortLeg >= 14) {
        const dot = (a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y);
        const cosAngle = dot / Math.max(1e-6, ab * bc);
        // Angle at tip B < ~9 degrees AND base AC is tiny relative to spike length -> hairpin spike!
        if (cosAngle > 0.987 && ac < longLeg * 0.22) {
          removedAny = true;
          continue;
        }
      }
      next.push(b);
    }
    pts = next;
    if (!removedAny) break;
  }

  return pts;
}
