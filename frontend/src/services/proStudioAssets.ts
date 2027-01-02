import { assetUrl } from '../utils/assetUrl';
/**
 * Lazy asset manager for Anva Pro Studio.
 * Automatically loads the bundled Studio assets (167 brushes, 211 tip masks,
 * 37 grain textures, 39 papers, 58 filters + previews) from /pro-studio-assets/
 * as soon as the user enters Pro Studio mode, with instant in-memory caching.
 */

import type { BrushSensorMappingSpec, TaperConfig } from '../studio/pressureDynamics';

export interface StudioBrushGroupDef {
  id: string;
  family: 'drawing' | 'sculpt' | 'eraser';
  nameVi: string;
  nameEn: string;
}

export interface StudioBrushPreset {
  id: number;
  slug: string;
  group: string;
  family: 'drawing' | 'sculpt' | 'eraser';
  nameVi: string;
  nameEn: string;
  previewLight: string | null;
  previewDark: string | null;
  execution: 'Dry' | 'Watercolor' | 'Smudge' | 'Liquify' | 'Erase' | 'Clone' | 'Heal' | 'SpotHeal';
  tipSlugs: string[];
  diameter: number;
  opacity: number;
  hardness: number;
  flow: number;
  spacing: number;
  aspect: number;
  angleRad: number;
  mappings: BrushSensorMappingSpec[];
  stabilization: number;
  taper: TaperConfig;
  shape: {
    count: number;
    countJitter: number;
    sizeJitter: number;
    rotationJitter: number;
    followDirection: number;
    followTilt: number;
    flipX: number;
    flipY: number;
    watercolorTip: string;
  };
  path: {
    spacingJitter: number;
    jitterAlong: number;
    jitterAcross: number;
    scatterRadial: boolean;
  };
  grain: {
    depth: number;
    textureSlug: string | null;
    paperId: string | null;
    placement: string;
    mode: string;
    scale: number;
    contrast: number;
    invert: boolean;
  };
  colorDynamics: {
    hueJitter: number;
    satJitter: number;
    lightJitter: number;
    secondaryJitter: number;
  };
  rendering: {
    blendMode: string;
    accumulation: string;
    wetEdge: number;
    burntEdge: number;
    edgeWidth: number;
    antiAliasing: boolean;
  };
  wetMix: {
    paintLoad: number;
    charge: number;
    depletion: number;
    dilution: number;
    pull: number;
    blur: number;
    mixSpace: string;
  };
  deform?: {
    mode: string;
    strength: number;
    momentum: number;
    distortion: number;
  };
  blender?: {
    kind: string;
    reach: number;
    rate: number;
    character: number;
    scale: number;
    cellSize: number;
  };
  contact?: {
    paper: number;
    pressureGain: number;
    dry: {
      softness: number;
      loading: number;
      poses: Array<{ radii: [number, number]; relief: [number, number, number] }>;
    } | null;
  } | null;
}

export interface StudioPaperPreset {
  id: string;
  family: string;
  nameVi: string;
  nameEn: string;
  period?: number;
  params?: Record<string, number>;
}

export interface StudioFilterParamDef {
  key: string;
  nameVi: string;
  nameEn: string;
  type: 'number' | 'bool';
  defaultValue: number | boolean;
  min: number;
  max: number;
  step: number;
  unit: string;
}

export interface StudioFilterCategoryDef {
  id: string;
  nameVi: string;
  nameEn: string;
}

export interface StudioFilterDef {
  id: string;
  category: string;
  nameVi: string;
  nameEn: string;
  preview: string | null;
  params: StudioFilterParamDef[];
}

export interface StudioAssetBundle {
  loaded: boolean;
  brushGroups: StudioBrushGroupDef[];
  brushes: StudioBrushPreset[];
  brushesById: Map<number, StudioBrushPreset>;
  papers: StudioPaperPreset[];
  filterCategories: StudioFilterCategoryDef[];
  filters: StudioFilterDef[];
  manifestVersion: number;
}

export const STUDIO_ASSET_BASE_URL = assetUrl('/pro-studio-assets');

let cachedBundle: StudioAssetBundle | null = null;
let bundlePromise: Promise<StudioAssetBundle> | null = null;

// Image caches for tip masks (always decoded to true RGBA alpha mask canvas) and stroke grain textures
const tipCanvasCache = new Map<string, HTMLCanvasElement | null>();
const tipPending = new Map<string, Promise<HTMLCanvasElement | null>>();
const textureCanvasCache = new Map<string, { data: Uint8ClampedArray; width: number; height: number } | null>();
const texturePending = new Map<string, Promise<{ data: Uint8ClampedArray; width: number; height: number } | null>>();

function convertTipImageToAlphaCanvas(img: HTMLImageElement): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const w = Math.max(1, img.naturalWidth || img.width);
  const h = Math.max(1, img.naturalHeight || img.height);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);

  // Safety check: if corners are opaque black (grayscale mask without alpha), promote luminance -> alpha
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const cornerAlpha = d[3];
  const cornerLuma = (d[0] + d[1] + d[2]) / 3;
  if (cornerAlpha > 240 && cornerLuma < 24) {
    for (let i = 0; i < d.length; i += 4) {
      const luma = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
      d[i] = 255;
      d[i + 1] = 255;
      d[i + 2] = 255;
      d[i + 3] = luma;
    }
    ctx.putImageData(imgData, 0, 0);
  }
  return canvas;
}

export function getAssetUrl(relativePath: string | null | undefined): string {
  if (!relativePath) return '';
  return `${STUDIO_ASSET_BASE_URL}/${relativePath.replace(/^\/+/, '')}`;
}

export function getCachedStudioBundle(): StudioAssetBundle | null {
  return cachedBundle;
}

function createEmptyFallbackBundle(): StudioAssetBundle {
  return {
    loaded: false,
    brushGroups: [],
    brushes: [],
    brushesById: new Map(),
    papers: [{ id: 'none', family: 'smooth', nameVi: 'Giấy trơn', nameEn: 'Smooth' }],
    filterCategories: [],
    filters: [],
    manifestVersion: 0,
  };
}

/**
 * Loads all Pro Studio catalogs (brushes, papers, filters) once per session.
 * Automatically invoked on entering Pro Studio mode.
 */
export async function loadProStudioAssets(
  onProgress?: (pct: number, label: string) => void
): Promise<StudioAssetBundle> {
  if (cachedBundle?.loaded) {
    onProgress?.(100, 'Đã nạp sẵn tài nguyên Anva Studio');
    return cachedBundle;
  }
  if (bundlePromise) return bundlePromise;

  bundlePromise = (async () => {
    try {
      onProgress?.(12, 'Đang tải danh mục tài nguyên Anva Studio...');
      const [manifestRes, brushRes, paperRes, filterRes] = await Promise.all([
        fetch(`${STUDIO_ASSET_BASE_URL}/manifest.json`),
        fetch(`${STUDIO_ASSET_BASE_URL}/brushes/catalog.json`),
        fetch(`${STUDIO_ASSET_BASE_URL}/papers/catalog.json`),
        fetch(`${STUDIO_ASSET_BASE_URL}/filters/catalog.json`),
      ]);
      onProgress?.(68, 'Đang khởi tạo 167 bộ cọ, giấy vẽ & 58 bộ lọc...');
      if (!brushRes.ok || !paperRes.ok || !filterRes.ok) {
        throw new Error('Asset catalog fetch failed');
      }
      const [manifest, brushData, paperData, filterData] = await Promise.all([
        manifestRes.ok ? manifestRes.json() : Promise.resolve({ version: 1 }),
        brushRes.json(),
        paperRes.json(),
        filterRes.json(),
      ]);

      const brushes: StudioBrushPreset[] = Array.isArray(brushData.brushes) ? brushData.brushes : [];
      const brushesById = new Map<number, StudioBrushPreset>();
      for (const b of brushes) {
        brushesById.set(b.id, b);
      }

      const bundle: StudioAssetBundle = {
        loaded: true,
        brushGroups: Array.isArray(brushData.groups) ? brushData.groups : [],
        brushes,
        brushesById,
        papers: Array.isArray(paperData.papers) ? paperData.papers : [],
        filterCategories: Array.isArray(filterData.categories) ? filterData.categories : [],
        filters: Array.isArray(filterData.filters) ? filterData.filters : [],
        manifestVersion: Number(manifest?.version) || 1,
      };
      cachedBundle = bundle;
      onProgress?.(100, `Đã nạp ${brushes.length} cọ, ${bundle.papers.length} vân giấy & ${bundle.filters.length} bộ lọc`);
      return bundle;
    } catch {
      const fallback = createEmptyFallbackBundle();
      bundlePromise = null;
      return fallback;
    }
  })();

  return bundlePromise;
}

function loadHtmlImage(url: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * Returns a cached true alpha-mask tip canvas immediately if loaded, or triggers async loading.
 */
export function getBrushTipImageSync(slug: string): HTMLCanvasElement | null {
  if (tipCanvasCache.has(slug)) {
    return tipCanvasCache.get(slug) ?? null;
  }
  void preloadBrushTip(slug);
  return null;
}

export function preloadBrushTip(slug: string): Promise<HTMLCanvasElement | null> {
  if (tipCanvasCache.has(slug)) return Promise.resolve(tipCanvasCache.get(slug) ?? null);
  const existing = tipPending.get(slug);
  if (existing) return existing;
  const p = loadHtmlImage(`${STUDIO_ASSET_BASE_URL}/brushes/tips/${slug}.webp`).then((img) => {
    const alphaCanvas = img ? convertTipImageToAlphaCanvas(img) : null;
    tipCanvasCache.set(slug, alphaCanvas);
    tipPending.delete(slug);
    return alphaCanvas;
  });
  tipPending.set(slug, p);
  return p;
}

/**
 * Returns decoded pixel data for a seamless grain/stroke texture immediately if loaded,
 * or triggers background fetch & decode.
 */
export function getBrushTextureDataSync(
  slug: string
): { data: Uint8ClampedArray; width: number; height: number } | null {
  if (textureCanvasCache.has(slug)) {
    return textureCanvasCache.get(slug) ?? null;
  }
  void preloadBrushTexture(slug);
  return null;
}

export function preloadBrushTexture(
  slug: string
): Promise<{ data: Uint8ClampedArray; width: number; height: number } | null> {
  if (textureCanvasCache.has(slug)) {
    return Promise.resolve(textureCanvasCache.get(slug) ?? null);
  }
  const existing = texturePending.get(slug);
  if (existing) return existing;
  const p = loadHtmlImage(`${STUDIO_ASSET_BASE_URL}/brushes/textures/${slug}.webp`).then((img) => {
    if (!img || typeof document === 'undefined') {
      textureCanvasCache.set(slug, null);
      texturePending.delete(slug);
      return null;
    }
    const w = Math.max(1, img.naturalWidth || img.width);
    const h = Math.max(1, img.naturalHeight || img.height);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      textureCanvasCache.set(slug, null);
      texturePending.delete(slug);
      return null;
    }
    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const res = { data: imgData.data, width: w, height: h };
    textureCanvasCache.set(slug, res);
    texturePending.delete(slug);
    return res;
  });
  texturePending.set(slug, p);
  return p;
}

/**
 * Preloads all tip masks and grain texture needed by a selected brush preset so strokes
 * render with authentic textures immediately with zero flicker.
 */
export async function preloadBrushPresetAssets(preset: StudioBrushPreset): Promise<void> {
  const jobs: Array<Promise<unknown>> = preset.tipSlugs.map((slug) => preloadBrushTip(slug));
  if (preset.grain.textureSlug) {
    jobs.push(preloadBrushTexture(preset.grain.textureSlug));
  }
  await Promise.all(jobs);
}
