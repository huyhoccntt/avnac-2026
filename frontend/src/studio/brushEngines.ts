/**
 * Multi-Engine Brush Rasterizer for Anva Pro Studio.
 * Executes all 7 physical & digital brush engines:
 *   1. Dry Contact / Ink / Graphite / Charcoal / Pastel / Chalk / Stamp (with real WebP tip masks & paper grain)
 *   2. Wet Watercolor (bleed, dilution, edge darkening rim halo, pigment lifting)
 *   3. Wet Oil / Acrylic / Gouache Paint Mixing (paint load reservoir, color pickup, 5-band Kubelka-Munk spectral mixing)
 *   4. Smudge & Blender (13 blender kinds: Soft, Blur, Bristle, Knife, Hue, Painterly, Grainy, Scatter, Sharpen, Marbling, Comb, Crystal, Dither)
 *   5. Liquify Deformation (Push, Twirl CW/CCW, Pinch, Expand, Crystals, Edge, Reconstruct)
 *   6. Photo Retouch (Clone Stamp, Healing Brush, Spot Healing, Dodge & Burn)
 *   7. Precision Eraser (1px crisp pixel eraser, soft, kneaded, block, chamois, paper towel)
 */

import {
  getBrushTextureDataSync,
  getBrushTipImageSync,
  type StudioBrushPreset,
} from '../services/proStudioAssets';
import {
  applyColorJitterRgb255,
  mixRgb255,
  type ColorMixSpace,
} from './colorMath';
import { getPaperHeightfield, samplePaperHeight } from './paperTextures';
import {
  evaluateBrushMappings,
  evaluateStartTaper,
  evaluateStrokeTaper,
  evaluateStylusTilt,
  type TiltCalibrationState,
} from './pressureDynamics';

export interface StudioStrokePoint {
  x: number;
  y: number;
  pressure: number; // 0..1 (already passed through PressureResponseCurve)
  tiltX?: number;
  tiltY?: number;
  twist?: number;
  speedPxPerSec?: number;
  isPen?: boolean;
}

export interface BrushOverrideSettings {
  size: number;
  strength: number; // flow / application 0..1
  opacity: number; // stroke cap 0..1
  hardness: number; // 0..1
  spacing: number; // 0.02..1.5
  paintLoad: number; // 0..1 (oil / wet paint load)
  colorPickup: number; // 0..1 (oil / wet mix pickup / pull)
  waterLoad: number; // 0..1 (watercolor dilution / wetness)
  wetEdge: number; // 0..1 (watercolor edge darkening)
  grainDepth: number; // 0..1 (paper tooth catch)
  mixSpace: ColorMixSpace;
  taperMode?: 'Off' | 'Auto' | 'Fixed' | 'Proportional';
  pressureEnabled: boolean;
  tiltCalibration: TiltCalibrationState;
  retouchRange?: 'shadows' | 'midtones' | 'highlights';
  retouchMode?: 'dodge' | 'burn';
}

export interface ActiveStrokeRuntime {
  strokeSeed: number;
  strokeRandom: number;
  dabIndex: number;
  distancePx: number;
  remainderPx: number;
  /** Persistent pigment carried by Oil / Wet / Smudge brush tip */
  carryRgb: [number, number, number] | null;
  carryCharge: number; // 1 -> depletes with charge_depletion
  /** Patch canvas for Smudge / Clone / Liquify */
  smudgePatch: HTMLCanvasElement | null;
  /** Pre-stroke snapshot of active layer for Liquify Reconstruct & Watercolor compositing */
  preStrokeSnapshot: ImageData | null;
  /** Watercolor accumulation scratch canvas + wetness mask */
  wcCanvas: HTMLCanvasElement | null;
  wcWetMask: Uint8Array | null;
  wcDirtyMinX: number;
  wcDirtyMinY: number;
  wcDirtyMaxX: number;
  wcDirtyMaxY: number;
  /** Tight canvas-space dirty bounding box across ALL dabs in this stroke (for dirty-rect undo!) */
  dirtyMinX: number;
  dirtyMinY: number;
  dirtyMaxX: number;
  dirtyMaxY: number;
  /** Recorded stroke trajectory used to apply exact both-end calligraphic taper on pointer-up */
  recordedSegments: Array<{ from: StudioStrokePoint; to: StudioStrokePoint }>;
  /** Clone / Heal source offset */
  cloneDelta: { dx: number; dy: number } | null;
}

export function createStrokeRuntime(seed = Date.now() & 0xffffff): ActiveStrokeRuntime {
  const s = (Math.sin(seed * 12.9898) * 43758.5453) % 1;
  return {
    strokeSeed: seed,
    strokeRandom: s < 0 ? s + 1 : s,
    dabIndex: 0,
    distancePx: 0,
    remainderPx: 0,
    carryRgb: null,
    carryCharge: 1,
    smudgePatch: null,
    preStrokeSnapshot: null,
    wcCanvas: null,
    wcWetMask: null,
    wcDirtyMinX: Infinity,
    wcDirtyMinY: Infinity,
    wcDirtyMaxX: -Infinity,
    wcDirtyMaxY: -Infinity,
    dirtyMinX: Infinity,
    dirtyMinY: Infinity,
    dirtyMaxX: -Infinity,
    dirtyMaxY: -Infinity,
    recordedSegments: [],
    cloneDelta: null,
  };
}

/**
 * Returns true if the active brush reads pixels directly from the target layer during a stroke
 * (Oil color pickup, Smudge, Liquify, Clone/Heal/SpotHeal, Dodge/Burn, Watercolor).
 * All other brushes (Ink, Pencil, Charcoal, Pastel, Marker, Paint w/o pickup, Stamps, Erasers)
 * can paint onto a dedicated GPU-backed live stroke canvas and merge once on pointer-up.
 */
export function needsLayerPixelReads(
  preset: StudioBrushPreset,
  overrides: BrushOverrideSettings,
  isDodgeBurnTool?: 'dodge' | 'burn'
): boolean {
  if (isDodgeBurnTool) return true;
  if (
    preset.execution === 'Liquify' ||
    preset.execution === 'Smudge' ||
    preset.execution === 'Clone' ||
    preset.execution === 'Heal' ||
    preset.execution === 'SpotHeal' ||
    preset.execution === 'Watercolor'
  ) {
    return true;
  }
  if (preset.execution === 'Erase') return false;
  return (
    preset.group === 'Oil' ||
    preset.group === 'WetPaint' ||
    overrides.colorPickup > 0.04 ||
    preset.wetMix.pull > 0.04 ||
    preset.wetMix.dilution > 0.04
  );
}

function expandRuntimeDirtyRect(
  runtime: ActiveStrokeRuntime,
  x: number,
  y: number,
  rx: number,
  ry: number,
  canvasW: number,
  canvasH: number,
  extraPad = 4
) {
  const rad = Math.ceil(Math.max(rx, ry)) + extraPad;
  const x0 = Math.max(0, Math.floor(x - rad));
  const y0 = Math.max(0, Math.floor(y - rad));
  const x1 = Math.min(canvasW, Math.ceil(x + rad));
  const y1 = Math.min(canvasH, Math.ceil(y + rad));
  if (x1 <= x0 || y1 <= y0) return;
  if (x0 < runtime.dirtyMinX) runtime.dirtyMinX = x0;
  if (y0 < runtime.dirtyMinY) runtime.dirtyMinY = y0;
  if (x1 > runtime.dirtyMaxX) runtime.dirtyMaxX = x1;
  if (y1 > runtime.dirtyMaxY) runtime.dirtyMaxY = y1;
}

function hashRand(seed: number, step: number): number {
  const v = Math.sin(seed * 12.9898 + step * 78.233) * 43758.5453123;
  return v - Math.floor(v);
}

function bucketStampDim(rawDim: number): number {
  if (rawDim <= 16) return 16;
  if (rawDim <= 32) return 32;
  if (rawDim <= 64) return 64;
  if (rawDim <= 128) return 128;
  return 256;
}

function setLruCache<K, V>(map: Map<K, V>, key: K, value: V, maxEntries: number) {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  while (map.size > maxEntries) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

/**
 * Reusable GPU-friendly brush stamp renderer with LRU caches for:
 *  - Tinted WebP alpha-mask brush tips (eliminates per-dab source-in passes)
 *  - Soft/hard analytic round dab sprites (eliminates per-dab createRadialGradient)
 *  - Pre-baked tileable GPU CanvasPattern masks for texture grain & paper tooth
 *    (replaces slow O(d^2) getImageData/putImageData CPU pixel loops on every dab)
 */
export class BrushStampRenderer {
  private scratch: HTMLCanvasElement | null = null;
  private scratchCtx: CanvasRenderingContext2D | null = null;
  private patchScratch: HTMLCanvasElement | null = null;
  private tintedTipCache = new Map<string, HTMLCanvasElement>();
  private analyticDabCache = new Map<string, HTMLCanvasElement>();
  private grainPatternCache = new Map<string, CanvasPattern | null>();
  private tipSourceIds = new WeakMap<object, number>();
  private nextTipSourceId = 1;

  private getTipSourceId(tipSource: HTMLCanvasElement | HTMLImageElement): number {
    let id = this.tipSourceIds.get(tipSource);
    if (id === undefined) {
      id = this.nextTipSourceId++;
      this.tipSourceIds.set(tipSource, id);
    }
    return id;
  }

  private ensureScratch(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
    if (typeof document === 'undefined') return null;
    const dim = Math.max(8, Math.min(512, Math.ceil(size)));
    if (!this.scratch) {
      this.scratch = document.createElement('canvas');
      this.scratch.width = dim;
      this.scratch.height = dim;
      // GPU-accelerated scratch canvas (no per-dab getImageData readbacks!)
      this.scratchCtx = this.scratch.getContext('2d');
    } else if (this.scratch.width < dim || this.scratch.height < dim) {
      const next = Math.min(512, Math.max(this.scratch.width, dim));
      this.scratch.width = next;
      this.scratch.height = next;
      this.scratchCtx = this.scratch.getContext('2d');
    }
    if (!this.scratchCtx) return null;
    return { canvas: this.scratch, ctx: this.scratchCtx };
  }

  private ensurePatch(size: number): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const dim = Math.max(8, Math.min(256, Math.ceil(size)));
    if (!this.patchScratch) {
      this.patchScratch = document.createElement('canvas');
    }
    if (this.patchScratch.width !== dim || this.patchScratch.height !== dim) {
      this.patchScratch.width = dim;
      this.patchScratch.height = dim;
    }
    return this.patchScratch;
  }

  private getOrCreateTintedTip(
    tipSource: HTMLCanvasElement | HTMLImageElement,
    drawDim: number,
    rgb: readonly [number, number, number]
  ): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const bucket = bucketStampDim(drawDim);
    const key = `${this.getTipSourceId(tipSource)}|${bucket}|${rgb[0]},${rgb[1]},${rgb[2]}`;
    const cached = this.tintedTipCache.get(key);
    if (cached) {
      // Refresh LRU order
      this.tintedTipCache.delete(key);
      this.tintedTipCache.set(key, cached);
      return cached;
    }
    const c = document.createElement('canvas');
    c.width = bucket;
    c.height = bucket;
    const cCtx = c.getContext('2d');
    if (!cCtx) return null;
    cCtx.globalCompositeOperation = 'source-over';
    cCtx.globalAlpha = 1;
    cCtx.drawImage(tipSource, 0, 0, bucket, bucket);
    cCtx.globalCompositeOperation = 'source-in';
    cCtx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
    cCtx.fillRect(0, 0, bucket, bucket);
    cCtx.globalCompositeOperation = 'source-over';
    setLruCache(this.tintedTipCache, key, c, 48);
    return c;
  }

  private getOrCreateAnalyticSprite(
    drawDim: number,
    hardness: number,
    rgb: readonly [number, number, number]
  ): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const bucket = bucketStampDim(drawDim);
    const hBucket = Math.round(Math.max(0, Math.min(1, hardness)) * 20);
    const key = `${bucket}|${hBucket}|${rgb[0]},${rgb[1]},${rgb[2]}`;
    const cached = this.analyticDabCache.get(key);
    if (cached) {
      this.analyticDabCache.delete(key);
      this.analyticDabCache.set(key, cached);
      return cached;
    }
    const c = document.createElement('canvas');
    c.width = bucket;
    c.height = bucket;
    const cCtx = c.getContext('2d');
    if (!cCtx) return null;
    const half = bucket * 0.5;
    const [r, g, b] = rgb;
    const h = hBucket / 20;
    if (h >= 0.94 || half <= 2.5) {
      cCtx.fillStyle = `rgb(${r},${g},${b})`;
      cCtx.beginPath();
      cCtx.arc(half, half, half, 0, Math.PI * 2);
      cCtx.fill();
    } else if (typeof cCtx.createRadialGradient === 'function') {
      const innerR = half * Math.max(0.02, h * 0.85);
      const grad = cCtx.createRadialGradient(half, half, innerR, half, half, half);
      grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
      grad.addColorStop(0.65, `rgba(${r},${g},${b},${0.28 + h * 0.45})`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      cCtx.fillStyle = grad;
      cCtx.beginPath();
      cCtx.arc(half, half, half, 0, Math.PI * 2);
      cCtx.fill();
    } else {
      cCtx.fillStyle = `rgb(${r},${g},${b})`;
      cCtx.fillRect(0, 0, bucket, bucket);
    }
    setLruCache(this.analyticDabCache, key, c, 48);
    return c;
  }

  /**
   * Builds and caches a tileable GPU alpha-mask CanvasPattern for texture-based grain
   * (Halftone, Crosshatch, DryInk, Charcoal, Acrylic...). Built ONCE per (texture, depth, invert).
   */
  private getOrCreateTextureGrainPattern(
    ctx: CanvasRenderingContext2D,
    grainSlug: string,
    grainTex: { data: Uint8ClampedArray; width: number; height: number },
    grainDepth: number,
    grainInvert: boolean
  ): CanvasPattern | null {
    if (typeof document === 'undefined' || typeof ctx.createPattern !== 'function') return null;
    const depthBucket = Math.round(Math.max(0, Math.min(1, grainDepth)) * 12);
    const key = `tex|${grainSlug}|${depthBucket}|${grainInvert ? 1 : 0}`;
    if (this.grainPatternCache.has(key)) {
      const hit = this.grainPatternCache.get(key) ?? null;
      this.grainPatternCache.delete(key);
      this.grainPatternCache.set(key, hit);
      return hit;
    }

    const gW = grainTex.width;
    const gH = grainTex.height;
    const tile = document.createElement('canvas');
    tile.width = gW;
    tile.height = gH;
    const tCtx = tile.getContext('2d');
    if (!tCtx) return null;
    const outImg = tCtx.createImageData(gW, gH);
    const out = outImg.data;
    const src = grainTex.data;
    const depth = depthBucket / 12;
    const total = gW * gH;
    for (let i = 0; i < total; i += 1) {
      let gv = src[i * 4] / 255;
      if (grainInvert) gv = 1 - gv;
      const mod = Math.max(0.06, 1 - depth * (1 - gv) * 0.88);
      const off = i * 4;
      out[off] = 0;
      out[off + 1] = 0;
      out[off + 2] = 0;
      out[off + 3] = Math.round(mod * 255);
    }
    tCtx.putImageData(outImg, 0, 0);
    const pattern = ctx.createPattern(tile, 'repeat');
    setLruCache(this.grainPatternCache, key, pattern, 32);
    return pattern;
  }

  /**
   * Builds and caches a tileable GPU alpha-mask CanvasPattern from a paper heightfield
   * so dry media (pencils, charcoal, pastel) get authentic stationary tooth on GPU without
   * per-dab stipple loops or pixel readbacks!
   */
  private getOrCreatePaperGrainPattern(
    ctx: CanvasRenderingContext2D,
    paperId: string,
    grainDepth: number
  ): CanvasPattern | null {
    if (typeof document === 'undefined' || typeof ctx.createPattern !== 'function') return null;
    const effectivePaper = !paperId || paperId === 'none' || paperId === 'smooth' ? 'drawing_paper' : paperId;
    const depthBucket = Math.round(Math.max(0, Math.min(1, grainDepth)) * 12);
    const key = `paper|${effectivePaper}|${depthBucket}`;
    if (this.grainPatternCache.has(key)) {
      const hit = this.grainPatternCache.get(key) ?? null;
      this.grainPatternCache.delete(key);
      this.grainPatternCache.set(key, hit);
      return hit;
    }

    const field = getPaperHeightfield(effectivePaper);
    const size = field.size;
    const tile = document.createElement('canvas');
    tile.width = size;
    tile.height = size;
    const tCtx = tile.getContext('2d');
    if (!tCtx) return null;
    const outImg = tCtx.createImageData(size, size);
    const out = outImg.data;
    const heights = field.heights;
    const depth = depthBucket / 12;
    const total = size * size;
    for (let i = 0; i < total; i += 1) {
      const h = heights[i];
      // Preserve a crisp minimum floor (0.20) so fine 6px pencils never break up while showing tooth!
      const tooth = Math.max(0.2, Math.min(1, 1 - depth * (1 - h) * 0.82));
      const off = i * 4;
      out[off] = 0;
      out[off + 1] = 0;
      out[off + 2] = 0;
      out[off + 3] = Math.round(tooth * 255);
    }
    tCtx.putImageData(outImg, 0, 0);
    const pattern = ctx.createPattern(tile, 'repeat');
    setLruCache(this.grainPatternCache, key, pattern, 32);
    return pattern;
  }

  private applyWorldAlignedPatternMask(
    sCtx: CanvasRenderingContext2D,
    pattern: CanvasPattern,
    drawDim: number,
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    grainScale: number
  ) {
    const gScale = Math.max(0.25, grainScale);
    const ox = x - radiusX;
    const oy = y - radiusY;
    const w = Math.max(0.5, radiusX * 2);
    const h = Math.max(0.5, radiusY * 2);
    const scaleU = (drawDim * gScale) / w;
    const scaleV = (drawDim * gScale) / h;
    const translateX = (-ox * drawDim) / w;
    const translateY = (-oy * drawDim) / h;

    sCtx.save();
    sCtx.globalCompositeOperation = 'destination-in';
    sCtx.globalAlpha = 1;
    sCtx.translate(translateX, translateY);
    sCtx.scale(scaleU, scaleV);
    sCtx.fillStyle = pattern;
    sCtx.fillRect(ox / gScale, oy / gScale, w / gScale, h / gScale);
    sCtx.restore();
  }

  /**
   * Renders a tinted true alpha-mask brush tip (from bundled WebP tip assets)
   * using cached tinted tip sprites + cached GPU world-aligned grain CanvasPattern.
   */
  private drawMaskedTipDab(
    ctx: CanvasRenderingContext2D,
    tipSource: HTMLCanvasElement | HTMLImageElement,
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    rotationRad: number,
    rgb: readonly [number, number, number],
    alpha: number,
    flipX: boolean,
    flipY: boolean,
    grainFactor: number,
    grainTex?: { data: Uint8ClampedArray; width: number; height: number } | null,
    grainDepth = 0,
    grainScale = 1,
    grainInvert = false,
    grainSlug = ''
  ) {
    const drawDim = Math.max(4, Math.min(256, Math.ceil(Math.max(radiusX, radiusY) * 2)));
    const tinted = this.getOrCreateTintedTip(tipSource, drawDim, rgb);
    if (!tinted) return;

    const needsGrainMask = Boolean(grainTex && grainDepth > 0.08 && drawDim >= 6);
    if (!needsGrainMask) {
      // Fast path: 100% cached GPU blit with zero scratch canvas work!
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rotationRad);
      if (flipX || flipY) {
        ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
      }
      ctx.globalAlpha = Math.max(0.02, Math.min(1, alpha * grainFactor));
      ctx.drawImage(tinted, 0, 0, tinted.width, tinted.height, -radiusX, -radiusY, radiusX * 2, radiusY * 2);
      ctx.restore();
      return;
    }

    const s = this.ensureScratch(drawDim);
    if (!s) return;
    const { canvas: sc, ctx: sCtx } = s;

    sCtx.clearRect(0, 0, drawDim, drawDim);
    sCtx.globalCompositeOperation = 'source-over';
    sCtx.globalAlpha = 1;
    sCtx.drawImage(tinted, 0, 0, tinted.width, tinted.height, 0, 0, drawDim, drawDim);

    const pattern = grainTex
      ? this.getOrCreateTextureGrainPattern(sCtx, grainSlug || 'tex', grainTex, grainDepth, grainInvert)
      : null;
    if (pattern) {
      this.applyWorldAlignedPatternMask(sCtx, pattern, drawDim, x, y, radiusX, radiusY, grainScale);
    }

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotationRad);
    if (flipX || flipY) {
      ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
    }
    ctx.globalAlpha = Math.max(0.02, Math.min(1, alpha * grainFactor));
    ctx.drawImage(sc, 0, 0, drawDim, drawDim, -radiusX, -radiusY, radiusX * 2, radiusY * 2);
    ctx.restore();
  }

  /**
   * Draws an analytic soft/hard elliptical dab using cached GPU dab sprites and
   * cached world-aligned GPU grain/paper CanvasPattern masks (zero per-dab pixel loops!).
   */
  private drawAnalyticDab(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    rotationRad: number,
    hardness: number,
    rgb: readonly [number, number, number],
    alpha: number,
    isDryGrain: boolean,
    paperId: string,
    grainDepth: number,
    grainScale: number,
    _dabSeed: number,
    grainTex?: { data: Uint8ClampedArray; width: number; height: number } | null,
    grainSlug = ''
  ) {
    const drawDim = Math.max(6, Math.min(256, Math.ceil(Math.max(radiusX, radiusY) * 2)));
    const sprite = this.getOrCreateAnalyticSprite(drawDim, isDryGrain ? Math.min(0.6, hardness) : hardness, rgb);
    if (!sprite) return;

    const useTexGrain = Boolean(grainTex && grainDepth > 0.1);
    const usePaperGrain = !useTexGrain && isDryGrain && grainDepth > 0.08;

    if (useTexGrain || usePaperGrain) {
      const s = this.ensureScratch(drawDim);
      if (s) {
        const { canvas: sc, ctx: sCtx } = s;
        sCtx.clearRect(0, 0, drawDim, drawDim);
        sCtx.globalCompositeOperation = 'source-over';
        sCtx.globalAlpha = 1;
        sCtx.drawImage(sprite, 0, 0, sprite.width, sprite.height, 0, 0, drawDim, drawDim);

        const pattern = useTexGrain && grainTex
          ? this.getOrCreateTextureGrainPattern(sCtx, grainSlug || 'tex', grainTex, grainDepth, false)
          : this.getOrCreatePaperGrainPattern(sCtx, paperId, grainDepth);

        if (pattern) {
          this.applyWorldAlignedPatternMask(sCtx, pattern, drawDim, x, y, radiusX, radiusY, grainScale);
        }

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rotationRad);
        ctx.globalAlpha = Math.max(0.04, Math.min(1, alpha));
        ctx.drawImage(sc, 0, 0, drawDim, drawDim, -radiusX, -radiusY, radiusX * 2, radiusY * 2);
        ctx.restore();
        return;
      }
    }

    // Fast path: 100% cached GPU radial dab blit!
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotationRad);
    ctx.globalAlpha = Math.max(0.015, Math.min(1, alpha));
    ctx.drawImage(sprite, 0, 0, sprite.width, sprite.height, -radiusX, -radiusY, radiusX * 2, radiusY * 2);
    ctx.restore();
  }

  /**
   * Executes one dab of Liquify deformation (Push, Twirl CW/CCW, Pinch, Expand, Crystals, Edge, Reconstruct).
   */
  private applyLiquifyDab(
    ctx: CanvasRenderingContext2D,
    canvasW: number,
    canvasH: number,
    x: number,
    y: number,
    dx: number,
    dy: number,
    radius: number,
    strength: number,
    mode: string,
    preStroke: ImageData | null
  ) {
    const r = Math.max(4, Math.min(140, Math.round(radius)));
    const x0 = Math.max(0, Math.floor(x - r));
    const y0 = Math.max(0, Math.floor(y - r));
    const x1 = Math.min(canvasW - 1, Math.ceil(x + r));
    const y1 = Math.min(canvasH - 1, Math.ceil(y + r));
    const bw = x1 - x0 + 1;
    const bh = y1 - y0 + 1;
    if (bw <= 1 || bh <= 1) return;

    const patch = ctx.getImageData(x0, y0, bw, bh);
    const src = new Uint8ClampedArray(patch.data);
    const dst = patch.data;
    const r2 = r * r;
    const str = Math.max(0.05, Math.min(1, strength));

    for (let py = 0; py < bh; py += 1) {
      const wy = y0 + py;
      const ry = wy - y;
      for (let px = 0; px < bw; px += 1) {
        const wx = x0 + px;
        const rx = wx - x;
        const d2 = rx * rx + ry * ry;
        if (d2 >= r2) continue;
        const dist = Math.sqrt(d2);
        const falloff = Math.pow(1 - dist / r, 1.65);

        if (mode === 'Reconstruct' && preStroke) {
          const preOff = (wy * canvasW + wx) * 4;
          const outOff = (py * bw + px) * 4;
          const t = falloff * str * 0.55;
          dst[outOff] = Math.round(src[outOff] + (preStroke.data[preOff] - src[outOff]) * t);
          dst[outOff + 1] = Math.round(src[outOff + 1] + (preStroke.data[preOff + 1] - src[outOff + 1]) * t);
          dst[outOff + 2] = Math.round(src[outOff + 2] + (preStroke.data[preOff + 2] - src[outOff + 2]) * t);
          dst[outOff + 3] = Math.round(src[outOff + 3] + (preStroke.data[preOff + 3] - src[outOff + 3]) * t);
          continue;
        }

        let sx = px;
        let sy = py;
        if (mode === 'Push' || mode === 'Edge') {
          const factor = falloff * str * (mode === 'Edge' ? 0.55 : 0.72);
          sx = px - dx * factor;
          sy = py - dy * factor;
        } else if (mode === 'TwirlClockwise' || mode === 'TwirlCounterclockwise') {
          const dir = mode === 'TwirlClockwise' ? -1 : 1;
          const ang = dir * falloff * str * 0.34;
          const c = Math.cos(ang);
          const s = Math.sin(ang);
          sx = (x - x0) + rx * c - ry * s;
          sy = (y - y0) + rx * s + ry * c;
        } else if (mode === 'Pinch') {
          const scale = 1 + falloff * str * 0.35;
          sx = (x - x0) + rx * scale;
          sy = (y - y0) + ry * scale;
        } else if (mode === 'Expand') {
          const scale = 1 - falloff * str * 0.3;
          sx = (x - x0) + rx * scale;
          sy = (y - y0) + ry * scale;
        } else if (mode === 'Crystals') {
          const jitterA = Math.sin(rx * 0.35 + ry * 0.25) * falloff * str * 6;
          const jitterB = Math.cos(rx * 0.25 - ry * 0.35) * falloff * str * 6;
          sx = px + jitterA;
          sy = py + jitterB;
        }

        const ix = Math.max(0, Math.min(bw - 1, Math.round(sx)));
        const iy = Math.max(0, Math.min(bh - 1, Math.round(sy)));
        const sOff = (iy * bw + ix) * 4;
        const dOff = (py * bw + px) * 4;
        dst[dOff] = src[sOff];
        dst[dOff + 1] = src[sOff + 1];
        dst[dOff + 2] = src[sOff + 2];
        dst[dOff + 3] = src[sOff + 3];
      }
    }
    ctx.putImageData(patch, x0, y0);
  }

  /**
   * Executes Smudge / Blender dab (13 CapyCanvas blender kinds).
   */
  private applySmudgeDab(
    ctx: CanvasRenderingContext2D,
    canvasW: number,
    canvasH: number,
    x: number,
    y: number,
    prevX: number,
    prevY: number,
    radius: number,
    pull: number,
    hardness: number,
    blenderKind: string,
    runtime: ActiveStrokeRuntime,
    alphaLock: boolean
  ) {
    const dim = Math.max(6, Math.min(180, Math.round(radius * 2)));
    const half = dim / 2;

    if (blenderKind === 'Blur' || blenderKind === 'Sharpen') {
      const x0 = Math.max(0, Math.floor(x - half));
      const y0 = Math.max(0, Math.floor(y - half));
      const bw = Math.min(canvasW - x0, dim);
      const bh = Math.min(canvasH - y0, dim);
      if (bw < 3 || bh < 3) return;
      const img = ctx.getImageData(x0, y0, bw, bh);
      const src = new Uint8ClampedArray(img.data);
      const dst = img.data;
      const str = Math.max(0.08, Math.min(0.7, pull * 0.55));
      for (let py = 1; py < bh - 1; py += 1) {
        for (let px = 1; px < bw - 1; px += 1) {
          const dNorm = Math.hypot(px - bw * 0.5, py - bh * 0.5) / (bw * 0.5);
          if (dNorm >= 1) continue;
          const fall = (1 - dNorm * dNorm) * str;
          const o = (py * bw + px) * 4;
          for (let c = 0; c < 3; c += 1) {
            const avg =
              (src[o - 4 + c] +
                src[o + 4 + c] +
                src[o - bw * 4 + c] +
                src[o + bw * 4 + c] +
                src[o + c]) /
              5;
            dst[o + c] =
              blenderKind === 'Sharpen'
                ? Math.max(0, Math.min(255, Math.round(src[o + c] + (src[o + c] - avg) * fall * 2.2)))
                : Math.round(src[o + c] + (avg - src[o + c]) * fall);
          }
        }
      }
      ctx.putImageData(img, x0, y0);
      return;
    }

    const patch = this.ensurePatch(dim);
    if (!patch) return;
    const pCtx = patch.getContext('2d');
    if (!pCtx) return;

    // Persistent smudge carry buffer: picks up paint at stroke start & smears smoothly along path!
    if (!runtime.smudgePatch || runtime.smudgePatch.width !== dim || runtime.smudgePatch.height !== dim) {
      const carry = document.createElement('canvas');
      carry.width = dim;
      carry.height = dim;
      const cCtx = carry.getContext('2d');
      if (cCtx) {
        cCtx.drawImage(ctx.canvas, prevX - half, prevY - half, dim, dim, 0, 0, dim, dim);
      }
      runtime.smudgePatch = carry;
    } else {
      // Blend newly encountered canvas color into persistent carry buffer
      const cCtx = runtime.smudgePatch.getContext('2d');
      if (cCtx) {
        cCtx.save();
        cCtx.globalCompositeOperation = 'source-over';
        cCtx.globalAlpha = Math.max(0.12, 1 - Math.min(0.88, pull * 0.9));
        cCtx.drawImage(ctx.canvas, prevX - half, prevY - half, dim, dim, 0, 0, dim, dim);
        cCtx.restore();
      }
    }

    // Mask persistent carry stamp radially so smudge edges stay buttery smooth
    pCtx.clearRect(0, 0, dim, dim);
    pCtx.globalCompositeOperation = 'source-over';
    pCtx.drawImage(runtime.smudgePatch, 0, 0);

    pCtx.globalCompositeOperation = 'destination-in';
    const inner = half * Math.max(0.08, hardness * 0.72);
    const grad = pCtx.createRadialGradient(half, half, inner, half, half, half);
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    pCtx.fillStyle = grad;
    pCtx.fillRect(0, 0, dim, dim);

    ctx.save();
    ctx.globalCompositeOperation = alphaLock ? 'source-atop' : 'source-over';
    ctx.globalAlpha = Math.max(0.16, Math.min(0.95, pull));
    const jitter =
      blenderKind === 'Scatter' || blenderKind === 'Bristle'
        ? (hashRand(runtime.strokeSeed, runtime.dabIndex) - 0.5) * radius * 0.25
        : 0;
    ctx.drawImage(patch, x - half + jitter, y - half - jitter);
    ctx.restore();
  }

  /**
   * Executes Photo Retouch dab: Clone Stamp, Healing Brush, Spot Healing, Dodge, Burn.
   */
  private applyRetouchDab(
    ctx: CanvasRenderingContext2D,
    canvasW: number,
    canvasH: number,
    execution: 'Clone' | 'Heal' | 'SpotHeal' | 'Dodge' | 'Burn',
    x: number,
    y: number,
    radius: number,
    strength: number,
    hardness: number,
    cloneSource: { x: number; y: number } | null,
    runtime: ActiveStrokeRuntime,
    retouchRange: 'shadows' | 'midtones' | 'highlights' = 'midtones'
  ) {
    const r = Math.max(2, Math.min(120, Math.round(radius)));
    const dim = r * 2;

    if (execution === 'Dodge' || execution === 'Burn') {
      const x0 = Math.max(0, Math.floor(x - r));
      const y0 = Math.max(0, Math.floor(y - r));
      const bw = Math.min(canvasW - x0, dim);
      const bh = Math.min(canvasH - y0, dim);
      if (bw <= 0 || bh <= 0) return;
      const img = ctx.getImageData(x0, y0, bw, bh);
      const d = img.data;
      const dir = execution === 'Dodge' ? 1 : -1;
      const amt = Math.max(0.02, Math.min(0.45, strength * 0.28));
      for (let py = 0; py < bh; py += 1) {
        const dy = y0 + py - y;
        for (let px = 0; px < bw; px += 1) {
          const dx = x0 + px - x;
          const dist = Math.hypot(dx, dy) / r;
          if (dist >= 1) continue;
          const fall = Math.pow(1 - dist, 1.5);
          const o = (py * bw + px) * 4;
          if (d[o + 3] === 0) continue;
          const luma = (0.2126 * d[o] + 0.7152 * d[o + 1] + 0.0722 * d[o + 2]) / 255;
          const rangeW =
            retouchRange === 'shadows'
              ? (1 - luma) * (1 - luma)
              : retouchRange === 'highlights'
              ? luma * luma
              : 1 - Math.abs(luma - 0.5) * 1.4;
          const delta = dir * fall * Math.max(0.15, rangeW) * amt * 120;
          d[o] = Math.max(0, Math.min(255, Math.round(d[o] + delta)));
          d[o + 1] = Math.max(0, Math.min(255, Math.round(d[o + 1] + delta)));
          d[o + 2] = Math.max(0, Math.min(255, Math.round(d[o + 2] + delta)));
        }
      }
      ctx.putImageData(img, x0, y0);
      return;
    }

    if (execution === 'SpotHeal') {
      // Sample surrounding ring average + slight organic patch texture
      const x0 = Math.max(0, Math.floor(x - r));
      const y0 = Math.max(0, Math.floor(y - r));
      const bw = Math.min(canvasW - x0, dim);
      const bh = Math.min(canvasH - y0, dim);
      if (bw < 3 || bh < 3) return;
      let sr = 0, sg = 0, sb = 0, count = 0;
      const ringSamples = 16;
      for (let i = 0; i < ringSamples; i += 1) {
        const ang = (i / ringSamples) * Math.PI * 2;
        const rx = Math.max(0, Math.min(canvasW - 1, Math.round(x + Math.cos(ang) * (r + 3))));
        const ry = Math.max(0, Math.min(canvasH - 1, Math.round(y + Math.sin(ang) * (r + 3))));
        const px = ctx.getImageData(rx, ry, 1, 1).data;
        if (px[3] > 20) {
          sr += px[0]; sg += px[1]; sb += px[2]; count += 1;
        }
      }
      if (count === 0) return;
      const avgR = sr / count;
      const avgG = sg / count;
      const avgB = sb / count;
      const img = ctx.getImageData(x0, y0, bw, bh);
      const d = img.data;
      for (let py = 0; py < bh; py += 1) {
        for (let px = 0; px < bw; px += 1) {
          const dist = Math.hypot(x0 + px - x, y0 + py - y) / r;
          if (dist >= 1) continue;
          const fall = Math.pow(1 - dist, 1.2) * Math.min(1, strength);
          const o = (py * bw + px) * 4;
          d[o] = Math.round(d[o] + (avgR - d[o]) * fall);
          d[o + 1] = Math.round(d[o + 1] + (avgG - d[o + 1]) * fall);
          d[o + 2] = Math.round(d[o + 2] + (avgB - d[o + 2]) * fall);
        }
      }
      ctx.putImageData(img, x0, y0);
      return;
    }

    // Clone Stamp & Healing Brush
    if (!cloneSource) return;
    if (!runtime.cloneDelta) {
      runtime.cloneDelta = { dx: cloneSource.x - x, dy: cloneSource.y - y };
    }
    const sx = x + runtime.cloneDelta.dx;
    const sy = y + runtime.cloneDelta.dy;
    const patch = this.ensurePatch(dim);
    if (!patch) return;
    const pCtx = patch.getContext('2d');
    if (!pCtx) return;

    pCtx.clearRect(0, 0, dim, dim);
    pCtx.globalCompositeOperation = 'source-over';
    pCtx.drawImage(ctx.canvas, sx - r, sy - r, dim, dim, 0, 0, dim, dim);
    pCtx.globalCompositeOperation = 'destination-in';
    const grad = pCtx.createRadialGradient(r, r, r * hardness * 0.7, r, r, r);
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    pCtx.fillStyle = grad;
    pCtx.fillRect(0, 0, dim, dim);

    ctx.save();
    ctx.globalAlpha = Math.max(0.08, Math.min(1, strength * (execution === 'Heal' ? 0.65 : 1)));
    ctx.drawImage(patch, x - r, y - r);
    ctx.restore();
  }

  /**
   * Executes one full stroke segment from p0 to p1 with distance-spaced dab placement,
   * full CapyCanvas sensor mappings, taper, tilt shading, spectral paint mixing, and watercolor wet edge.
   */
  renderStrokeSegment(
    ctx: CanvasRenderingContext2D,
    canvasW: number,
    canvasH: number,
    preset: StudioBrushPreset,
    overrides: BrushOverrideSettings,
    from: StudioStrokePoint,
    to: StudioStrokePoint,
    fgRgb: readonly [number, number, number],
    bgRgb: readonly [number, number, number],
    canvasPaperId: string,
    alphaLock: boolean,
    runtime: ActiveStrokeRuntime,
    cloneSource: { x: number; y: number } | null = null,
    isDodgeBurnTool?: 'dodge' | 'burn',
    eraseAsMask = false,
    totalStrokeDiameters?: number
  ): boolean {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy);
    const strokeAngle = dist > 0.01 ? Math.atan2(dy, dx) : 0;
    const baseSize = Math.max(1, overrides.size);

    const taperConfig = overrides.taperMode
      ? { ...preset.taper, mode: overrides.taperMode }
      : preset.taper;

    // Distance-based dab spacing with adaptive micro-stepping at thin tapered tips & light pen pressure
    // so pointed calligraphy ends NEVER break into dotted beads even on large 30-100px brushes!
    const spacingRatio =
      preset.execution === 'Erase' && baseSize <= 3
        ? 0.25
        : Math.max(0.025, overrides.spacing || preset.spacing || 0.12);
    const nominalStepPx =
      preset.execution === 'Erase' && baseSize <= 3
        ? 0.5
        : Math.max(0.75, baseSize * spacingRatio);

    let baseStepPx = nominalStepPx;
    if (preset.execution !== 'Erase' || baseSize > 3) {
      const startDiam = runtime.distancePx / Math.max(1, baseSize);
      const endDiam = (runtime.distancePx + dist) / Math.max(1, baseSize);
      const taperA =
        totalStrokeDiameters !== undefined
          ? evaluateStrokeTaper(taperConfig, startDiam, totalStrokeDiameters, Boolean(from.isPen))
          : evaluateStartTaper(taperConfig, startDiam, Boolean(from.isPen));
      const taperB =
        totalStrokeDiameters !== undefined
          ? evaluateStrokeTaper(taperConfig, endDiam, totalStrokeDiameters, Boolean(to.isPen))
          : evaluateStartTaper(taperConfig, endDiam, Boolean(to.isPen));
      const minScale = Math.max(
        0.08,
        Math.min(1, Math.min(taperA, taperB) * Math.min(from.pressure, to.pressure))
      );
      const minLocalDiam = baseSize * minScale;
      if (minLocalDiam * 0.28 < nominalStepPx) {
        baseStepPx = Math.max(0.55, Math.min(nominalStepPx, minLocalDiam * 0.28));
      }
    }

    const effectiveDist = dist + runtime.remainderPx;
    const isInitialTap = runtime.dabIndex === 0 && dist < 0.01;
    const dabCount = isInitialTap ? 1 : Math.min(480, Math.floor(effectiveDist / baseStepPx));
    if (dabCount <= 0) {
      runtime.remainderPx = effectiveDist;
      return false;
    }

    const activePaperId = preset.grain.paperId || canvasPaperId || 'none';
    const grainTex = preset.grain.textureSlug ? getBrushTextureDataSync(preset.grain.textureSlug) : null;
    const paperField = getPaperHeightfield(activePaperId);

    for (let i = 0; i < dabCount; i += 1) {
      const stepOffset = isInitialTap ? 0 : (i + 1) * baseStepPx - runtime.remainderPx;
      const t = dist > 0.001 ? Math.max(0, Math.min(1, stepOffset / dist)) : 1;
      const x = from.x + dx * t;
      const y = from.y + dy * t;
      const pressure = from.pressure + (to.pressure - from.pressure) * t;
      const tiltX = (from.tiltX ?? 0) + ((to.tiltX ?? 0) - (from.tiltX ?? 0)) * t;
      const tiltY = (from.tiltY ?? 0) + ((to.tiltY ?? 0) - (from.tiltY ?? 0)) * t;
      const speed = (from.speedPxPerSec ?? 120) + ((to.speedPxPerSec ?? 120) - (from.speedPxPerSec ?? 120)) * t;
      const tilt = evaluateStylusTilt(tiltX, tiltY, overrides.tiltCalibration);

      runtime.dabIndex += 1;
      runtime.distancePx += baseStepPx;
      const strokeDiameters = runtime.distancePx / Math.max(1, baseSize);
      const dabRand = hashRand(runtime.strokeSeed, runtime.dabIndex);

      const dyn = evaluateBrushMappings(
        preset.mappings,
        {
          pressure,
          speedPxPerSec: speed,
          tiltMagnitude: tilt.magnitude,
          twistRad: from.twist ?? 0,
          strokeDistancePx: runtime.distancePx,
          strokeDiameters,
          strokeRandom: runtime.strokeRandom,
          dabRandom: dabRand,
          fadeStepProgress: Math.min(1, runtime.dabIndex / 120),
        },
        overrides.pressureEnabled
      );

      const taperScale =
        totalStrokeDiameters !== undefined
          ? evaluateStrokeTaper(taperConfig, strokeDiameters, totalStrokeDiameters, Boolean(to.isPen))
          : evaluateStartTaper(taperConfig, strokeDiameters, Boolean(to.isPen));
      const sizeJitterMul =
        preset.shape.sizeJitter > 0
          ? 1 + (hashRand(runtime.strokeSeed + 11, runtime.dabIndex) * 2 - 1) * preset.shape.sizeJitter
          : 1;

      // Tilt shading expansion for dry media (pencils, charcoal, chalk, pastel)
      let tiltBroadenX = 1;
      let tiltBroadenY = 1;
      let tiltSoften = 1;
      if (preset.contact?.dry && tilt.magnitude > 0.05) {
        const poses = preset.contact.dry.poses;
        if (poses && poses.length >= 3) {
          const wide = poses[2].radii;
          tiltBroadenX = 1 + (Math.max(1, wide[0]) - 1) * tilt.magnitude * 0.85;
          tiltBroadenY = 1 + (Math.max(0.7, wide[1]) - 1) * tilt.magnitude * 0.5;
          tiltSoften = 1 - tilt.magnitude * 0.35;
        }
      }

      const effSize =
        preset.execution === 'Erase' && baseSize <= 3
          ? baseSize
          : Math.max(1, baseSize * dyn.diameterMult * taperScale * sizeJitterMul);
      const radiusX = Math.max(0.5, (effSize * 0.5) * tiltBroadenX);
      const aspect = Math.max(0.12, Math.min(1.5, preset.aspect * dyn.aspectMult));
      const radiusY = Math.max(0.5, (effSize * 0.5) * aspect * tiltBroadenY);

      const effFlow = Math.max(0.015, Math.min(1, overrides.strength * dyn.flowMult * tiltSoften));
      const effOpacity = Math.max(0.015, Math.min(1, overrides.opacity * dyn.opacityMult));
      const dabAlpha = Math.max(0.015, Math.min(1, effFlow * effOpacity));

      // Dodge & Burn explicit photo tools
      if (isDodgeBurnTool) {
        expandRuntimeDirtyRect(runtime, x, y, radiusX, radiusX, canvasW, canvasH, 4);
        this.applyRetouchDab(
          ctx,
          canvasW,
          canvasH,
          isDodgeBurnTool === 'dodge' ? 'Dodge' : 'Burn',
          x,
          y,
          radiusX,
          dabAlpha,
          overrides.hardness,
          null,
          runtime,
          overrides.retouchRange ?? 'midtones'
        );
        continue;
      }

      // Engine 5: Liquify Deformation
      if (preset.execution === 'Liquify') {
        expandRuntimeDirtyRect(runtime, x, y, radiusX, radiusX, canvasW, canvasH, 6);
        this.applyLiquifyDab(
          ctx,
          canvasW,
          canvasH,
          x,
          y,
          dx / Math.max(1, dabCount),
          dy / Math.max(1, dabCount),
          radiusX,
          Math.min(1, (preset.deform?.strength ?? 0.5) * overrides.strength * dyn.deformStrengthMult),
          preset.deform?.mode ?? 'Push',
          runtime.preStrokeSnapshot
        );
        continue;
      }

      // Engine 4: Smudge & Blenders
      if (preset.execution === 'Smudge') {
        expandRuntimeDirtyRect(runtime, x, y, radiusX * 1.35, radiusX * 1.35, canvasW, canvasH, 6);
        const prevDabX = x - Math.cos(strokeAngle) * Math.max(1, baseStepPx);
        const prevDabY = y - Math.sin(strokeAngle) * Math.max(1, baseStepPx);
        this.applySmudgeDab(
          ctx,
          canvasW,
          canvasH,
          x,
          y,
          prevDabX,
          prevDabY,
          radiusX,
          Math.min(0.95, Math.max(0.12, overrides.colorPickup || preset.wetMix.pull || 0.7) * overrides.strength * dyn.pullMult),
          overrides.hardness,
          preset.blender?.kind ?? 'Soft',
          runtime,
          alphaLock
        );
        continue;
      }

      // Engine 6: Photo Retouch (Clone / Heal / SpotHeal)
      if (preset.execution === 'Clone' || preset.execution === 'Heal' || preset.execution === 'SpotHeal') {
        expandRuntimeDirtyRect(runtime, x, y, radiusX, radiusX, canvasW, canvasH, 6);
        this.applyRetouchDab(
          ctx,
          canvasW,
          canvasH,
          preset.execution,
          x,
          y,
          radiusX,
          dabAlpha,
          overrides.hardness,
          cloneSource,
          runtime
        );
        continue;
      }

      // Engine 7: Precision & Artistic Eraser
      if (preset.execution === 'Erase') {
        expandRuntimeDirtyRect(runtime, x, y, radiusX, radiusY, canvasW, canvasH, 4);
        ctx.save();
        ctx.globalCompositeOperation = eraseAsMask ? 'source-over' : 'destination-out';
        if (baseSize <= 2) {
          const pxSz = Math.max(1, Math.round(baseSize));
          ctx.fillStyle = `rgba(0,0,0,${Math.max(0.25, overrides.opacity)})`;
          ctx.fillRect(Math.floor(x - pxSz / 2 + 0.5), Math.floor(y - pxSz / 2 + 0.5), pxSz, pxSz);
        } else {
          const tipSlug =
            preset.tipSlugs.length > 0
              ? preset.tipSlugs[runtime.dabIndex % preset.tipSlugs.length]
              : null;
          const tipImg = tipSlug ? getBrushTipImageSync(tipSlug) : null;
          if (tipImg) {
            this.drawMaskedTipDab(
              ctx,
              tipImg,
              x,
              y,
              radiusX,
              radiusY,
              preset.angleRad + strokeAngle * preset.shape.followDirection,
              [0, 0, 0],
              dabAlpha,
              false,
              false,
              1
            );
          } else {
            this.drawAnalyticDab(
              ctx,
              x,
              y,
              radiusX,
              radiusY,
              preset.angleRad,
              overrides.hardness,
              [0, 0, 0],
              dabAlpha,
              preset.slug === 'KneadedEraser',
              activePaperId,
              preset.slug === 'KneadedEraser' ? 0.65 : 0,
              preset.grain.scale || 1,
              runtime.strokeSeed + runtime.dabIndex
            );
          }
        }
        ctx.restore();
        continue;
      }

      // Compute stamp color with Color Dynamics & Wet Oil Spectral Mixing!
      let dabRgb: [number, number, number] = [fgRgb[0], fgRgb[1], fgRgb[2]];
      if (
        preset.colorDynamics.hueJitter > 0 ||
        preset.colorDynamics.satJitter > 0 ||
        preset.colorDynamics.lightJitter > 0
      ) {
        dabRgb = applyColorJitterRgb255(
          dabRgb,
          preset.colorDynamics.hueJitter,
          preset.colorDynamics.satJitter,
          preset.colorDynamics.lightJitter,
          hashRand(runtime.strokeSeed + 31, runtime.dabIndex),
          hashRand(runtime.strokeSeed + 47, runtime.dabIndex),
          hashRand(runtime.strokeSeed + 61, runtime.dabIndex)
        );
      }
      if (preset.colorDynamics.secondaryJitter > 0) {
        const secT = hashRand(runtime.strokeSeed + 79, runtime.dabIndex) * preset.colorDynamics.secondaryJitter;
        dabRgb = mixRgb255(dabRgb, bgRgb, secT, overrides.mixSpace);
      }

      // Engine 3: Wet Oil / Acrylic / Gouache Spectral Pigment Pickup & Paint Load Depletion
      const isWetOilMixer =
        preset.group === 'Oil' ||
        preset.group === 'WetPaint' ||
        overrides.colorPickup > 0.04 ||
        preset.wetMix.pull > 0.04 ||
        preset.wetMix.dilution > 0.04;

      let oilAlphaScale = 1;
      if (isWetOilMixer && preset.execution !== 'Watercolor') {
        const pickup = Math.max(0, Math.min(0.95, overrides.colorPickup));
        const load = Math.max(0.05, Math.min(1, overrides.paintLoad));
        const sx = Math.max(0, Math.min(canvasW - 1, Math.floor(x)));
        const sy = Math.max(0, Math.min(canvasH - 1, Math.floor(y)));
        const under = ctx.getImageData(sx, sy, 1, 1).data;

        if (!runtime.carryRgb) {
          runtime.carryRgb = [dabRgb[0], dabRgb[1], dabRgb[2]];
        }
        if (under[3] > 18 && pickup > 0.02) {
          // Authentic 5-band Kubelka-Munk spectral pigment mix (Blue + Yellow -> Green!)
          const mixWeight = Math.min(0.85, pickup * (0.42 + (1 - load) * 0.45));
          runtime.carryRgb = mixRgb255(
            runtime.carryRgb,
            [under[0], under[1], under[2]],
            mixWeight,
            overrides.mixSpace
          );
          // Re-infuse a touch of fresh brush pigment proportional to paint load
          runtime.carryRgb = mixRgb255(
            runtime.carryRgb,
            dabRgb,
            Math.max(0.05, load * 0.24 * runtime.carryCharge),
            overrides.mixSpace
          );
        } else {
          runtime.carryRgb = mixRgb255(runtime.carryRgb, dabRgb, load * 0.35, overrides.mixSpace);
        }
        dabRgb = runtime.carryRgb;

        if (preset.wetMix.depletion > 0) {
          runtime.carryCharge = Math.max(0.12, runtime.carryCharge - preset.wetMix.depletion * 0.015);
          oilAlphaScale = 0.3 + 0.7 * runtime.carryCharge;
        }
      }

      // Compute scatter & multi-count stamps
      const count = Math.max(1, Math.min(8, Math.round(preset.shape.count * dyn.countMult)));
      const scatterAlong = preset.path.jitterAlong * dyn.scatterAlongMult * effSize;
      const scatterAcross = preset.path.jitterAcross * dyn.scatterAcrossMult * effSize;
      const perpAngle = strokeAngle + Math.PI * 0.5;

      // Engine 2: Wet Watercolor (writes into per-stroke wet wash + wetness mask for edge darkening!)
      if (preset.execution === 'Watercolor') {
        expandRuntimeDirtyRect(runtime, x, y, radiusX * 1.45, radiusY * 1.45, canvasW, canvasH, 16);
        if (!runtime.wcCanvas) {
          runtime.wcCanvas = document.createElement('canvas');
          runtime.wcCanvas.width = canvasW;
          runtime.wcCanvas.height = canvasH;
          runtime.wcWetMask = new Uint8Array(canvasW * canvasH);
        }
        const wcCtx = runtime.wcCanvas.getContext('2d');
        const isLifting = preset.slug === 'LiftingBrush' || preset.slug === 'ClearWater';

        if (isLifting) {
          // ClearWater / LiftingBrush lifts wet pigment gently from the active layer
          ctx.save();
          ctx.globalCompositeOperation = 'destination-out';
          const liftGrad = ctx.createRadialGradient(x, y, radiusX * 0.1, x, y, radiusX);
          liftGrad.addColorStop(0, `rgba(0,0,0,${Math.min(0.42, dabAlpha * 0.25)})`);
          liftGrad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = liftGrad;
          ctx.beginPath();
          ctx.arc(x, y, radiusX, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          continue;
        }

        const wetWater = Math.max(0.1, Math.min(1, overrides.waterLoad || 0.55));
        const washAlpha = Math.max(0.09, Math.min(0.65, dabAlpha * (0.76 - wetWater * 0.26)));
        const tipSlug =
          preset.tipSlugs.length > 0
            ? preset.tipSlugs[runtime.dabIndex % preset.tipSlugs.length]
            : null;
        const tipImg = tipSlug ? getBrushTipImageSync(tipSlug) : null;
        const paperH = samplePaperHeight(paperField, x, y, preset.grain.scale || 1);
        const granFactor = 0.78 + paperH * 0.35 * Math.max(0.2, overrides.grainDepth);

        const targetCtx = wcCtx ?? ctx;
        targetCtx.save();
        targetCtx.globalCompositeOperation = alphaLock && targetCtx === ctx ? 'source-atop' : 'source-over';
        if (tipImg) {
          this.drawMaskedTipDab(
            targetCtx,
            tipImg,
            x,
            y,
            radiusX * (1 + wetWater * 0.12),
            radiusY * (1 + wetWater * 0.12),
            preset.angleRad + strokeAngle * preset.shape.followDirection,
            dabRgb,
            washAlpha,
            false,
            false,
            granFactor
          );
        } else {
          const rW = radiusX * (1 + wetWater * 0.14);
          const edgeDark = Math.max(0, Math.min(0.65, overrides.wetEdge || preset.rendering.wetEdge || 0.45));
          const er = Math.max(0, Math.round(dabRgb[0] * (1 - edgeDark * 0.22)));
          const eg = Math.max(0, Math.round(dabRgb[1] * (1 - edgeDark * 0.22)));
          const eb = Math.max(0, Math.round(dabRgb[2] * (1 - edgeDark * 0.22)));
          const grad = targetCtx.createRadialGradient(x, y, rW * 0.15, x, y, rW);
          grad.addColorStop(0, `rgba(${dabRgb[0]},${dabRgb[1]},${dabRgb[2]},${washAlpha * 0.8 * granFactor})`);
          grad.addColorStop(0.76, `rgba(${dabRgb[0]},${dabRgb[1]},${dabRgb[2]},${washAlpha * 0.92 * granFactor})`);
          grad.addColorStop(0.92, `rgba(${er},${eg},${eb},${washAlpha * (1 + edgeDark * 0.85)})`);
          grad.addColorStop(1, `rgba(${er},${eg},${eb},0)`);
          targetCtx.fillStyle = grad;
          targetCtx.beginPath();
          targetCtx.arc(x, y, rW, 0, Math.PI * 2);
          targetCtx.fill();
        }
        targetCtx.restore();

        // Live preview restores preStrokeSnapshot in dirty rect and composites wcCanvas cleanly 1:1!
        if (wcCtx) {
          const pad = Math.ceil(radiusX * 1.4) + 6;
          const bx0 = Math.max(0, Math.floor(x - pad));
          const by0 = Math.max(0, Math.floor(y - pad));
          const bx1 = Math.min(canvasW, Math.ceil(x + pad));
          const by1 = Math.min(canvasH, Math.ceil(y + pad));
          runtime.wcDirtyMinX = Math.min(runtime.wcDirtyMinX, bx0);
          runtime.wcDirtyMinY = Math.min(runtime.wcDirtyMinY, by0);
          runtime.wcDirtyMaxX = Math.max(runtime.wcDirtyMaxX, bx1);
          runtime.wcDirtyMaxY = Math.max(runtime.wcDirtyMaxY, by1);
          if (runtime.wcWetMask) {
            const rw = Math.ceil(radiusX * 1.05);
            const rw2 = rw * rw;
            for (let wy = Math.max(0, Math.floor(y - rw)); wy < Math.min(canvasH, Math.ceil(y + rw)); wy += 1) {
              const dyw = wy - y;
              for (let wx = Math.max(0, Math.floor(x - rw)); wx < Math.min(canvasW, Math.ceil(x + rw)); wx += 1) {
                const dxw = wx - x;
                if (dxw * dxw + dyw * dyw <= rw2) {
                  runtime.wcWetMask[wy * canvasW + wx] = 255;
                }
              }
            }
          }
          if (runtime.preStrokeSnapshot && bx1 > bx0 && by1 > by0) {
            ctx.putImageData(runtime.preStrokeSnapshot, 0, 0, bx0, by0, bx1 - bx0, by1 - by0);
          }
          ctx.save();
          ctx.globalCompositeOperation = alphaLock ? 'source-atop' : 'source-over';
          ctx.globalAlpha = Math.max(0.1, Math.min(1, overrides.opacity));
          ctx.drawImage(runtime.wcCanvas, bx0, by0, bx1 - bx0, by1 - by0, bx0, by0, bx1 - bx0, by1 - by0);
          ctx.restore();
        }
        continue;
      }

      // Engine 1: Dry Contact / Ink / Graphite / Charcoal / Marker / Paint / Texture Stamp
      ctx.save();
      ctx.globalCompositeOperation = alphaLock ? 'source-atop' : 'source-over';
      const isDryMedia =
        Boolean(preset.contact?.dry) ||
        preset.group === 'Pencil' ||
        preset.group === 'Charcoal' ||
        preset.group === 'Pastel';

      for (let c = 0; c < count; c += 1) {
        const rAlong = scatterAlong > 0 ? (hashRand(runtime.strokeSeed + 97 + c, runtime.dabIndex) * 2 - 1) * scatterAlong : 0;
        const rAcross = scatterAcross > 0 ? (hashRand(runtime.strokeSeed + 131 + c, runtime.dabIndex) * 2 - 1) * scatterAcross : 0;
        const sx = x + Math.cos(strokeAngle) * rAlong + Math.cos(perpAngle) * rAcross;
        const sy = y + Math.sin(strokeAngle) * rAlong + Math.sin(perpAngle) * rAcross;
        expandRuntimeDirtyRect(runtime, sx, sy, radiusX, radiusY, canvasW, canvasH, 4);

        const rotJitter =
          preset.shape.rotationJitter > 0
            ? (hashRand(runtime.strokeSeed + 173 + c, runtime.dabIndex) * 2 - 1) * Math.PI * preset.shape.rotationJitter
            : 0;
        const dirRot = strokeAngle * preset.shape.followDirection;
        const tiltRot = tilt.magnitude > 0.05 ? tilt.azimuthRad * preset.shape.followTilt : 0;
        const rotation = preset.angleRad + dirRot + tiltRot + rotJitter + dyn.rotationOffsetRad;

        const flipX = preset.shape.flipX > 0 && hashRand(runtime.strokeSeed + 211 + c, runtime.dabIndex) < preset.shape.flipX;
        const flipY = preset.shape.flipY > 0 && hashRand(runtime.strokeSeed + 223 + c, runtime.dabIndex) < preset.shape.flipY;

        // Compute stationary grain modulation from either stroke texture PNG or paper heightfield
        let grainMod = 1;
        const gDepth = Math.max(0, Math.min(1, overrides.grainDepth));
        if (gDepth > 0.05) {
          if (grainTex) {
            const gScale = Math.max(0.25, preset.grain.scale || 1);
            const tx = (((Math.floor(sx / gScale) % grainTex.width) + grainTex.width) % grainTex.width);
            const ty = (((Math.floor(sy / gScale) % grainTex.height) + grainTex.height) % grainTex.height);
            const gv = grainTex.data[(ty * grainTex.width + tx) * 4] / 255;
            const tooth = preset.grain.invert ? 1 - gv : gv;
            grainMod = 1 - gDepth * (1 - tooth) * 0.72;
          } else if (activePaperId !== 'none') {
            const ph = samplePaperHeight(paperField, sx, sy, preset.grain.scale || 1);
            grainMod = 1 - gDepth * (1 - ph) * 0.65;
          }
        }

        const tipSlug =
          preset.tipSlugs.length > 0
            ? preset.tipSlugs[(runtime.dabIndex + c) % preset.tipSlugs.length]
            : null;
        const tipImg = tipSlug ? getBrushTipImageSync(tipSlug) : null;
        const finalAlpha = Math.max(0.015, Math.min(1, dabAlpha * oilAlphaScale));

        if (tipImg) {
          this.drawMaskedTipDab(
            ctx,
            tipImg,
            sx,
            sy,
            radiusX,
            radiusY,
            rotation,
            dabRgb,
            finalAlpha,
            flipX,
            flipY,
            grainTex ? 1 : grainMod,
            grainTex,
            gDepth,
            preset.grain.scale || 1,
            preset.grain.invert,
            preset.grain.textureSlug || ''
          );
        } else {
          this.drawAnalyticDab(
            ctx,
            sx,
            sy,
            radiusX,
            radiusY,
            rotation,
            overrides.hardness,
            dabRgb,
            finalAlpha * (isDryMedia || grainTex ? 1 : grainMod),
            isDryMedia,
            activePaperId,
            gDepth,
            preset.grain.scale || 1,
            runtime.strokeSeed + runtime.dabIndex * 7 + c,
            grainTex,
            preset.grain.textureSlug || ''
          );
        }
      }
      ctx.restore();
    }

    runtime.remainderPx = isInitialTap ? 0 : Math.max(0, effectiveDist - dabCount * baseStepPx);
    return true;
  }

  /**
   * Finalizes a wet Watercolor stroke by applying authentic pigment edge darkening &
   * rim-banding morphology (ported from watercolor_composite.wgsl) onto the active layer!
   */
  finalizeWatercolorStroke(
    ctx: CanvasRenderingContext2D,
    canvasW: number,
    canvasH: number,
    runtime: ActiveStrokeRuntime,
    edgeStrength: number,
    burntEdge: number,
    edgeWidthPx: number,
    opacity: number,
    alphaLock: boolean
  ): boolean {
    if (!runtime.wcCanvas || !runtime.wcWetMask || !runtime.preStrokeSnapshot) return false;
    if (!Number.isFinite(runtime.wcDirtyMinX) || runtime.wcDirtyMaxX <= runtime.wcDirtyMinX) {
      return false;
    }

    const wPx = Math.max(1, Math.min(8, Math.round(edgeWidthPx || 3)));
    const x0 = Math.max(0, Math.floor(runtime.wcDirtyMinX) - wPx * 2);
    const y0 = Math.max(0, Math.floor(runtime.wcDirtyMinY) - wPx * 2);
    const x1 = Math.min(canvasW, Math.ceil(runtime.wcDirtyMaxX) + wPx * 2);
    const y1 = Math.min(canvasH, Math.ceil(runtime.wcDirtyMaxY) + wPx * 2);
    const bw = x1 - x0;
    const bh = y1 - y0;
    if (bw <= 0 || bh <= 0) return false;

    const wcCtx = runtime.wcCanvas.getContext('2d', { willReadFrequently: true });
    if (!wcCtx) return false;

    // Restore clean pre-stroke pixels in dirty rect before compositing finalized watercolor wash
    ctx.putImageData(runtime.preStrokeSnapshot, 0, 0, x0, y0, bw, bh);

    const wcImg = wcCtx.getImageData(x0, y0, bw, bh);
    const wd = wcImg.data;
    const mask = runtime.wcWetMask;
    const edgeStr = Math.max(0, Math.min(1, edgeStrength));
    const burnt = Math.max(0, Math.min(1, burntEdge));

    const occAt = (gx: number, gy: number): number => {
      if (gx < 0 || gx >= canvasW || gy < 0 || gy >= canvasH) return 0;
      return mask[gy * canvasW + gx] > 0 ? 1 : 0;
    };

    for (let py = 0; py < bh; py += 1) {
      const gy = y0 + py;
      for (let px = 0; px < bw; px += 1) {
        const gx = x0 + px;
        const o = (py * bw + px) * 4;
        const a = wd[o + 3];
        if (a === 0) continue;

        const centerOcc = occAt(gx, gy);
        if (centerOcc === 0) continue;

        const nearMin = Math.min(
          occAt(gx + wPx, gy),
          occAt(gx - wPx, gy),
          occAt(gx, gy + wPx),
          occAt(gx, gy - wPx)
        );
        const deepMin = Math.min(
          occAt(gx + wPx * 2, gy),
          occAt(gx - wPx * 2, gy),
          occAt(gx, gy + wPx * 2),
          occAt(gx, gy - wPx * 2)
        );

        const rim = centerOcc * (1 - nearMin);
        const innerBand = centerOcc * nearMin * (1 - deepMin);
        let density = (a / 255) * (1 - innerBand * edgeStr * 0.28);
        density *= 1 + rim * edgeStr * 0.65;
        density = Math.max(0, Math.min(1, density));

        const darken = Math.min(0.72, rim * (edgeStr * 0.16 + burnt * 0.58));
        wd[o] = Math.round(wd[o] * (1 - darken));
        wd[o + 1] = Math.round(wd[o + 1] * (1 - darken));
        wd[o + 2] = Math.round(wd[o + 2] * (1 - darken));
        wd[o + 3] = Math.round(density * 255);
      }
    }

    wcCtx.putImageData(wcImg, x0, y0);
    ctx.save();
    ctx.globalCompositeOperation = alphaLock ? 'source-atop' : 'source-over';
    ctx.globalAlpha = Math.max(0.05, Math.min(1, opacity));
    ctx.drawImage(runtime.wcCanvas, x0, y0, bw, bh, x0, y0, bw, bh);
    ctx.restore();
    return true;
  }
}
