/**
 * Authentic Pen Pressure Curve (midpoint quadratic B-spline), Tilt Calibration,
 * 16-sample Sensor Mapping evaluator, Streamline Curve Smoother, and Taper Engine.
 */

export type PressureCurvePoint = [number, number];

export interface PressureCurvePreset {
  id: string;
  nameVi: string;
  points: PressureCurvePoint[];
}

export const PRESSURE_CURVE_PRESETS: readonly PressureCurvePreset[] = [
  {
    id: 'default',
    nameVi: 'Mặc định (Cân bằng)',
    points: [
      [0, 0.04],
      [0.48, 0.5],
      [1.0, 1.0],
    ],
  },
  {
    id: 'linear',
    nameVi: 'Tuyến tính (1:1)',
    points: [
      [0, 0],
      [1, 1],
    ],
  },
  {
    id: 'soft',
    nameVi: 'Nhẹ tay (Mềm)',
    points: [
      [0, 0.08],
      [0.32, 0.72],
      [1, 1],
    ],
  },
  {
    id: 'ultra-soft',
    nameVi: 'Siêu nhạy (Cực nhẹ)',
    points: [
      [0, 0.125],
      [0.25, 1.0],
      [1.0, 1.0],
    ],
  },
  {
    id: 'firm',
    nameVi: 'Nặng tay (Đầm)',
    points: [
      [0, 0.02],
      [0.68, 0.28],
      [1, 1],
    ],
  },
  {
    id: 'ink-s',
    nameVi: 'Mực G-Pen (Tương phản)',
    points: [
      [0, 0.03],
      [0.34, 0.22],
      [0.72, 0.88],
      [1, 1],
    ],
  },
];

/**
 * Exact midpoint quadratic B-spline pressure curve with 24-iteration binary search,
 * enforcing monotonic x & y response with fixed [0, y0] and [1, 1] endpoints.
 */
export class PressureResponseCurve {
  private points: PressureCurvePoint[];

  constructor(points?: readonly PressureCurvePoint[]) {
    this.points =
      points && points.length >= 2
        ? points.map(([x, y]) => [Math.max(0, Math.min(1, x)), Math.max(0, Math.min(1, y))])
        : [
            [0, 0.04],
            [0.48, 0.5],
            [1.0, 1.0],
          ];
    this.points[0][0] = 0;
    this.points[this.points.length - 1] = [1, 1];
  }

  static linear(): PressureResponseCurve {
    return new PressureResponseCurve([
      [0, 0],
      [1, 1],
    ]);
  }

  getPoints(): PressureCurvePoint[] {
    return this.points.map(([x, y]) => [x, y]);
  }

  setPoint(index: number, point: PressureCurvePoint): boolean {
    if (index < 0 || index >= this.points.length - 1) return false;
    if (!Number.isFinite(point[0]) || !Number.isFinite(point[1])) return false;
    const lower: PressureCurvePoint = index === 0 ? [0, 0] : this.points[index - 1];
    const upper = this.points[index + 1];
    const next: PressureCurvePoint = [
      index === 0 ? 0 : Math.max(lower[0], Math.min(upper[0], point[0])),
      Math.max(lower[1], Math.min(upper[1], point[1])),
    ];
    this.points[index] = next;
    return true;
  }

  insertPoint(point: PressureCurvePoint): number | null {
    if (this.points.length >= 16) return null;
    if (!Number.isFinite(point[0]) || !Number.isFinite(point[1])) return null;
    if (point[0] <= 0 || point[0] >= 1) return null;
    let idx = 1;
    while (idx < this.points.length - 1 && this.points[idx][0] <= point[0]) {
      idx += 1;
    }
    const clampedY = Math.max(
      this.points[idx - 1][1],
      Math.min(this.points[idx][1], point[1])
    );
    this.points.splice(idx, 0, [point[0], clampedY]);
    return idx;
  }

  removePoint(index: number): boolean {
    if (index <= 0 || index >= this.points.length - 1) return false;
    this.points.splice(index, 1);
    return true;
  }

  evaluate(t: number): [number, number] {
    const tc = Number.isFinite(t) ? Math.max(0, Math.min(1, t)) : 0;
    const n = this.points.length;
    if (n === 2) {
      return [
        this.points[0][0] + (this.points[1][0] - this.points[0][0]) * tc,
        this.points[0][1] + (this.points[1][1] - this.points[0][1]) * tc,
      ];
    }
    const spans = n - 1;
    const span = Math.min(spans - 1, Math.floor(tc * spans));
    const u = tc * spans - span;
    const control = this.points[span + 1];
    const start: [number, number] =
      span === 0
        ? this.points[0]
        : [(this.points[span][0] + control[0]) * 0.5, (this.points[span][1] + control[1]) * 0.5];
    const nextPt = this.points[span + 2];
    const end: [number, number] = nextPt
      ? [(control[0] + nextPt[0]) * 0.5, (control[1] + nextPt[1]) * 0.5]
      : control;

    const ax = start[0] + (control[0] - start[0]) * u;
    const bx = control[0] + (end[0] - control[0]) * u;
    const ay = start[1] + (control[1] - start[1]) * u;
    const by = control[1] + (end[1] - control[1]) * u;
    return [ax + (bx - ax) * u, ay + (by - ay) * u];
  }

  map(input: number): number {
    if (!Number.isFinite(input)) return this.points[0][1];
    const x = Math.max(0, Math.min(1, input));
    if (this.points.length === 2) {
      return this.points[0][1] + (1 - this.points[0][1]) * x;
    }
    if (x <= 0) return this.points[0][1];
    if (x >= 1) return 1;
    let low = 0;
    let high = 1;
    for (let i = 0; i < 24; i += 1) {
      const mid = (low + high) * 0.5;
      if (this.evaluate(mid)[0] < x) low = mid;
      else high = mid;
    }
    return this.evaluate((low + high) * 0.5)[1];
  }
}

// ---------- Stylus Tilt Calibration & Evaluation ----------

export interface TiltCalibrationState {
  sensitivity: number; // 0.3 .. 2.0 (1.0 default)
  reverseX: boolean;
  reverseY: boolean;
  swapAxes: boolean;
  enabled: boolean;
}

export const DEFAULT_TILT_CALIBRATION: TiltCalibrationState = {
  sensitivity: 1.0,
  reverseX: false,
  reverseY: false,
  swapAxes: false,
  enabled: true,
};

export interface EvaluatedTilt {
  /** 0 = upright pen, 1 = laid flat for side shading */
  magnitude: number;
  /** Direction pen leans in radians */
  azimuthRad: number;
}

export function evaluateStylusTilt(
  tiltXDeg: number,
  tiltYDeg: number,
  cal: TiltCalibrationState = DEFAULT_TILT_CALIBRATION
): EvaluatedTilt {
  if (!cal.enabled || (!Number.isFinite(tiltXDeg) && !Number.isFinite(tiltYDeg))) {
    return { magnitude: 0, azimuthRad: 0 };
  }
  let tx = Number.isFinite(tiltXDeg) ? tiltXDeg : 0;
  let ty = Number.isFinite(tiltYDeg) ? tiltYDeg : 0;
  if (cal.swapAxes) {
    const tmp = tx;
    tx = ty;
    ty = tmp;
  }
  if (cal.reverseX) tx = -tx;
  if (cal.reverseY) ty = -ty;

  const rawMag = Math.hypot(tx, ty) / 68; // ~68 deg = full natural shading tilt
  const magnitude = Math.max(0, Math.min(1, rawMag * cal.sensitivity));
  const azimuthRad = magnitude > 0.02 ? Math.atan2(ty, tx) : 0;
  return { magnitude, azimuthRad };
}

// ---------- Brush Sensor Mapping Evaluator ----------

export interface BrushSensorMappingSpec {
  sensor: string;
  target: string;
  combine: string;
  inputMin: number;
  inputMax: number;
  outputScale: number;
  outputBias: number;
  samples?: number[];
}

export interface DabSensorInput {
  pressure: number; // 0..1 (after global PressureResponseCurve)
  speedPxPerSec: number;
  tiltMagnitude: number; // 0..1
  twistRad: number;
  strokeDistancePx: number;
  strokeDiameters: number;
  strokeRandom: number; // 0..1 constant per stroke
  dabRandom: number; // 0..1 per dab
  fadeStepProgress: number; // 0..1
}

export interface EvaluatedDabDynamics {
  diameterMult: number;
  flowMult: number;
  opacityMult: number;
  spacingMult: number;
  aspectMult: number;
  rotationOffsetRad: number;
  pullMult: number;
  grainDepthMult: number;
  scatterAlongMult: number;
  scatterAcrossMult: number;
  deformStrengthMult: number;
  countMult: number;
}

export function sampleCurveLut(samples: readonly number[] | undefined, x: number): number {
  const xc = Math.max(0, Math.min(1, x));
  if (!samples || samples.length < 2) return xc;
  const scaled = xc * (samples.length - 1);
  const idx = Math.min(samples.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  return samples[idx] + (samples[idx + 1] - samples[idx]) * frac;
}

function readSensorValue(sensor: string, input: DabSensorInput): number {
  switch (sensor) {
    case 'Pressure':
      return input.pressure;
    case 'Speed':
      return input.speedPxPerSec;
    case 'TiltMagnitude':
      return input.tiltMagnitude;
    case 'Twist':
      return (input.twistRad % (Math.PI * 2)) / (Math.PI * 2);
    case 'StrokeDistance':
      return input.strokeDistancePx;
    case 'StrokeDiameters':
      return input.strokeDiameters;
    case 'StrokeRandom':
      return input.strokeRandom;
    case 'Random':
      return input.dabRandom;
    case 'FadeSteps':
      return input.fadeStepProgress;
    default:
      return input.pressure;
  }
}

export function evaluateBrushMappings(
  mappings: readonly BrushSensorMappingSpec[],
  input: DabSensorInput,
  pressureEnabled: boolean
): EvaluatedDabDynamics {
  const out: EvaluatedDabDynamics = {
    diameterMult: 1,
    flowMult: 1,
    opacityMult: 1,
    spacingMult: 1,
    aspectMult: 1,
    rotationOffsetRad: 0,
    pullMult: 1,
    grainDepthMult: 1,
    scatterAlongMult: 1,
    scatterAcrossMult: 1,
    deformStrengthMult: 1,
    countMult: 1,
  };

  for (const m of mappings) {
    if (m.sensor === 'Pressure' && !pressureEnabled) continue;
    const raw = readSensorValue(m.sensor, input);
    const span = Math.max(1e-5, m.inputMax - m.inputMin);
    const norm = Math.max(0, Math.min(1, (raw - m.inputMin) / span));
    const curved = sampleCurveLut(m.samples, norm);
    const val = curved * m.outputScale + m.outputBias;
    const isAdd = m.combine === 'Add';

    switch (m.target) {
      case 'Diameter':
        out.diameterMult = isAdd ? out.diameterMult + val : out.diameterMult * Math.max(0.02, val);
        break;
      case 'Flow':
        out.flowMult = isAdd ? out.flowMult + val : out.flowMult * Math.max(0, val);
        break;
      case 'Opacity':
        out.opacityMult = isAdd ? out.opacityMult + val : out.opacityMult * Math.max(0, val);
        break;
      case 'Spacing':
        out.spacingMult = isAdd ? out.spacingMult + val : out.spacingMult * Math.max(0.1, val);
        break;
      case 'Aspect':
        out.aspectMult = isAdd ? out.aspectMult + val : out.aspectMult * Math.max(0.08, val);
        break;
      case 'Rotation':
        out.rotationOffsetRad += val;
        break;
      case 'Pull':
        out.pullMult = isAdd ? out.pullMult + val : out.pullMult * Math.max(0, val);
        break;
      case 'GrainDepth':
        out.grainDepthMult = isAdd ? out.grainDepthMult + val : out.grainDepthMult * Math.max(0, val);
        break;
      case 'ScatterAlong':
        out.scatterAlongMult = isAdd ? out.scatterAlongMult + val : out.scatterAlongMult * Math.max(0, val);
        break;
      case 'ScatterAcross':
        out.scatterAcrossMult = isAdd ? out.scatterAcrossMult + val : out.scatterAcrossMult * Math.max(0, val);
        break;
      case 'DeformStrength':
        out.deformStrengthMult = isAdd ? out.deformStrengthMult + val : out.deformStrengthMult * Math.max(0, val);
        break;
      case 'Count':
        out.countMult = isAdd ? out.countMult + val : out.countMult * Math.max(0.1, val);
        break;
      default:
        break;
    }
  }

  // Guarantee specialized speed/fade/distance curves never clamp a stroke to completely invisible
  out.diameterMult = Math.max(0.12, Math.min(2.5, out.diameterMult));
  out.flowMult = Math.max(0.18, Math.min(1.5, out.flowMult));
  out.opacityMult = Math.max(0.18, Math.min(1.5, out.opacityMult));
  return out;
}

// ---------- Taper Engine (Auto / Off / Fixed / Proportional) ----------

export interface TaperConfig {
  mode: 'Off' | 'Auto' | 'Fixed' | 'Proportional';
  startWidths: number;
  endWidths: number;
  startShare: number;
  endShare: number;
  pointiness: number;
}

/**
 * Evaluates start taper multiplier based on traveled stroke distance (in brush diameters).
 * For mouse/touch in 'Auto' mode, creates natural calligraphic start taper; for real pens, lets hardware pressure lead.
 */
export function evaluateStartTaper(
  taper: TaperConfig,
  strokeDiameters: number,
  isPenInput: boolean
): number {
  if (taper.mode === 'Off') return 1;
  if (taper.mode === 'Auto' && isPenInput) return 1;
  const startLen =
    taper.mode === 'Proportional'
      ? Math.max(0.5, taper.startShare * 14)
      : Math.max(0.5, taper.startWidths);
  if (strokeDiameters >= startLen) return 1;
  const u = Math.max(0, Math.min(1, strokeDiameters / startLen));
  const power = 0.65 + Math.max(0, Math.min(1, taper.pointiness)) * 1.15;
  return 0.08 + 0.92 * Math.pow(u, power);
}

/**
 * Evaluates symmetric start + end calligraphic taper when total stroke length (in brush diameters)
 * is known (e.g. during live-stroke finalization on pointerup).
 */
export function evaluateStrokeTaper(
  taper: TaperConfig,
  distFromStartDiam: number,
  totalStrokeDiam: number,
  isPenInput: boolean
): number {
  if (taper.mode === 'Off') return 1;
  if (taper.mode === 'Auto' && isPenInput) return 1;
  if (!Number.isFinite(totalStrokeDiam) || totalStrokeDiam <= 0.05) {
    return evaluateStartTaper(taper, distFromStartDiam, isPenInput);
  }

  const power = 0.65 + Math.max(0, Math.min(1, taper.pointiness)) * 1.15;
  const rawStartLen =
    taper.mode === 'Proportional'
      ? Math.max(0.25, taper.startShare * totalStrokeDiam)
      : Math.max(0.5, taper.startWidths);
  const rawEndLen =
    taper.mode === 'Proportional'
      ? Math.max(0.25, taper.endShare * totalStrokeDiam)
      : Math.max(0.5, taper.endWidths);

  // Prevent start & end tapers from clipping past each other on short strokes
  const maxHalf = totalStrokeDiam * 0.48;
  const startLen = Math.min(rawStartLen, maxHalf);
  const endLen = Math.min(rawEndLen, maxHalf);
  const distFromEndDiam = Math.max(0, totalStrokeDiam - distFromStartDiam);

  let mul = 1;
  if (startLen > 0.01 && distFromStartDiam < startLen) {
    const u = Math.max(0, Math.min(1, distFromStartDiam / startLen));
    mul = Math.min(mul, 0.08 + 0.92 * Math.pow(u, power));
  }
  if (endLen > 0.01 && distFromEndDiam < endLen) {
    const u = Math.max(0, Math.min(1, distFromEndDiam / endLen));
    mul = Math.min(mul, 0.08 + 0.92 * Math.pow(u, power));
  }
  return mul;
}

/**
 * Computes effective stylus/mouse pressure combining hardware pressure curve,
 * responsive velocity-based simulated pressure for mouse/touch, and asymmetric
 * pressure smoothing (fast crisp release when pressure drops so strokes taper cleanly).
 */
export function computeStudioPressure(
  rawPressure: number,
  pointerType: string,
  speedPxPerSec: number,
  prevPressure: number,
  curve: PressureResponseCurve,
  options: {
    pressureEnabled: boolean;
    simulateMousePressure: boolean;
    pressureSmoothing: number; // 0..0.9
    isInitialContact?: boolean;
  }
): number {
  if (!options.pressureEnabled) {
    return 0.78;
  }

  let target: number;
  if (pointerType === 'pen') {
    const raw =
      Number.isFinite(rawPressure) && rawPressure >= 0
        ? rawPressure === 0 && options.isInitialContact
          ? 0.35
          : rawPressure
        : 0.5;
    target = curve.map(raw);
  } else if (options.simulateMousePressure) {
    if (options.isInitialContact) {
      target = curve.map(0.42);
    } else {
      // Natural expressive mouse dynamics: slow deliberate curve -> bold 0.96, fast flick -> sleek 0.40
      const speedNorm = Math.min(1, Math.max(0, speedPxPerSec) / 2400);
      const simulated = Math.max(0.4, Math.min(0.96, 0.96 - Math.pow(speedNorm, 0.9) * 0.56));
      target = curve.map(simulated);
    }
  } else {
    target = 0.78;
  }

  const baseSmooth = Math.max(0, Math.min(0.88, options.pressureSmoothing));
  // Release faster than ramp-up so lifting the pen or flicking fast tapers cleanly without blobbing
  const smooth = target < prevPressure ? baseSmooth * 0.42 : baseSmooth;
  const blended = prevPressure * smooth + target * (1 - smooth);
  return Math.max(0.03, Math.min(1, blended));
}
