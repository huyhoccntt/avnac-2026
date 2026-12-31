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
 * Lightweight zero-rerender pub/sub channel for live stylus pressure telemetry.
 * Allows small HUD meters to mutate their own DOM transform directly without
 * re-rendering App or WhiteboardStage while drawing.
 */
export interface StylusPressureChannel {
  get: () => number;
  emit: (pressure: number) => void;
  subscribe: (listener: (pressure: number) => void) => () => void;
}

export function createStylusPressureChannel(): StylusPressureChannel {
  let current = 0;
  const listeners = new Set<(pressure: number) => void>();
  return {
    get: () => current,
    emit: (pressure: number) => {
      const next = Number.isFinite(pressure) ? Math.max(0, Math.min(1, pressure)) : 0;
      if (Math.abs(next - current) < 0.005 && (next !== 0 || current === 0)) return;
      current = next;
      for (const fn of listeners) fn(current);
    },
    subscribe: (listener: (pressure: number) => void) => {
      listeners.add(listener);
      listener(current);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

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
    const clamped = Math.max(
      0.02,
      Math.min(1, rawPressure > 0 ? rawPressure : prevPoint ? 0.04 : 0.45)
    );
    // Sensitivity < 1 makes light touches heavier; > 1 expands dynamic contrast
    const gamma = Math.pow(clamped, 1 / Math.max(0.25, config.pressureSensitivity));
    const smooth = gamma < (prevPoint?.pressure ?? gamma) ? 0.2 : 0.35;
    const weighted = prevPoint ? prevPoint.pressure * smooth + gamma * (1 - smooth) : gamma;
    return Math.max(0.06, Math.min(1, weighted));
  }

  if (!config.simulatePressureForMouse || !prevPoint) {
    return 0.52;
  }

  const dx = x - prevPoint.x;
  const dy = y - prevPoint.y;
  const dist = Math.hypot(dx, dy);
  const dt = Math.max(1, timestamp - prevPoint.timestamp);
  const speed = dist / dt; // px per ms
  // Slower motion -> fuller ink (0.88), fast flick -> crisp tapered tip (0.16)
  const target = Math.max(0.16, Math.min(0.88, 0.88 - speed * 0.36));
  const smooth = target < prevPoint.pressure ? 0.45 : 0.62;
  return prevPoint.pressure * smooth + target * (1 - smooth);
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

    // Crisp calligraphic start & end taper (fine pointed entry & exit!)
    const n = points.length;
    const taper =
      i === 0 || i === n - 1
        ? 0.24
        : i === 1 || i === n - 2
        ? 0.58
        : n >= 6 && (i === 2 || i === n - 3)
        ? 0.84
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

  const parts: string[] = [`M ${fmt(points[0].x)} ${fmt(points[0].y)}`];
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const mx = fmt((prev.x + curr.x) / 2);
    const my = fmt((prev.y + curr.y) / 2);
    parts.push(`Q ${fmt(prev.x)} ${fmt(prev.y)} ${mx} ${my}`);
  }
  const last = points[points.length - 1];
  parts.push(`L ${fmt(last.x)} ${fmt(last.y)}`);
  return parts.join(' ');
}

/**
 * Incremental SVG path builder for live active pen & highlighter strokes.
 * Recomputes only newly appended tail geometry (O(1) trig per new point) instead of
 * rebuilding the entire stroke from point 0 on every animation frame.
 */
export class ActiveStrokePathBuilder {
  private tool: 'pen' | 'highlighter' = 'pen';
  private baseWidth = 4;
  private processedCount = 0;
  private hlPrefix = '';
  private leftPts: Array<{ x: number; y: number }> = [];
  private rightPts: Array<{ x: number; y: number }> = [];
  private leftSegs: string[] = [];
  private rightSegsRev: string[] = [];

  reset(tool: 'pen' | 'highlighter', baseWidth: number) {
    this.tool = tool;
    this.baseWidth = baseWidth;
    this.processedCount = 0;
    this.hlPrefix = '';
    this.leftPts = [];
    this.rightPts = [];
    this.leftSegs = [];
    this.rightSegsRev = [];
  }

  private fmt(n: number): number {
    return Math.round(n * 10) / 10;
  }

  private computeSideVertex(points: StrokePoint[], idx: number): {
    lx: number;
    ly: number;
    rx: number;
    ry: number;
  } {
    const curr = points[idx];
    const prev = points[Math.max(0, idx - 1)];
    const next = points[Math.min(points.length - 1, idx + 1)];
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
    const n = points.length;
    const taper =
      idx === 0 || idx === n - 1
        ? 0.24
        : idx === 1 || idx === n - 2
        ? 0.58
        : n >= 6 && (idx === 2 || idx === n - 3)
        ? 0.84
        : 1.0;
    const r = computePointRadius(this.baseWidth, curr.pressure, curr.tiltX, curr.tiltY) * taper;
    return {
      lx: curr.x + nx * r,
      ly: curr.y + ny * r,
      rx: curr.x - nx * r,
      ry: curr.y - ny * r,
    };
  }

  update(points: StrokePoint[]): string {
    const n = points.length;
    if (n === 0) return '';

    if (this.tool === 'highlighter') {
      if (n === 1) {
        const p = points[0];
        this.hlPrefix = `M ${this.fmt(p.x)} ${this.fmt(p.y)}`;
        this.processedCount = 1;
        return `${this.hlPrefix} L ${this.fmt(p.x + 0.1)} ${this.fmt(p.y)}`;
      }
      if (this.processedCount === 0) {
        this.hlPrefix = `M ${this.fmt(points[0].x)} ${this.fmt(points[0].y)}`;
        this.processedCount = 1;
      }
      if (n < this.processedCount) {
        this.reset('highlighter', this.baseWidth);
        return this.update(points);
      }
      let extra = '';
      for (let i = this.processedCount; i < n; i++) {
        const prev = points[i - 1];
        const curr = points[i];
        const mx = this.fmt((prev.x + curr.x) / 2);
        const my = this.fmt((prev.y + curr.y) / 2);
        extra += ` Q ${this.fmt(prev.x)} ${this.fmt(prev.y)} ${mx} ${my}`;
      }
      if (extra) this.hlPrefix += extra;
      this.processedCount = n;
      const last = points[n - 1];
      return `${this.hlPrefix} L ${this.fmt(last.x)} ${this.fmt(last.y)}`;
    }

    // Pen pressure ribbon: for very short strokes (< 7 points) use exact helper
    if (n < 7) {
      this.processedCount = 0;
      this.leftPts = [];
      this.rightPts = [];
      this.leftSegs = [];
      this.rightSegsRev = [];
      return buildRibbonSvgPath(points, this.baseWidth);
    }

    if (n < this.processedCount) {
      this.reset('pen', this.baseWidth);
    }

    // Only the last 3 previous points can change taper/tangent when new points arrive!
    const dirtyStart = Math.max(0, this.processedCount - 3);
    for (let i = dirtyStart; i < n; i++) {
      const v = this.computeSideVertex(points, i);
      this.leftPts[i] = { x: v.lx, y: v.ly };
      this.rightPts[i] = { x: v.rx, y: v.ry };
    }

    // Update cached quadratic segment strings only from dirtyStart - 1 onwards!
    const segDirty = Math.max(0, dirtyStart - 1);
    this.leftSegs.length = Math.max(0, n - 1);
    this.rightSegsRev.length = Math.max(0, n - 1);
    for (let i = segDirty; i < n - 1; i++) {
      const lc = this.leftPts[i];
      const ln = this.leftPts[i + 1];
      this.leftSegs[i] = `Q ${this.fmt(lc.x)} ${this.fmt(lc.y)} ${this.fmt((lc.x + ln.x) / 2)} ${this.fmt((lc.y + ln.y) / 2)}`;

      // Right side is traversed in reverse: from rightPts[i+1] -> rightPts[i]
      const rc = this.rightPts[i + 1];
      const rn = this.rightPts[i];
      this.rightSegsRev[i] = `Q ${this.fmt(rc.x)} ${this.fmt(rc.y)} ${this.fmt((rc.x + rn.x) / 2)} ${this.fmt((rc.y + rn.y) / 2)}`;
    }

    this.processedCount = n;

    // Assemble closed quadratic loop matching buildRibbonSvgPath exactly:
    // poly = [L0..L_{n-1}, R_{n-1}..R0]
    const first = this.leftPts[0];
    const last = this.rightPts[0];
    const startMx = this.fmt((last.x + first.x) / 2);
    const startMy = this.fmt((last.y + first.y) / 2);

    const lEnd = this.leftPts[n - 1];
    const rEnd = this.rightPts[n - 1];
    const turnSeg = `Q ${this.fmt(lEnd.x)} ${this.fmt(lEnd.y)} ${this.fmt((lEnd.x + rEnd.x) / 2)} ${this.fmt((lEnd.y + rEnd.y) / 2)}`;
    const closeSeg = `Q ${this.fmt(last.x)} ${this.fmt(last.y)} ${startMx} ${startMy}`;

    const out: string[] = [`M ${startMx} ${startMy}`];
    for (let i = 0; i < n - 1; i++) out.push(this.leftSegs[i]);
    out.push(turnSeg);
    for (let i = n - 2; i >= 0; i--) out.push(this.rightSegsRev[i]);
    out.push(closeSeg);
    out.push('Z');
    return out.join(' ');
  }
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
