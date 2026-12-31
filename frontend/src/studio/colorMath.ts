/**
 * Spectral pigment mixing (5-band Kubelka-Munk), Oklab/OKLCH perceptual color space,
 * and harmonic palette math for Anva Pro Studio.
 */

const REFLECTANCE_FLOOR = 1e-4;
const LUMA: readonly [number, number, number] = [0.2126, 0.7152, 0.0722];

const BASIS_R: readonly number[] = [0.0242014, 0.0058148, 0.0105688, 0.3059982, 0.9260437];
const BASIS_G: readonly number[] = [0.0220395, 0.6094957, 0.9608113, 0.6835389, 0.059497];
const BASIS_B: readonly number[] = [0.9537591, 0.3846895, 0.0286199, 0.0104629, 0.0144593];
const WEIGHT_R: readonly number[] = [0.0382149, -0.1241112, -0.2177113, 0.3307818, 0.9728257];
const WEIGHT_G: readonly number[] = [-0.0754528, 0.119048, 0.8992253, 0.0988971, -0.0417175];
const WEIGHT_B: readonly number[] = [1.005211, 0.1139055, -0.0685363, -0.036407, -0.0141732];

export type ColorMixSpace = 'Paint' | 'Oklab' | 'LinearRgb' | 'Classic';

export interface OklchColor {
  /** Perceptual lightness 0..1 */
  l: number;
  /** Chroma 0..0.37 */
  c: number;
  /** Hue angle in degrees 0..360 */
  h: number;
}

export function srgbChannelToLinear(c: number): number {
  const v = Math.max(0, Math.min(1, c));
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function linearChannelToSrgb(v: number): number {
  const c = Math.max(0, Math.min(1, v));
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

export function rgb255ToLinear(r: number, g: number, b: number): [number, number, number] {
  return [srgbChannelToLinear(r / 255), srgbChannelToLinear(g / 255), srgbChannelToLinear(b / 255)];
}

export function linearToRgb255(r: number, g: number, b: number): [number, number, number] {
  return [
    Math.round(linearChannelToSrgb(r) * 255),
    Math.round(linearChannelToSrgb(g) * 255),
    Math.round(linearChannelToSrgb(b) * 255),
  ];
}

// ---------- 5-Band Kubelka-Munk Spectral Pigment Mixing ----------

interface PigmentSpectrum {
  ks: [number, number, number, number, number];
  residual: [number, number, number];
  strength: number;
}

function projectSpectrum(refl: readonly number[]): [number, number, number] {
  let r = 0;
  let g = 0;
  let b = 0;
  for (let i = 0; i < 5; i += 1) {
    r += WEIGHT_R[i] * refl[i];
    g += WEIGHT_G[i] * refl[i];
    b += WEIGHT_B[i] * refl[i];
  }
  return [r, g, b];
}

function ksFromReflectance(refl: number): number {
  return 0.5 * (1 / refl + refl) - 1;
}

function reflectanceFromKs(ks: number): number {
  const k = Math.max(0, ks);
  return 1 / (1 + k + Math.sqrt(k * (k + 2)));
}

function linearSrgbToPigment(rgb: readonly [number, number, number]): PigmentSpectrum {
  const cr = Math.max(0, Math.min(1, rgb[0]));
  const cg = Math.max(0, Math.min(1, rgb[1]));
  const cb = Math.max(0, Math.min(1, rgb[2]));
  const raw = [0, 0, 0, 0, 0];
  const refl = [0, 0, 0, 0, 0];
  const shift = [0, 0, 0, 0, 0];
  for (let i = 0; i < 5; i += 1) {
    raw[i] = cr * BASIS_R[i] + cg * BASIS_G[i] + cb * BASIS_B[i];
    refl[i] = Math.max(REFLECTANCE_FLOOR, raw[i]);
    shift[i] = refl[i] - raw[i];
  }
  const floorShift = projectSpectrum(shift);
  const luma = LUMA[0] * cr + LUMA[1] * cg + LUMA[2] * cb;
  return {
    ks: [
      ksFromReflectance(refl[0]),
      ksFromReflectance(refl[1]),
      ksFromReflectance(refl[2]),
      ksFromReflectance(refl[3]),
      ksFromReflectance(refl[4]),
    ],
    residual: [
      rgb[0] - cr - floorShift[0],
      rgb[1] - cg - floorShift[1],
      rgb[2] - cb - floorShift[2],
    ],
    strength: Math.max(REFLECTANCE_FLOOR, luma),
  };
}

/**
 * Mixes two linear sRGB colors using the 5-band Kubelka-Munk spectral pigment model.
 * Blue (#002185) + Yellow (#FCD200) -> Natural Green (#3D933E).
 */
export function mixPaintLinearSrgb(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number
): [number, number, number] {
  if (t <= 0 || (a[0] === b[0] && a[1] === b[1] && a[2] === b[2])) {
    return [a[0], a[1], a[2]];
  }
  if (t >= 1) {
    return [b[0], b[1], b[2]];
  }
  const pa = linearSrgbToPigment(a);
  const pb = linearSrgbToPigment(b);
  const omt = 1 - t;
  const wa = pa.strength * omt * omt;
  const wb = pb.strength * t * t;
  const invTotal = 1 / (wa + wb);
  const mixedRefl = [0, 0, 0, 0, 0];
  for (let i = 0; i < 5; i += 1) {
    mixedRefl[i] = reflectanceFromKs((pa.ks[i] * wa + pb.ks[i] * wb) * invTotal);
  }
  const projected = projectSpectrum(mixedRefl);
  return [
    projected[0] + (pa.residual[0] * wa + pb.residual[0] * wb) * invTotal,
    projected[1] + (pa.residual[1] * wa + pb.residual[1] * wb) * invTotal,
    projected[2] + (pa.residual[2] * wa + pb.residual[2] * wb) * invTotal,
  ];
}

// ---------- Oklab & OKLCH (Björn Ottosson exact matrices) ----------

export function linearSrgbToOklab(rgb: readonly [number, number, number]): [number, number, number] {
  const [r, g, b] = rgb;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function oklabToLinearSrgb(lab: readonly [number, number, number]): [number, number, number] {
  const [L, a, b] = lab;
  const l = L + 0.3963377774 * a + 0.2158037573 * b;
  const m = L - 0.1055613458 * a - 0.0638541728 * b;
  const s = L - 0.0894841775 * a - 1.291485548 * b;
  const ll = l * l * l;
  const mm = m * m * m;
  const ss = s * s * s;
  return [
    4.0767416621 * ll - 3.3077115913 * mm + 0.2309699292 * ss,
    -1.2684380046 * ll + 2.6097574011 * mm - 0.3413193965 * ss,
    -0.0041960863 * ll - 0.7034186147 * mm + 1.707614701 * ss,
  ];
}

export function rgb255ToOklch(r: number, g: number, b: number): OklchColor {
  const [L, a, ob] = linearSrgbToOklab(rgb255ToLinear(r, g, b));
  const c = Math.hypot(a, ob);
  let h = (Math.atan2(ob, a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return {
    l: Math.max(0, Math.min(1, L)),
    c: Math.max(0, c),
    h: c < 1e-5 ? 0 : h,
  };
}

export function isLinearSrgbInGamut(rgb: readonly [number, number, number]): boolean {
  return (
    rgb[0] >= -0.0005 &&
    rgb[0] <= 1.0005 &&
    rgb[1] >= -0.0005 &&
    rgb[1] <= 1.0005 &&
    rgb[2] >= -0.0005 &&
    rgb[2] <= 1.0005
  );
}

/**
 * Finds the maximum in-gamut sRGB chroma for a given OKLCH lightness L and hue H (degrees).
 */
export function maxOklchChromaInSrgb(l: number, hDeg: number): number {
  const lc = Math.max(0, Math.min(1, l));
  if (lc <= 0.001 || lc >= 0.999) return 0;
  const rad = (hDeg * Math.PI) / 180;
  const cosH = Math.cos(rad);
  const sinH = Math.sin(rad);
  let lo = 0;
  let hi = 0.38;
  for (let i = 0; i < 14; i += 1) {
    const mid = (lo + hi) * 0.5;
    const rgb = oklabToLinearSrgb([lc, mid * cosH, mid * sinH]);
    if (isLinearSrgbInGamut(rgb)) lo = mid;
    else hi = mid;
  }
  return lo;
}

export function oklchToRgb255(l: number, c: number, hDeg: number): [number, number, number] {
  const lc = Math.max(0, Math.min(1, l));
  const rad = (hDeg * Math.PI) / 180;
  let cc = Math.max(0, c);
  let lin = oklabToLinearSrgb([lc, cc * Math.cos(rad), cc * Math.sin(rad)]);
  if (!isLinearSrgbInGamut(lin)) {
    const maxC = maxOklchChromaInSrgb(lc, hDeg);
    cc = Math.min(cc, maxC);
    lin = oklabToLinearSrgb([lc, cc * Math.cos(rad), cc * Math.sin(rad)]);
  }
  return linearToRgb255(lin[0], lin[1], lin[2]);
}

export function hexToOklch(hex: string): OklchColor {
  const clean = hex.trim().replace(/^#/, '');
  let r = 17;
  let g = 24;
  let b = 39;
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    r = parseInt(clean.slice(0, 2), 16);
    g = parseInt(clean.slice(2, 4), 16);
    b = parseInt(clean.slice(4, 6), 16);
  }
  return rgb255ToOklch(r, g, b);
}

export function oklchToHex(l: number, c: number, hDeg: number): string {
  const [r, g, b] = oklchToRgb255(l, c, hDeg);
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/**
 * Mixes two 8-bit sRGB colors in the requested brush color mixing space:
 * - 'Paint': 5-band Kubelka-Munk spectral pigment mixing (authentic oil/gouache/watercolor!)
 * - 'Oklab': Perceptually smooth chromatic interpolation
 * - 'LinearRgb': Physically linear light blend
 * - 'Classic': Direct sRGB interpolation
 */
export function mixRgb255(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
  space: ColorMixSpace = 'Paint'
): [number, number, number] {
  const tt = Math.max(0, Math.min(1, t));
  if (tt <= 0) return [a[0], a[1], a[2]];
  if (tt >= 1) return [b[0], b[1], b[2]];

  if (space === 'Classic') {
    return [
      Math.round(a[0] + (b[0] - a[0]) * tt),
      Math.round(a[1] + (b[1] - a[1]) * tt),
      Math.round(a[2] + (b[2] - a[2]) * tt),
    ];
  }

  const la = rgb255ToLinear(a[0], a[1], a[2]);
  const lb = rgb255ToLinear(b[0], b[1], b[2]);

  if (space === 'LinearRgb') {
    return linearToRgb255(
      la[0] + (lb[0] - la[0]) * tt,
      la[1] + (lb[1] - la[1]) * tt,
      la[2] + (lb[2] - la[2]) * tt
    );
  }

  if (space === 'Oklab') {
    const oa = linearSrgbToOklab(la);
    const ob = linearSrgbToOklab(lb);
    const mixed = oklabToLinearSrgb([
      oa[0] + (ob[0] - oa[0]) * tt,
      oa[1] + (ob[1] - oa[1]) * tt,
      oa[2] + (ob[2] - oa[2]) * tt,
    ]);
    return linearToRgb255(mixed[0], mixed[1], mixed[2]);
  }

  const spectral = mixPaintLinearSrgb(la, lb, tt);
  return linearToRgb255(spectral[0], spectral[1], spectral[2]);
}

/**
 * Applies small OKLCH jitter (for per-stamp or per-stroke color dynamics).
 */
export function applyColorJitterRgb255(
  rgb: readonly [number, number, number],
  hueJitter: number,
  satJitter: number,
  lightJitter: number,
  rand1: number,
  rand2: number,
  rand3: number
): [number, number, number] {
  if (hueJitter <= 0.001 && satJitter <= 0.001 && lightJitter <= 0.001) {
    return [rgb[0], rgb[1], rgb[2]];
  }
  const oklch = rgb255ToOklch(rgb[0], rgb[1], rgb[2]);
  const nextH = (oklch.h + (rand1 * 2 - 1) * hueJitter * 180 + 360) % 360;
  const nextC = Math.max(0, oklch.c + (rand2 * 2 - 1) * satJitter * 0.14);
  const nextL = Math.max(0.02, Math.min(0.98, oklch.l + (rand3 * 2 - 1) * lightJitter * 0.25));
  return oklchToRgb255(nextL, nextC, nextH);
}

export type HarmonyMode =
  | 'complementary'
  | 'analogous'
  | 'triadic'
  | 'split'
  | 'tetradic';

export function getOklchHarmonies(hex: string, mode: HarmonyMode): string[] {
  const base = hexToOklch(hex);
  const offsets: Record<HarmonyMode, number[]> = {
    complementary: [0, 180],
    analogous: [-30, 0, 30],
    triadic: [0, 120, 240],
    split: [0, 150, 210],
    tetradic: [0, 90, 180, 270],
  };
  return offsets[mode].map((deg) =>
    oklchToHex(base.l, Math.max(0.03, base.c), (base.h + deg + 360) % 360)
  );
}

export interface StudioPalettePreset {
  id: string;
  nameVi: string;
  colors: string[];
}

export const STUDIO_COLOR_PALETTES: readonly StudioPalettePreset[] = [
  {
    id: 'anva-essential',
    nameVi: 'Cơ bản Anva',
    colors: [
      '#111827', '#334155', '#64748B', '#CBD5E1', '#FFFFFF',
      '#1D4ED8', '#2563EB', '#38BDF8', '#0EA5E9', '#06B6D4',
      '#EF4444', '#F97316', '#FACC15', '#22C55E', '#10B981',
      '#8B5CF6', '#EC4899', '#F43F5E', '#A16207', '#78350F',
    ],
  },
  {
    id: 'oil-master',
    nameVi: 'Sơn dầu Cổ điển',
    colors: [
      '#002185', '#1B3B6F', '#2A6F97', '#3D933E', '#556B2F',
      '#FCD200', '#E09F3E', '#D1495B', '#9E2A2B', '#540B0E',
      '#FFF3B0', '#E8B98F', '#C68B59', '#8C5A3C', '#5A2E1A',
      '#F8F9FA', '#CED4DA', '#6C757D', '#343A40', '#161A1D',
    ],
  },
  {
    id: 'watercolor-botanical',
    nameVi: 'Màu nước Thực vật',
    colors: [
      '#264653', '#2A9D8F', '#52B788', '#95D5B2', '#D8F3DC',
      '#E9C46A', '#F4A261', '#E76F51', '#E5989B', '#B5838D',
      '#6D6875', '#457B9D', '#A8DADC', '#F1FAEE', '#FFF1E6',
      '#DDBEA9', '#CB997E', '#A5A58D', '#6B705C', '#3F4238',
    ],
  },
  {
    id: 'skin-portraits',
    nameVi: 'Tông da Chân dung',
    colors: [
      '#FFF1E6', '#FDE2CC', '#F7C9A9', '#EEB28C', '#E09A72',
      '#CE8158', '#B86A42', '#9B5332', '#7D3F24', '#5C2C18',
      '#F6B8B8', '#E58E8E', '#C9666A', '#A84852', '#7E2E3B',
      '#D7C4B7', '#B29688', '#8B6E63', '#614A44', '#382926',
    ],
  },
  {
    id: 'manga-ink-tones',
    nameVi: 'Mực & Manga Tones',
    colors: [
      '#09090B', '#18181B', '#27272A', '#3F3F46', '#52525B',
      '#71717A', '#A1A1AA', '#D4D4D8', '#E4E4E7', '#FAFAFA',
      '#1E293B', '#334155', '#475569', '#94A3B8', '#E2E8F0',
      '#0F172A', '#1E3A8A', '#3B82F6', '#DC2626', '#F59E0B',
    ],
  },
];
