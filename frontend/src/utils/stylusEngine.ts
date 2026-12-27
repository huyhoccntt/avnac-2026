import { StrokePoint } from '../types/board';

export interface StylusConfig {
  pressureSensitivity: number; // 0.3 .. 1.6 (1.0 default)
  smoothing: number; // 0 .. 0.85
  simulatePressureForMouse: boolean;
  stylusModeEnabled: boolean; // Chế độ bút cảm ứng (đánh dấu tick)
}

export const DEFAULT_STYLUS_CONFIG: StylusConfig = {
  pressureSensitivity: 1.0,
  smoothing: 0.45,
  simulatePressureForMouse: true,
  stylusModeEnabled: true,
};

/**
 * Normalizes raw PointerEvent pressure into a smooth 0.08..1.0 range.
 * When stylusModeEnabled is ticked on, respects hardware stylus pressure (`pointerType === 'pen'`)
 * and smooth velocity pressure for mouse/touch. When unticked, draws uniform-width strokes.
 */
export function computeEffectivePressure(
  rawPressure: number,
  pointerType: string,
  prevPoint: StrokePoint | null,
  x: number,
  y: number,
  timestamp: number,
  config: StylusConfig = DEFAULT_STYLUS_CONFIG
): number {
  if (!config.stylusModeEnabled) {
    return 0.55;
  }

  if (pointerType === 'pen') {
    const clamped = Math.max(0.02, Math.min(1, rawPressure > 0 ? rawPressure : 0.5));
    // Sensitivity < 1 makes light touches heavier; > 1 expands dynamic contrast
    const gamma = Math.pow(clamped, 1 / Math.max(0.25, config.pressureSensitivity));
    const weighted = prevPoint ? prevPoint.pressure * 0.35 + gamma * 0.65 : gamma;
    return Math.max(0.08, Math.min(1, weighted));
  }

  if (!config.simulatePressureForMouse || !prevPoint) {
    return 0.55;
  }

  const dx = x - prevPoint.x;
  const dy = y - prevPoint.y;
  const dist = Math.hypot(dx, dy);
  const dt = Math.max(1, timestamp - prevPoint.timestamp);
  const speed = dist / dt; // px per ms
  // Slower motion -> fuller ink (0.78), fast flick -> tapered tip (0.28)
  const target = Math.max(0.26, Math.min(0.8, 0.78 - speed * 0.24));
  return prevPoint.pressure * 0.65 + target * 0.35;
}

/**
 * Applies exponential moving smoothing to incoming XP-Pen coordinates so strokes never look jagged.
 */
export function smoothStrokePoint(
  prevPoint: StrokePoint | null,
  rawX: number,
  rawY: number,
  pressure: number,
  timestamp: number,
  smoothing: number,
  tiltX?: number,
  tiltY?: number
): StrokePoint {
  if (!prevPoint || smoothing <= 0.01) {
    return { x: rawX, y: rawY, pressure, tiltX, tiltY, timestamp };
  }
  const factor = Math.max(0.15, 1 - Math.min(0.85, smoothing));
  return {
    x: prevPoint.x + (rawX - prevPoint.x) * factor,
    y: prevPoint.y + (rawY - prevPoint.y) * factor,
    pressure,
    tiltX,
    tiltY,
    timestamp,
  };
}

/**
 * Computes stroke radius at a given point considering pressure and optional stylus tilt.
 */
export function computePointRadius(
  baseWidth: number,
  pressure: number,
  tiltX = 0,
  tiltY = 0
): number {
  const tiltMagnitude = Math.min(1, Math.hypot(tiltX, tiltY) / 70);
  const tiltBoost = 1 + tiltMagnitude * 0.22;
  return Math.max(0.8, (baseWidth * (0.24 + pressure * 1.12) * tiltBoost) / 2);
}

/**
 * Builds a closed polygon outline (left edge forward, right edge backward) for crisp
 * variable-width XP-Pen ink rendering on Canvas 2D.
 */
export function buildPressureRibbon(
  points: StrokePoint[],
  baseWidth: number
): Array<{ x: number; y: number }> {
  if (points.length === 0) return [];
  if (points.length === 1) {
    const p = points[0];
    const r = computePointRadius(baseWidth, p.pressure, p.tiltX, p.tiltY);
    const circle: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      circle.push({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r });
    }
    return circle;
  }

  const left: Array<{ x: number; y: number }> = [];
  const right: Array<{ x: number; y: number }> = [];

  for (let i = 0; i < points.length; i++) {
    const curr = points[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];

    let tx = next.x - prev.x;
    let ty = next.y - prev.y;
    const len = Math.hypot(tx, ty);
    if (len < 0.0001) {
      tx = 1;
      ty = 0;
    } else {
      tx /= len;
      ty /= len;
    }

    const nx = -ty;
    const ny = tx;

    // Gentle start/end taper for calligraphic polish
    const taper =
      i === 0 || i === points.length - 1
        ? 0.55
        : i === 1 || i === points.length - 2
        ? 0.85
        : 1.0;
    const r = computePointRadius(baseWidth, curr.pressure, curr.tiltX, curr.tiltY) * taper;

    left.push({ x: curr.x + nx * r, y: curr.y + ny * r });
    right.push({ x: curr.x - nx * r, y: curr.y - ny * r });
  }

  return [...left, ...right.reverse()];
}

/**
 * Converts a closed variable-width pressure ribbon into a smooth quadratic SVG path (`d`).
 * Rendering strokes as pure SVG vector paths guarantees infinite razor-sharp clarity
 * at any zoom level (even 200%-400% zoom) in both 2D Flat and 3D Orbit views.
 */
export function buildRibbonSvgPath(points: StrokePoint[], baseWidth: number): string {
  const poly = buildPressureRibbon(points, baseWidth);
  if (poly.length < 3) return '';

  const fmt = (n: number) => Math.round(n * 10) / 10;
  const first = poly[0];
  const last = poly[poly.length - 1];
  const startMx = fmt((last.x + first.x) / 2);
  const startMy = fmt((last.y + first.y) / 2);

  let d = `M ${startMx} ${startMy}`;
  for (let i = 0; i < poly.length; i++) {
    const curr = poly[i];
    const next = poly[(i + 1) % poly.length];
    const mx = fmt((curr.x + next.x) / 2);
    const my = fmt((curr.y + next.y) / 2);
    d += ` Q ${fmt(curr.x)} ${fmt(curr.y)} ${mx} ${my}`;
  }
  return `${d} Z`;
}

/**
 * Converts highlighter points into a smooth quadratic Bezier open SVG centerline path (`d`).
 */
export function buildHighlighterSvgPath(points: StrokePoint[]): string {
  if (points.length === 0) return '';
  const fmt = (n: number) => Math.round(n * 10) / 10;
  if (points.length === 1) {
    const p = points[0];
    return `M ${fmt(p.x)} ${fmt(p.y)} L ${fmt(p.x + 0.1)} ${fmt(p.y)}`;
  }

  let d = `M ${fmt(points[0].x)} ${fmt(points[0].y)}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const mx = fmt((prev.x + curr.x) / 2);
    const my = fmt((prev.y + curr.y) / 2);
    d += ` Q ${fmt(prev.x)} ${fmt(prev.y)} ${mx} ${my}`;
  }
  const last = points[points.length - 1];
  return `${d} L ${fmt(last.x)} ${fmt(last.y)}`;
}

/**
 * Hit-tests whether a point (erasing cursor) touches a stroke within threshold distance.
 */
export function hitTestStroke(
  points: StrokePoint[],
  x: number,
  y: number,
  threshold: number
): boolean {
  const thresholdSq = threshold * threshold;
  for (let i = 0; i < points.length; i++) {
    const dx = points[i].x - x;
    const dy = points[i].y - y;
    if (dx * dx + dy * dy <= thresholdSq) {
      return true;
    }
  }
  return false;
}
