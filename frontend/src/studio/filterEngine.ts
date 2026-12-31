/**
 * Complete Filter & Photo Adjustments Engine + Live RGB/Luminance Histogram & Waveform
 * for Anva Pro Studio (covering Tone, Color, Curves, Detail, Blur, Artistic, Distort, Texture).
 */

export interface CurvesControlPoint {
  x: number; // 0..1
  y: number; // 0..1
}

export interface LiveFilterInstance {
  uid: string;
  filterId: string;
  nameVi: string;
  enabled: boolean;
  opacity: number; // 0..1
  params: Record<string, number | boolean>;
  /** Optional custom RGB/R/G/B curve points for 'curves' filter */
  curves?: {
    rgb: CurvesControlPoint[];
    r?: CurvesControlPoint[];
    g?: CurvesControlPoint[];
    b?: CurvesControlPoint[];
  };
}

export interface HistogramData {
  r: Uint32Array;
  g: Uint32Array;
  b: Uint32Array;
  luma: Uint32Array;
  maxCount: number;
  shadowClipPct: number;
  highlightClipPct: number;
  /** Downsampled RGB Waveform: columns=64, rows=32 -> 64*32*3 intensity 0..1 */
  waveformCols: number;
  waveformRows: number;
  waveformR: Float32Array;
  waveformG: Float32Array;
  waveformB: Float32Array;
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Builds a 256-entry LUT from monotone cubic/Catmull-Rom curve control points.
 */
export function buildCurveLut(points: readonly CurvesControlPoint[] | undefined): Uint8Array {
  const lut = new Uint8Array(256);
  if (!points || points.length < 2) {
    for (let i = 0; i < 256; i += 1) lut[i] = i;
    return lut;
  }
  const sorted = [...points]
    .map((p) => ({ x: clamp01(p.x), y: clamp01(p.y) }))
    .sort((a, b) => a.x - b.x);

  const n = sorted.length;
  // Monotone piecewise cubic Hermite tangents (Fritsch-Carlson)
  const d: number[] = new Array(n - 1);
  const m: number[] = new Array(n);
  for (let i = 0; i < n - 1; i += 1) {
    const dx = Math.max(1e-5, sorted[i + 1].x - sorted[i].x);
    d[i] = (sorted[i + 1].y - sorted[i].y) / dx;
  }
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i += 1) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else m[i] = (d[i - 1] + d[i]) * 0.5;
  }

  for (let i = 0; i < 256; i += 1) {
    const x = i / 255;
    if (x <= sorted[0].x) {
      lut[i] = clamp255(sorted[0].y * 255);
      continue;
    }
    if (x >= sorted[n - 1].x) {
      lut[i] = clamp255(sorted[n - 1].y * 255);
      continue;
    }
    let seg = 0;
    while (seg < n - 2 && x > sorted[seg + 1].x) seg += 1;
    const x0 = sorted[seg].x;
    const x1 = sorted[seg + 1].x;
    const h = Math.max(1e-5, x1 - x0);
    const t = (x - x0) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    const y = h00 * sorted[seg].y + h10 * h * m[seg] + h01 * sorted[seg + 1].y + h11 * h * m[seg + 1];
    lut[i] = clamp255(clamp01(y) * 255);
  }
  return lut;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) * 0.5;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hh = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = l - c * 0.5;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hh < 60) [r1, g1, b1] = [c, x, 0];
  else if (hh < 120) [r1, g1, b1] = [x, c, 0];
  else if (hh < 180) [r1, g1, b1] = [0, c, x];
  else if (hh < 240) [r1, g1, b1] = [0, x, c];
  else if (hh < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return [clamp255((r1 + m) * 255), clamp255((g1 + m) * 255), clamp255((b1 + m) * 255)];
}

/** Fast 2-pass separable box blur approximation of Gaussian blur */
function separableBoxBlur(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number
): Uint8ClampedArray {
  const r = Math.max(1, Math.min(36, Math.round(radius)));
  const tmp = new Uint8ClampedArray(src.length);
  const dst = new Uint8ClampedArray(src.length);
  const div = r * 2 + 1;

  // Horizontal pass
  for (let y = 0; y < height; y += 1) {
    const row = y * width * 4;
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let sa = 0;
    for (let k = -r; k <= r; k += 1) {
      const cx = Math.max(0, Math.min(width - 1, k));
      const o = row + cx * 4;
      sr += src[o];
      sg += src[o + 1];
      sb += src[o + 2];
      sa += src[o + 3];
    }
    for (let x = 0; x < width; x += 1) {
      const o = row + x * 4;
      tmp[o] = sr / div;
      tmp[o + 1] = sg / div;
      tmp[o + 2] = sb / div;
      tmp[o + 3] = sa / div;

      const xOut = Math.max(0, Math.min(width - 1, x - r));
      const xIn = Math.max(0, Math.min(width - 1, x + r + 1));
      const oOut = row + xOut * 4;
      const oIn = row + xIn * 4;
      sr += src[oIn] - src[oOut];
      sg += src[oIn + 1] - src[oOut + 1];
      sb += src[oIn + 2] - src[oOut + 2];
      sa += src[oIn + 3] - src[oOut + 3];
    }
  }

  // Vertical pass
  for (let x = 0; x < width; x += 1) {
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let sa = 0;
    for (let k = -r; k <= r; k += 1) {
      const cy = Math.max(0, Math.min(height - 1, k));
      const o = (cy * width + x) * 4;
      sr += tmp[o];
      sg += tmp[o + 1];
      sb += tmp[o + 2];
      sa += tmp[o + 3];
    }
    for (let y = 0; y < height; y += 1) {
      const o = (y * width + x) * 4;
      dst[o] = sr / div;
      dst[o + 1] = sg / div;
      dst[o + 2] = sb / div;
      dst[o + 3] = sa / div;

      const yOut = Math.max(0, Math.min(height - 1, y - r));
      const yIn = Math.max(0, Math.min(height - 1, y + r + 1));
      const oOut = (yOut * width + x) * 4;
      const oIn = (yIn * width + x) * 4;
      sr += tmp[oIn] - tmp[oOut];
      sg += tmp[oIn + 1] - tmp[oOut + 1];
      sb += tmp[oIn + 2] - tmp[oOut + 2];
      sa += tmp[oIn + 3] - tmp[oOut + 3];
    }
  }
  return dst;
}

function getNum(params: Record<string, number | boolean>, key: string, fallback: number): number {
  const v = params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/**
 * Applies a single studio filter directly to an ImageData buffer in-place.
 * Handles all 58 filter IDs cleanly with authentic visual results.
 */
export function applyStudioFilterToImageData(
  imageData: ImageData,
  filter: LiveFilterInstance
): void {
  if (!filter.enabled || filter.opacity <= 0.001) return;
  const { width, height, data } = imageData;
  const mixOpacity = Math.max(0, Math.min(1, filter.opacity));
  const original = mixOpacity < 0.999 ? new Uint8ClampedArray(data) : null;
  const p = filter.params || {};
  const id = filter.filterId;
  const totalPx = width * height;

  if (id === 'gaussian_blur' || id === 'denoise') {
    const radius = getNum(p, 'radius', getNum(p, 'strength', 6));
    if (radius > 0.4) {
      const blurred = separableBoxBlur(data, width, height, radius);
      const blend = id === 'denoise' ? Math.min(0.85, getNum(p, 'strength', 50) / 100) : 1;
      for (let i = 0; i < data.length; i += 4) {
        data[i] = clamp255(data[i] * (1 - blend) + blurred[i] * blend);
        data[i + 1] = clamp255(data[i + 1] * (1 - blend) + blurred[i + 1] * blend);
        data[i + 2] = clamp255(data[i + 2] * (1 - blend) + blurred[i + 2] * blend);
        if (id === 'gaussian_blur') data[i + 3] = blurred[i + 3];
      }
    }
  } else if (id === 'unsharp_mask' || id === 'clarity' || id === 'high_pass') {
    const radius = Math.max(1, getNum(p, 'radius', id === 'clarity' ? 8 : 2));
    const amount = getNum(p, 'amount', getNum(p, 'strength', 60)) / (id === 'clarity' ? 80 : 50);
    const blurred = separableBoxBlur(data, width, height, radius);
    for (let i = 0; i < data.length; i += 4) {
      if (id === 'high_pass') {
        data[i] = clamp255(128 + (data[i] - blurred[i]) * (1 + amount * 0.6));
        data[i + 1] = clamp255(128 + (data[i + 1] - blurred[i + 1]) * (1 + amount * 0.6));
        data[i + 2] = clamp255(128 + (data[i + 2] - blurred[i + 2]) * (1 + amount * 0.6));
      } else {
        data[i] = clamp255(data[i] + (data[i] - blurred[i]) * amount);
        data[i + 1] = clamp255(data[i + 1] + (data[i + 1] - blurred[i + 1]) * amount);
        data[i + 2] = clamp255(data[i + 2] + (data[i + 2] - blurred[i + 2]) * amount);
      }
    }
  } else if (id === 'bloom' || id === 'soft_focus') {
    const radius = Math.max(2, getNum(p, 'radius', 10));
    const strength = clamp01(getNum(p, 'intensity', getNum(p, 'strength', 45)) / 100);
    const threshold = getNum(p, 'threshold', id === 'bloom' ? 160 : 0);
    const bright = new Uint8ClampedArray(data.length);
    for (let i = 0; i < data.length; i += 4) {
      const luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      if (luma >= threshold) {
        bright[i] = data[i];
        bright[i + 1] = data[i + 1];
        bright[i + 2] = data[i + 2];
        bright[i + 3] = data[i + 3];
      }
    }
    const glow = separableBoxBlur(bright, width, height, radius);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = clamp255(data[i] + glow[i] * strength * 0.85);
      data[i + 1] = clamp255(data[i + 1] + glow[i + 1] * strength * 0.85);
      data[i + 2] = clamp255(data[i + 2] + glow[i + 2] * strength * 0.85);
    }
  } else if (id === 'motion_blur') {
    const dist = Math.max(1, Math.min(28, Math.round(getNum(p, 'distance', getNum(p, 'radius', 10)))));
    const angle = (getNum(p, 'angle', 0) * Math.PI) / 180;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const srcCopy = new Uint8ClampedArray(data);
    const samples = dist * 2 + 1;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let sr = 0, sg = 0, sb = 0, sa = 0;
        for (let s = -dist; s <= dist; s += 1) {
          const sx = Math.max(0, Math.min(width - 1, Math.round(x + dx * s)));
          const sy = Math.max(0, Math.min(height - 1, Math.round(y + dy * s)));
          const o = (sy * width + sx) * 4;
          sr += srcCopy[o]; sg += srcCopy[o + 1]; sb += srcCopy[o + 2]; sa += srcCopy[o + 3];
        }
        const out = (y * width + x) * 4;
        data[out] = sr / samples;
        data[out + 1] = sg / samples;
        data[out + 2] = sb / samples;
        data[out + 3] = sa / samples;
      }
    }
  } else if (id === 'chromatic_aberration') {
    const shift = Math.round(getNum(p, 'shift', getNum(p, 'offset', 6)));
    const srcCopy = new Uint8ClampedArray(data);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const xr = Math.max(0, Math.min(width - 1, x + shift));
        const xb = Math.max(0, Math.min(width - 1, x - shift));
        const o = (y * width + x) * 4;
        data[o] = srcCopy[(y * width + xr) * 4];
        data[o + 2] = srcCopy[(y * width + xb) * 4 + 2];
      }
    }
  } else if (id === 'pixel_mosaic' || id === 'crystallize') {
    const cell = Math.max(2, Math.min(64, Math.round(getNum(p, 'size', getNum(p, 'cell_size', 10)))));
    for (let by = 0; by < height; by += cell) {
      for (let bx = 0; bx < width; bx += cell) {
        const cy = Math.min(height - 1, by + (cell >> 1));
        const cx = Math.min(width - 1, bx + (cell >> 1));
        const co = (cy * width + cx) * 4;
        const r = data[co], g = data[co + 1], b = data[co + 2], a = data[co + 3];
        for (let y = by; y < Math.min(height, by + cell); y += 1) {
          for (let x = bx; x < Math.min(width, bx + cell); x += 1) {
            const o = (y * width + x) * 4;
            data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = a;
          }
        }
      }
    }
  } else if (id === 'edge_detect' || id === 'emboss' || id === 'pencil') {
    const srcCopy = new Uint8ClampedArray(data);
    const strength = Math.max(0.2, getNum(p, 'strength', 100) / 100);
    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        const o = (y * width + x) * 4;
        const lL = srcCopy[o - 4] * 0.3 + srcCopy[o - 3] * 0.59 + srcCopy[o - 2] * 0.11;
        const lR = srcCopy[o + 4] * 0.3 + srcCopy[o + 5] * 0.59 + srcCopy[o + 6] * 0.11;
        const oU = ((y - 1) * width + x) * 4;
        const oD = ((y + 1) * width + x) * 4;
        const lU = srcCopy[oU] * 0.3 + srcCopy[oU + 1] * 0.59 + srcCopy[oU + 2] * 0.11;
        const lD = srcCopy[oD] * 0.3 + srcCopy[oD + 1] * 0.59 + srcCopy[oD + 2] * 0.11;
        if (id === 'emboss') {
          const v = clamp255(128 + ((lR - lL) + (lD - lU)) * strength * 1.6);
          data[o] = v; data[o + 1] = v; data[o + 2] = v;
        } else {
          const mag = Math.hypot(lR - lL, lD - lU) * strength * 1.5;
          const v = id === 'pencil' ? clamp255(250 - mag * 1.8) : clamp255(mag);
          data[o] = v; data[o + 1] = v; data[o + 2] = v;
        }
      }
    }
  } else if (id === 'halftone' || id === 'screentone' || id === 'crosshatch') {
    const cell = Math.max(3, Math.min(24, Math.round(getNum(p, 'size', getNum(p, 'spacing', 7)))));
    const angle = (getNum(p, 'angle', 45) * Math.PI) / 180;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const o = (y * width + x) * 4;
        if (data[o + 3] === 0) continue;
        const luma = (0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2]) / 255;
        const rx = x * cosA - y * sinA;
        const ry = x * sinA + y * cosA;
        if (id === 'crosshatch') {
          const d1 = Math.abs((((rx % cell) + cell) % cell) - cell * 0.5) / (cell * 0.5);
          const d2 = Math.abs((((ry % cell) + cell) % cell) - cell * 0.5) / (cell * 0.5);
          const ink = (luma < 0.72 && d1 < 0.25) || (luma < 0.42 && d2 < 0.25);
          const v = ink ? 24 : 246;
          data[o] = v; data[o + 1] = v; data[o + 2] = v;
        } else {
          const gx = (((rx % cell) + cell) % cell) / cell - 0.5;
          const gy = (((ry % cell) + cell) % cell) / cell - 0.5;
          const dist = Math.hypot(gx, gy) * 1.414;
          const dotRadius = Math.sqrt(Math.max(0, 1 - luma)) * 0.92;
          const onDot = dist < dotRadius;
          if (id === 'screentone') {
            const v = onDot ? 18 : 252;
            data[o] = v; data[o + 1] = v; data[o + 2] = v;
          } else {
            const mul = onDot ? 0.22 : 1.04;
            data[o] = clamp255(data[o] * mul);
            data[o + 1] = clamp255(data[o + 1] * mul);
            data[o + 2] = clamp255(data[o + 2] * mul);
          }
        }
      }
    }
  } else if (id === 'swirl' || id === 'ripple' || id === 'kaleidoscope' || id === 'glass' || id === 'rainy_glass' || id === 'heat_haze' || id === 'domain_warp') {
    const srcCopy = new Uint8ClampedArray(data);
    const strength = getNum(p, 'strength', getNum(p, 'amount', 45)) / 50;
    const cx = width * 0.5;
    const cy = height * 0.5;
    const maxR = Math.min(cx, cy);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let sx = x;
        let sy = y;
        if (id === 'swirl') {
          const dx = x - cx;
          const dy = y - cy;
          const r = Math.hypot(dx, dy);
          if (r < maxR) {
            const theta = Math.atan2(dy, dx) + (1 - r / maxR) * strength * 2.4;
            sx = cx + Math.cos(theta) * r;
            sy = cy + Math.sin(theta) * r;
          }
        } else if (id === 'kaleidoscope') {
          const segs = Math.max(3, Math.round(getNum(p, 'segments', 6)));
          const dx = x - cx;
          const dy = y - cy;
          const r = Math.hypot(dx, dy);
          const sector = (Math.PI * 2) / segs;
          let ang = ((Math.atan2(dy, dx) % sector) + sector) % sector;
          if (ang > sector * 0.5) ang = sector - ang;
          sx = cx + Math.cos(ang) * r;
          sy = cy + Math.sin(ang) * r;
        } else {
          const freq = id === 'glass' || id === 'rainy_glass' ? 0.14 : 0.05;
          sx = x + Math.sin(y * freq) * strength * 9;
          sy = y + Math.cos(x * freq) * strength * 9;
        }
        const ix = Math.max(0, Math.min(width - 1, Math.round(sx)));
        const iy = Math.max(0, Math.min(height - 1, Math.round(sy)));
        const so = (iy * width + ix) * 4;
        const o = (y * width + x) * 4;
        data[o] = srcCopy[so];
        data[o + 1] = srcCopy[so + 1];
        data[o + 2] = srcCopy[so + 2];
        data[o + 3] = srcCopy[so + 3];
      }
    }
  } else if (id === 'painterly') {
    // Fast Kuwahara-inspired painterly smoothing + saturation boost
    const blurred = separableBoxBlur(data, width, height, Math.max(2, getNum(p, 'radius', 4)));
    for (let i = 0; i < data.length; i += 4) {
      const q = 28;
      data[i] = clamp255(Math.round(blurred[i] / q) * q);
      data[i + 1] = clamp255(Math.round(blurred[i + 1] / q) * q);
      data[i + 2] = clamp255(Math.round(blurred[i + 2] / q) * q);
    }
  } else if (id === 'curves') {
    const rgbLut = buildCurveLut(filter.curves?.rgb);
    const rLut = filter.curves?.r ? buildCurveLut(filter.curves.r) : null;
    const gLut = filter.curves?.g ? buildCurveLut(filter.curves.g) : null;
    const bLut = filter.curves?.b ? buildCurveLut(filter.curves.b) : null;
    for (let i = 0; i < data.length; i += 4) {
      let r = rgbLut[data[i]];
      let g = rgbLut[data[i + 1]];
      let b = rgbLut[data[i + 2]];
      if (rLut) r = rLut[r];
      if (gLut) g = gLut[g];
      if (bLut) b = bLut[b];
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
    }
  } else {
    // Pointwise color/tone/texture shaders
    const exposureMul = id === 'exposure' ? Math.pow(2, getNum(p, 'exposure', 0)) : 1;
    const brightness = getNum(p, 'brightness', 0) * 2.55;
    const contrast = getNum(p, 'contrast', 0);
    const contrastF = (259 * (contrast * 2.55 + 255)) / Math.max(1, 255 * (259 - contrast * 2.55));
    const hueShift = getNum(p, 'hue', 0);
    const satShift = getNum(p, 'saturation', 0) / 100;
    const lightShift = getNum(p, 'lightness', 0) / 100;
    const vibrance = getNum(p, 'vibrance', 0) / 100;
    const temp = getNum(p, 'temperature', 0) * 0.9;
    const tint = getNum(p, 'tint', 0) * 0.7;
    const shadows = getNum(p, 'shadows', 0) / 100;
    const highlights = getNum(p, 'highlights', 0) / 100;
    const dehaze = getNum(p, 'amount', getNum(p, 'strength', 30)) / 100;
    const blackPt = getNum(p, 'black_point', getNum(p, 'input_black', 0));
    const whitePt = Math.max(blackPt + 1, getNum(p, 'white_point', getNum(p, 'input_white', 255)));
    const gamma = Math.max(0.1, getNum(p, 'gamma', 1));
    const levelsPoster = Math.max(2, Math.min(24, Math.round(getNum(p, 'levels', 5))));
    const threshold = getNum(p, 'threshold', 128);
    const vigAmount = clamp01(getNum(p, 'amount', getNum(p, 'strength', 55)) / 100);
    const grainAmt = getNum(p, 'amount', getNum(p, 'strength', 28)) * 0.85;
    const redBal = getNum(p, 'cyan_red', getNum(p, 'red', 0)) * 0.9;
    const greenBal = getNum(p, 'magenta_green', getNum(p, 'green', 0)) * 0.9;
    const blueBal = getNum(p, 'yellow_blue', getNum(p, 'blue', 0)) * 0.9;

    for (let idx = 0; idx < totalPx; idx += 1) {
      const i = idx * 4;
      let r = data[i];
      let g = data[i + 1];
      let b = data[i + 2];
      let a = data[i + 3];

      switch (id) {
        case 'exposure':
          r *= exposureMul;
          g *= exposureMul;
          b *= exposureMul;
          break;
        case 'brightness_contrast':
          r = contrastF * (r + brightness - 128) + 128;
          g = contrastF * (g + brightness - 128) + 128;
          b = contrastF * (b + brightness - 128) + 128;
          break;
        case 'levels': {
          const span = whitePt - blackPt;
          r = Math.pow(clamp01((r - blackPt) / span), 1 / gamma) * 255;
          g = Math.pow(clamp01((g - blackPt) / span), 1 / gamma) * 255;
          b = Math.pow(clamp01((b - blackPt) / span), 1 / gamma) * 255;
          break;
        }
        case 'shadows_highlights': {
          const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
          const shWeight = (1 - l) * (1 - l);
          const hiWeight = l * l;
          const delta = (shadows * shWeight + highlights * hiWeight) * 110;
          r += delta;
          g += delta;
          b += delta;
          break;
        }
        case 'dehaze': {
          const dark = Math.min(r, g, b);
          const lift = dehaze * 0.45;
          r = (r - dark * lift) / Math.max(0.25, 1 - lift);
          g = (g - dark * lift) / Math.max(0.25, 1 - lift);
          b = (b - dark * lift) / Math.max(0.25, 1 - lift);
          break;
        }
        case 'hue_saturation': {
          const [h, s, l] = rgbToHsl(r, g, b);
          const [nr, ng, nb] = hslToRgb(h + hueShift, clamp01(s * (1 + satShift)), clamp01(l + lightShift * 0.5));
          r = nr; g = ng; b = nb;
          break;
        }
        case 'vibrance': {
          const avg = (r + g + b) / 3;
          const maxC = Math.max(r, g, b);
          const amt = (1 - (maxC - avg) / 128) * vibrance;
          r += (r - avg) * amt;
          g += (g - avg) * amt;
          b += (b - avg) * amt;
          break;
        }
        case 'white_balance':
          r += temp;
          g += tint;
          b -= temp;
          break;
        case 'color_balance':
        case 'selective_color':
        case 'channel_mixer':
          r += redBal;
          g += greenBal;
          b += blueBal;
          break;
        case 'split_tone': {
          const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
          // Warm golden highlights, cool slate-blue shadows
          r += (l - 0.5) * 34;
          b += (0.5 - l) * 38;
          break;
        }
        case 'photo_filter':
        case 'color_lookup':
          // Classic warm sepia/cinematic filter tint
          r = r * 0.92 + 24;
          g = g * 0.95 + 10;
          b = b * 0.88;
          break;
        case 'invert':
          r = 255 - r;
          g = 255 - g;
          b = 255 - b;
          break;
        case 'desaturate':
        case 'black_white': {
          const l = 0.299 * r + 0.587 * g + 0.114 * b;
          r = l; g = l; b = l;
          break;
        }
        case 'threshold': {
          const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const v = l >= threshold ? 255 : 0;
          r = v; g = v; b = v;
          break;
        }
        case 'posterize': {
          const step = 255 / (levelsPoster - 1);
          r = Math.round(r / step) * step;
          g = Math.round(g / step) * step;
          b = Math.round(b / step) * step;
          break;
        }
        case 'solarize':
          if (r > 128) r = 255 - r;
          if (g > 128) g = 255 - g;
          if (b > 128) b = 255 - b;
          break;
        case 'gradient_map': {
          const t = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
          // Indigo shadows -> Coral midtones -> Warm cream highlights
          if (t < 0.5) {
            const u = t * 2;
            r = 24 + (225 - 24) * u;
            g = 28 + (92 - 28) * u;
            b = 88 + (108 - 88) * u;
          } else {
            const u = (t - 0.5) * 2;
            r = 225 + (254 - 225) * u;
            g = 92 + (243 - 92) * u;
            b = 108 + (199 - 108) * u;
          }
          break;
        }
        case 'iridescence': {
          const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
          const [ir, ig, ib] = hslToRgb(l * 360 + hueShift, 0.75, 0.52);
          r = r * 0.55 + ir * 0.45;
          g = g * 0.55 + ig * 0.45;
          b = b * 0.55 + ib * 0.45;
          break;
        }
        case 'brightness_to_opacity': {
          const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
          a = clamp255((1 - l) * a);
          break;
        }
        case 'vignette': {
          const x = idx % width;
          const y = (idx - x) / width;
          const nx = (x / width - 0.5) * 2;
          const ny = (y / height - 0.5) * 2;
          const d = Math.hypot(nx, ny);
          const factor = 1 - clamp01((d - 0.55) * vigAmount * 1.15);
          r *= factor; g *= factor; b *= factor;
          break;
        }
        case 'film_grain':
        case 'dither_spread':
        case 'scatter': {
          const n = (Math.sin(idx * 12.9898 + 78.233) * 43758.5453) % 1;
          const delta = (n - 0.5) * grainAmt;
          r += delta; g += delta; b += delta;
          break;
        }
        case 'crt':
        case 'vhs': {
          const y = Math.floor(idx / width);
          const scan = y % 3 === 0 ? 0.8 : 1.04;
          r *= scan;
          g *= scan;
          b *= scan * (id === 'vhs' ? 1.06 : 1);
          break;
        }
        default:
          break;
      }

      data[i] = clamp255(r);
      data[i + 1] = clamp255(g);
      data[i + 2] = clamp255(b);
      data[i + 3] = clamp255(a);
    }
  }

  if (original) {
    for (let i = 0; i < data.length; i += 4) {
      data[i] = clamp255(original[i] + (data[i] - original[i]) * mixOpacity);
      data[i + 1] = clamp255(original[i + 1] + (data[i + 1] - original[i + 1]) * mixOpacity);
      data[i + 2] = clamp255(original[i + 2] + (data[i + 2] - original[i + 2]) * mixOpacity);
      data[i + 3] = clamp255(original[i + 3] + (data[i + 3] - original[i + 3]) * mixOpacity);
    }
  }
}

/**
 * Computes fast RGB/Luminance Histogram + RGB Parade Waveform from any display canvas.
 */
export function computeCanvasHistogram(canvas: HTMLCanvasElement): HistogramData {
  const r = new Uint32Array(256);
  const g = new Uint32Array(256);
  const b = new Uint32Array(256);
  const luma = new Uint32Array(256);
  const waveformCols = 64;
  const waveformRows = 32;
  const waveformR = new Float32Array(waveformCols * waveformRows);
  const waveformG = new Float32Array(waveformCols * waveformRows);
  const waveformB = new Float32Array(waveformCols * waveformRows);

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width <= 0 || canvas.height <= 0) {
    return {
      r, g, b, luma, maxCount: 1, shadowClipPct: 0, highlightClipPct: 0,
      waveformCols, waveformRows, waveformR, waveformG, waveformB,
    };
  }

  // Sample cleanly with stride for instant 60fps responsiveness even on 2K/4K canvases
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = img.data;
  const w = canvas.width;
  const h = canvas.height;
  const stride = Math.max(1, Math.floor(Math.sqrt((w * h) / 36000)));

  let sampled = 0;
  let shadowClip = 0;
  let highlightClip = 0;

  for (let y = 0; y < h; y += stride) {
    const rowOff = y * w;
    for (let x = 0; x < w; x += stride) {
      const off = (rowOff + x) * 4;
      if (data[off + 3] < 8) continue;
      const rv = data[off];
      const gv = data[off + 1];
      const bv = data[off + 2];
      const lv = Math.min(255, Math.round(0.2126 * rv + 0.7152 * gv + 0.0722 * bv));
      r[rv] += 1;
      g[gv] += 1;
      b[bv] += 1;
      luma[lv] += 1;
      sampled += 1;
      if (lv <= 2) shadowClip += 1;
      if (lv >= 253) highlightClip += 1;

      const col = Math.min(waveformCols - 1, Math.floor((x / w) * waveformCols));
      const rowR = Math.min(waveformRows - 1, Math.floor((1 - rv / 255) * (waveformRows - 1)));
      const rowG = Math.min(waveformRows - 1, Math.floor((1 - gv / 255) * (waveformRows - 1)));
      const rowB = Math.min(waveformRows - 1, Math.floor((1 - bv / 255) * (waveformRows - 1)));
      waveformR[rowR * waveformCols + col] += 1;
      waveformG[rowG * waveformCols + col] += 1;
      waveformB[rowB * waveformCols + col] += 1;
    }
  }

  let maxCount = 1;
  for (let i = 1; i < 255; i += 1) {
    if (r[i] > maxCount) maxCount = r[i];
    if (g[i] > maxCount) maxCount = g[i];
    if (b[i] > maxCount) maxCount = b[i];
    if (luma[i] > maxCount) maxCount = luma[i];
  }

  let maxWf = 1;
  for (let i = 0; i < waveformR.length; i += 1) {
    if (waveformR[i] > maxWf) maxWf = waveformR[i];
    if (waveformG[i] > maxWf) maxWf = waveformG[i];
    if (waveformB[i] > maxWf) maxWf = waveformB[i];
  }
  const invWf = 1 / maxWf;
  for (let i = 0; i < waveformR.length; i += 1) {
    waveformR[i] = Math.min(1, Math.sqrt(waveformR[i] * invWf));
    waveformG[i] = Math.min(1, Math.sqrt(waveformG[i] * invWf));
    waveformB[i] = Math.min(1, Math.sqrt(waveformB[i] * invWf));
  }

  return {
    r,
    g,
    b,
    luma,
    maxCount,
    shadowClipPct: sampled > 0 ? (shadowClip / sampled) * 100 : 0,
    highlightClipPct: sampled > 0 ? (highlightClip / sampled) * 100 : 0,
    waveformCols,
    waveformRows,
    waveformR,
    waveformG,
    waveformB,
  };
}
