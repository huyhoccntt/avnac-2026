import type { ProStudioDraftRecord } from '../services/proStudioDrafts';
import type { StudioBrushPreset } from '../services/proStudioAssets';
import {
  ActiveStrokeRuntime,
  BrushOverrideSettings,
  BrushStampRenderer,
  createStrokeRuntime,
  needsLayerPixelReads,
  StudioStrokePoint,
} from '../studio/brushEngines';
import {
  applyStudioFilterToImageData,
  type LiveFilterInstance,
} from '../studio/filterEngine';
import {
  drawDecodedMediaOntoCanvas,
  type DecodedDrawableMedia,
} from '../utils/protectedImageCodec';
import { computeReferenceFloodFillMask } from '../utils/ibisStudioTools';
import {
  canClipLayer,
  canMergeLayerDown,
  clampCanvasDimension,
  hexToRgba,
  moveLayerOrder,
  PRO_BRUSH_PRESETS,
  PRO_STUDIO_CANVAS_HEIGHT,
  PRO_STUDIO_CANVAS_WIDTH,
  PRO_STUDIO_MAX_HISTORY,
  PRO_STUDIO_MAX_LAYERS,
  ProBlendMode,
  ProBrushId,
  ProBrushPreset,
  ProLayerMeta,
  ProSymmetryMode,
  rgbaToHex,
  scanlineFloodFill,
} from '../utils/proStudioLogic';

export interface ProPoint {
  x: number;
  y: number;
  pressure: number;
  tiltX?: number;
  tiltY?: number;
  twist?: number;
  speedPxPerSec?: number;
  isPen?: boolean;
}

export interface ProSelectionState {
  kind: 'rect' | 'ellipse' | 'lasso' | 'mask';
  bounds: { x: number; y: number; w: number; h: number };
  polygon?: Array<{ x: number; y: number }>;
  inverted?: boolean;
  feather?: number;
}

export interface ProLayerTransformState {
  layerId: string;
  dx: number;
  dy: number;
  scaleX: number;
  scaleY: number;
  rotationDeg: number;
  flipX: boolean;
  flipY: boolean;
}

interface FullStateSnapshot {
  width: number;
  height: number;
  layers: ProLayerMeta[];
  activeLayerId: string;
  pixelMap: Map<string, ImageData>;
  filtersMap: Map<string, LiveFilterInstance[]>;
}

interface PixelPatchEntry {
  kind: 'pixel-patch';
  layerId: string;
  rect: { x: number; y: number; w: number; h: number };
  before: ImageData;
  after: ImageData;
}

interface StructuralSnapshotEntry {
  kind: 'snapshot';
  before: FullStateSnapshot;
  after: FullStateSnapshot;
}

type HistoryEntry = PixelPatchEntry | StructuralSnapshotEntry;

export interface EngineStateSummary {
  width: number;
  height: number;
  layers: ProLayerMeta[];
  activeLayerId: string;
  canUndo: boolean;
  canRedo: boolean;
  undoCount?: number;
  redoCount?: number;
  thumbnails: Record<string, string>;
  layerFilters: Record<string, LiveFilterInstance[]>;
}

function cloneLayerMetas(layers: readonly ProLayerMeta[]): ProLayerMeta[] {
  return layers.map((l) => ({ ...l }));
}

function cloneFilterList(list: readonly LiveFilterInstance[] | undefined): LiveFilterInstance[] {
  if (!list || list.length === 0) return [];
  return list.map((f) => ({
    ...f,
    params: { ...f.params },
    curves: f.curves
      ? {
          rgb: f.curves.rgb.map((pt) => ({ ...pt })),
          r: f.curves.r?.map((pt) => ({ ...pt })),
          g: f.curves.g?.map((pt) => ({ ...pt })),
          b: f.curves.b?.map((pt) => ({ ...pt })),
        }
      : undefined,
  }));
}

function createOffscreenCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

// A/B switch for device testing: open the app with ?gpuCanvas=1 to leave layer canvases on the GPU.
const PREFER_GPU_LAYERS =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('gpuCanvas') === '1';

function getLayerContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  return canvas.getContext('2d', { willReadFrequently: !PREFER_GPU_LAYERS });
}

function deterministicNoise(seed: number): number {
  const x = Math.sin(seed) * 43758.5453123;
  return x - Math.floor(x);
}

function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function canvasToDataUrlAsync(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number
): Promise<string> {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== 'function') {
      try {
        resolve(canvas.toDataURL(mimeType, quality));
      } catch {
        resolve('');
      }
      return;
    }
    try {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            try {
              resolve(canvas.toDataURL(mimeType, quality));
            } catch {
              resolve('');
            }
            return;
          }
          const reader = new FileReader();
          reader.onloadend = () => {
            resolve(typeof reader.result === 'string' ? reader.result : '');
          };
          reader.onerror = () => resolve('');
          reader.readAsDataURL(blob);
        },
        mimeType,
        quality
      );
    } catch {
      try {
        resolve(canvas.toDataURL(mimeType, quality));
      } catch {
        resolve('');
      }
    }
  });
}

export async function encodePreviewDataUrlAsync(
  srcCanvas: HTMLCanvasElement,
  scratchCanvas: HTMLCanvasElement,
  srcWidth: number,
  srcHeight: number,
  maxEdge = 560,
  quality = 0.66
): Promise<string> {
  const safeW = Math.max(1, srcWidth);
  const safeH = Math.max(1, srcHeight);
  const scale = Math.min(1, maxEdge / Math.max(safeW, safeH));
  const targetW = Math.max(120, Math.round(safeW * scale));
  const targetH = Math.max(120, Math.round(safeH * scale));
  if (scratchCanvas.width !== targetW || scratchCanvas.height !== targetH) {
    scratchCanvas.width = targetW;
    scratchCanvas.height = targetH;
  }
  const ctx = scratchCanvas.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(srcCanvas, 0, 0, targetW, targetH);
  let url = await canvasToDataUrlAsync(scratchCanvas, 'image/webp', quality);
  if (!url || !url.startsWith('data:image/webp')) {
    url = await canvasToDataUrlAsync(scratchCanvas, 'image/jpeg', quality);
  }
  return url;
}

export class ProStudioCanvasEngine {
  width: number;
  height: number;

  private layers: ProLayerMeta[] = [];
  private activeLayerId = '';
  private layerCanvases = new Map<string, HTMLCanvasElement>();
  private layerFilters = new Map<string, LiveFilterInstance[]>();
  private filteredLayerCache = new Map<string, HTMLCanvasElement>();
  private committedPixels = new Map<string, ImageData>();
  private thumbnails = new Map<string, string>();
  private thumbnailBlobUrls = new Map<string, string>();
  private pendingThumbLayerIds = new Set<string>();
  private thumbFlushTimer: number | null = null;
  private onThumbnailsUpdated: ((thumbs: Record<string, string>) => void) | null = null;
  private serializedLayerCache = new Map<string, string>();
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private layerCounter = 1;
  private clipScratchCanvas: HTMLCanvasElement;
  private activeStrokeCanvas: HTMLCanvasElement;
  private activeStrokeCompositeScratch: HTMLCanvasElement;
  private preStrokeBackupCanvas: HTMLCanvasElement | null = null;
  private eyedropScratchCanvas: HTMLCanvasElement;
  private thumbScratchCanvas: HTMLCanvasElement;
  private knifeCarryColor: [number, number, number] | null = null;
  private stampRenderer = new BrushStampRenderer();
  private activeStrokeRuntime: ActiveStrokeRuntime | null = null;
  private activeStrokePreset: StudioBrushPreset | null = null;
  private activeStrokeOverrides: BrushOverrideSettings | null = null;
  private activeStrokeLayerId: string | null = null;
  private activeStrokeOnLiveCanvas = false;
  private activeStrokeIsErase = false;
  private activeStrokeRenderParams: {
    fgHex: string;
    bgHex: string;
    canvasPaperId: string;
    symmetry: ProSymmetryMode;
    cloneSource: { x: number; y: number } | null;
    dodgeBurn?: 'dodge' | 'burn';
  } | null = null;
  private selection: ProSelectionState | null = null;
  private activeTransform: ProLayerTransformState | null = null;
  private transformSourceCanvas: HTMLCanvasElement | null = null;
  private transformBeforeSnapshot: FullStateSnapshot | null = null;

  constructor(width = PRO_STUDIO_CANVAS_WIDTH, height = PRO_STUDIO_CANVAS_HEIGHT) {
    this.width = clampCanvasDimension(width, PRO_STUDIO_CANVAS_WIDTH);
    this.height = clampCanvasDimension(height, PRO_STUDIO_CANVAS_HEIGHT);
    this.clipScratchCanvas = createOffscreenCanvas(this.width, this.height);
    this.activeStrokeCanvas = createOffscreenCanvas(this.width, this.height);
    this.activeStrokeCompositeScratch = createOffscreenCanvas(this.width, this.height);
    this.eyedropScratchCanvas = createOffscreenCanvas(1, 1);
    this.thumbScratchCanvas = createOffscreenCanvas(64, 40);
    this.resetToNewCanvas();
  }

  setOnThumbnailsUpdated(listener: ((thumbs: Record<string, string>) => void) | null) {
    this.onThumbnailsUpdated = listener;
  }

  dispose() {
    if (this.thumbFlushTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.thumbFlushTimer);
      this.thumbFlushTimer = null;
    }
    this.pendingThumbLayerIds.clear();
    this.revokeAllThumbnailBlobUrls();
  }

  private resizeAuxCanvases(nextW: number, nextH: number) {
    this.clipScratchCanvas = createOffscreenCanvas(nextW, nextH);
    this.activeStrokeCanvas = createOffscreenCanvas(nextW, nextH);
    this.activeStrokeCompositeScratch = createOffscreenCanvas(nextW, nextH);
    this.preStrokeBackupCanvas = null;
  }

  private ensurePreStrokeBackupCanvas(): HTMLCanvasElement {
    if (
      !this.preStrokeBackupCanvas ||
      this.preStrokeBackupCanvas.width !== this.width ||
      this.preStrokeBackupCanvas.height !== this.height
    ) {
      this.preStrokeBackupCanvas = createOffscreenCanvas(this.width, this.height);
    }
    return this.preStrokeBackupCanvas;
  }

  private hasEnabledFilters(layerId: string): boolean {
    const filters = this.layerFilters.get(layerId);
    return Boolean(filters && filters.some((f) => f.enabled && f.opacity > 0.001));
  }

  private invalidateFilterCache(layerId?: string) {
    if (layerId) {
      this.filteredLayerCache.delete(layerId);
    } else {
      this.filteredLayerCache.clear();
    }
  }

  private invalidateLayerCaches(layerId: string) {
    this.committedPixels.delete(layerId);
    this.serializedLayerCache.delete(layerId);
    this.invalidateFilterCache(layerId);
  }

  private revokeThumbnailBlobUrl(layerId: string) {
    const prev = this.thumbnailBlobUrls.get(layerId);
    if (prev && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(prev);
      } catch {
        // ignore
      }
    }
    this.thumbnailBlobUrls.delete(layerId);
  }

  private revokeAllThumbnailBlobUrls() {
    for (const id of Array.from(this.thumbnailBlobUrls.keys())) {
      this.revokeThumbnailBlobUrl(id);
    }
  }

  private buildThumbnailsRecord(): Record<string, string> {
    const thumbObj: Record<string, string> = {};
    for (const layer of this.layers) {
      const url = this.thumbnails.get(layer.id);
      if (url) thumbObj[layer.id] = url;
    }
    return thumbObj;
  }

  private renderLayerThumbnailAsync(layerId: string): Promise<void> {
    const src = this.layerCanvases.get(layerId);
    const ctx = this.thumbScratchCanvas.getContext('2d');
    if (!src || !ctx) return Promise.resolve();
    ctx.clearRect(0, 0, this.thumbScratchCanvas.width, this.thumbScratchCanvas.height);
    ctx.drawImage(src, 0, 0, this.thumbScratchCanvas.width, this.thumbScratchCanvas.height);

    if (
      typeof this.thumbScratchCanvas.toBlob === 'function' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    ) {
      return new Promise((resolve) => {
        try {
          this.thumbScratchCanvas.toBlob(
            (blob) => {
              if (blob && this.layerCanvases.has(layerId)) {
                const nextUrl = URL.createObjectURL(blob);
                this.revokeThumbnailBlobUrl(layerId);
                this.thumbnailBlobUrls.set(layerId, nextUrl);
                this.thumbnails.set(layerId, nextUrl);
              }
              resolve();
            },
            'image/webp',
            0.72
          );
        } catch {
          resolve();
        }
      });
    }

    try {
      this.thumbnails.set(layerId, this.thumbScratchCanvas.toDataURL('image/png'));
    } catch {
      // ignore
    }
    return Promise.resolve();
  }

  /**
   * Defers layer thumbnail encoding off the stroke-lift hot path and coalesces
   * consecutive strokes using async canvas.toBlob + ObjectURL.
   */
  private scheduleLayerThumbnailRefresh(layerId: string, delayMs = 160) {
    if (typeof window === 'undefined' || typeof this.thumbScratchCanvas.toBlob !== 'function') {
      // Synchronous test fallback
      this.refreshLayerThumbnailSync(layerId);
      return;
    }
    this.pendingThumbLayerIds.add(layerId);
    if (this.thumbFlushTimer !== null) {
      window.clearTimeout(this.thumbFlushTimer);
    }
    this.thumbFlushTimer = window.setTimeout(() => {
      this.thumbFlushTimer = null;
      if (this.activeStrokeRuntime) {
        // Still drawing another stroke — defer again until pen lifts
        this.scheduleLayerThumbnailRefresh(layerId, 200);
        return;
      }
      const ids = Array.from(this.pendingThumbLayerIds);
      this.pendingThumbLayerIds.clear();
      void (async () => {
        for (const id of ids) {
          if (this.layerCanvases.has(id)) {
            await this.renderLayerThumbnailAsync(id);
          }
        }
        this.onThumbnailsUpdated?.(this.buildThumbnailsRecord());
      })();
    }, delayMs);
  }

  private refreshLayerThumbnailSync(layerId: string) {
    const src = this.layerCanvases.get(layerId);
    const ctx = this.thumbScratchCanvas.getContext('2d');
    if (!src || !ctx) return;
    ctx.clearRect(0, 0, this.thumbScratchCanvas.width, this.thumbScratchCanvas.height);
    ctx.drawImage(src, 0, 0, this.thumbScratchCanvas.width, this.thumbScratchCanvas.height);
    try {
      this.thumbnails.set(layerId, this.thumbScratchCanvas.toDataURL('image/png'));
    } catch {
      // ignore
    }
  }

  private refreshAllThumbnails(asyncDeferred = false) {
    this.revokeAllThumbnailBlobUrls();
    this.thumbnails.clear();
    if (asyncDeferred && typeof window !== 'undefined' && typeof this.thumbScratchCanvas.toBlob === 'function') {
      for (const layer of this.layers) {
        this.pendingThumbLayerIds.add(layer.id);
      }
      if (this.layers[0]) {
        this.scheduleLayerThumbnailRefresh(this.layers[0].id, 60);
      }
      return;
    }
    for (const layer of this.layers) {
      this.refreshLayerThumbnailSync(layer.id);
    }
  }

  getHistoryDebugStats(): {
    undoCount: number;
    redoCount: number;
    pixelPatchCount: number;
    snapshotCount: number;
    totalPixelPatchBytes: number;
    usingLiveGpuStrokeCanvas: boolean;
  } {
    let pixelPatchCount = 0;
    let snapshotCount = 0;
    let totalPixelPatchBytes = 0;
    for (const entry of this.undoStack) {
      if (entry.kind === 'pixel-patch') {
        pixelPatchCount += 1;
        totalPixelPatchBytes += entry.before.data.byteLength + entry.after.data.byteLength;
      } else {
        snapshotCount += 1;
      }
    }
    return {
      undoCount: this.undoStack.length,
      redoCount: this.redoStack.length,
      pixelPatchCount,
      snapshotCount,
      totalPixelPatchBytes,
      usingLiveGpuStrokeCanvas: this.activeStrokeOnLiveCanvas,
    };
  }

  getSummary(): EngineStateSummary {
    const thumbObj = this.buildThumbnailsRecord();
    const filterObj: Record<string, LiveFilterInstance[]> = {};
    for (const layer of this.layers) {
      const fl = this.layerFilters.get(layer.id);
      if (fl && fl.length > 0) filterObj[layer.id] = cloneFilterList(fl);
    }
    return {
      width: this.width,
      height: this.height,
      layers: cloneLayerMetas(this.layers),
      activeLayerId: this.activeLayerId,
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      undoCount: this.undoStack.length,
      redoCount: this.redoStack.length,
      thumbnails: thumbObj,
      layerFilters: filterObj,
    };
  }

  getActiveLayer(): ProLayerMeta | null {
    return this.layers.find((l) => l.id === this.activeLayerId) ?? null;
  }

  setActiveLayerId(id: string): EngineStateSummary {
    if (this.layers.some((l) => l.id === id)) {
      this.activeLayerId = id;
    }
    return this.getSummary();
  }

  // ---------- Selection Management ----------

  getSelection(): ProSelectionState | null {
    return this.selection;
  }

  setSelection(sel: ProSelectionState | null) {
    this.selection = sel;
  }

  invertSelection() {
    if (!this.selection) {
      this.selection = {
        kind: 'rect',
        bounds: { x: 0, y: 0, w: this.width, h: this.height },
        inverted: false,
      };
      return;
    }
    this.selection = { ...this.selection, inverted: !this.selection.inverted };
  }

  clearSelection() {
    this.selection = null;
  }

  private applySelectionClip(ctx: CanvasRenderingContext2D) {
    const sel = this.selection;
    if (!sel) return;
    ctx.beginPath();
    if (sel.inverted) {
      ctx.rect(0, 0, this.width, this.height);
    }
    if (sel.kind === 'rect') {
      ctx.rect(sel.bounds.x, sel.bounds.y, sel.bounds.w, sel.bounds.h);
    } else if (sel.kind === 'ellipse') {
      const cx = sel.bounds.x + sel.bounds.w * 0.5;
      const cy = sel.bounds.y + sel.bounds.h * 0.5;
      ctx.ellipse(
        cx,
        cy,
        Math.max(1, sel.bounds.w * 0.5),
        Math.max(1, sel.bounds.h * 0.5),
        0,
        0,
        Math.PI * 2
      );
    } else if (sel.kind === 'lasso' && sel.polygon && sel.polygon.length >= 3) {
      ctx.moveTo(sel.polygon[0].x, sel.polygon[0].y);
      for (let i = 1; i < sel.polygon.length; i += 1) {
        ctx.lineTo(sel.polygon[i].x, sel.polygon[i].y);
      }
      ctx.closePath();
    } else {
      return;
    }
    ctx.clip(sel.inverted ? 'evenodd' : 'nonzero');
  }

  clearSelectedRegion(): EngineStateSummary {
    const layer = this.getActiveLayer();
    if (!layer || layer.locked || !this.selection) return this.getSummary();
    const canvas = this.layerCanvases.get(layer.id);
    const ctx = canvas && getLayerContext(canvas);
    if (!ctx) return this.getSummary();
    const before = this.captureFullStateSnapshot();
    ctx.save();
    this.applySelectionClip(ctx);
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.restore();
    this.captureLayerPixels(layer.id);
    this.recordStructuralSnapshot(before);
    return this.getSummary();
  }

  fillSelectedRegion(hexColor: string, opacity = 1): EngineStateSummary {
    const layer = this.getActiveLayer();
    if (!layer || layer.locked) return this.getSummary();
    const canvas = this.layerCanvases.get(layer.id);
    const ctx = canvas && getLayerContext(canvas);
    if (!ctx) return this.getSummary();
    const before = this.captureFullStateSnapshot();
    const [r, g, b] = hexToRgba(hexColor, 255);
    ctx.save();
    if (this.selection) this.applySelectionClip(ctx);
    ctx.globalCompositeOperation = layer.alphaLock ? 'source-atop' : 'source-over';
    ctx.fillStyle = `rgba(${r},${g},${b},${Math.max(0.05, Math.min(1, opacity))})`;
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.restore();
    this.captureLayerPixels(layer.id);
    this.recordStructuralSnapshot(before);
    return this.getSummary();
  }

  // ---------- Free Transform & Crop ----------

  beginLayerTransform(): ProLayerTransformState | null {
    const layer = this.getActiveLayer();
    if (!layer || layer.locked) return null;
    const src = this.layerCanvases.get(layer.id);
    if (!src) return null;
    this.transformBeforeSnapshot = this.captureFullStateSnapshot();
    const copy = createOffscreenCanvas(this.width, this.height);
    copy.getContext('2d')?.drawImage(src, 0, 0);
    this.transformSourceCanvas = copy;
    this.activeTransform = {
      layerId: layer.id,
      dx: 0,
      dy: 0,
      scaleX: 1,
      scaleY: 1,
      rotationDeg: 0,
      flipX: false,
      flipY: false,
    };
    return { ...this.activeTransform };
  }

  updateLayerTransform(patch: Partial<Omit<ProLayerTransformState, 'layerId'>>): ProLayerTransformState | null {
    if (!this.activeTransform || !this.transformSourceCanvas) return null;
    this.activeTransform = { ...this.activeTransform, ...patch };
    const canvas = this.layerCanvases.get(this.activeTransform.layerId);
    const ctx = canvas && getLayerContext(canvas);
    if (!ctx) return this.activeTransform;
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.save();
    ctx.translate(this.width * 0.5 + this.activeTransform.dx, this.height * 0.5 + this.activeTransform.dy);
    ctx.rotate((this.activeTransform.rotationDeg * Math.PI) / 180);
    ctx.scale(
      this.activeTransform.scaleX * (this.activeTransform.flipX ? -1 : 1),
      this.activeTransform.scaleY * (this.activeTransform.flipY ? -1 : 1)
    );
    ctx.drawImage(this.transformSourceCanvas, -this.width * 0.5, -this.height * 0.5);
    ctx.restore();
    this.invalidateFilterCache(this.activeTransform.layerId);
    return { ...this.activeTransform };
  }

  commitLayerTransform(): EngineStateSummary {
    if (!this.activeTransform) return this.getSummary();
    const id = this.activeTransform.layerId;
    const before = this.transformBeforeSnapshot ?? this.captureFullStateSnapshot();
    this.activeTransform = null;
    this.transformSourceCanvas = null;
    this.transformBeforeSnapshot = null;
    this.captureLayerPixels(id);
    this.recordStructuralSnapshot(before);
    return this.getSummary();
  }

  cancelLayerTransform(): EngineStateSummary {
    if (!this.activeTransform || !this.transformSourceCanvas) return this.getSummary();
    const id = this.activeTransform.layerId;
    const canvas = this.layerCanvases.get(id);
    const ctx = canvas && getLayerContext(canvas);
    if (ctx) {
      ctx.clearRect(0, 0, this.width, this.height);
      ctx.drawImage(this.transformSourceCanvas, 0, 0);
    }
    this.activeTransform = null;
    this.transformSourceCanvas = null;
    this.transformBeforeSnapshot = null;
    this.invalidateFilterCache(id);
    return this.getSummary();
  }

  cropCanvas(rect: { x: number; y: number; w: number; h: number }): EngineStateSummary {
    const sx = Math.max(0, Math.min(this.width - 1, Math.round(rect.x)));
    const sy = Math.max(0, Math.min(this.height - 1, Math.round(rect.y)));
    const nextW = clampCanvasDimension(Math.min(this.width - sx, Math.round(rect.w)), this.width);
    const nextH = clampCanvasDimension(Math.min(this.height - sy, Math.round(rect.h)), this.height);
    if (nextW < 64 || nextH < 64) return this.getSummary();

    const before = this.captureFullStateSnapshot();
    this.width = nextW;
    this.height = nextH;
    this.resizeAuxCanvases(nextW, nextH);
    this.selection = null;
    this.invalidateFilterCache();
    this.committedPixels.clear();

    for (const layer of this.layers) {
      const oldCanvas = this.layerCanvases.get(layer.id);
      const nextCanvas = createOffscreenCanvas(nextW, nextH);
      const ctx = getLayerContext(nextCanvas);
      if (ctx && oldCanvas) {
        ctx.drawImage(oldCanvas, sx, sy, nextW, nextH, 0, 0, nextW, nextH);
        this.committedPixels.set(layer.id, ctx.getImageData(0, 0, nextW, nextH));
      }
      this.layerCanvases.set(layer.id, nextCanvas);
      this.serializedLayerCache.delete(layer.id);
    }
    this.refreshAllThumbnails(true);
    this.recordStructuralSnapshot(before);
    return this.getSummary();
  }

  // ---------- Live Layer Filter Stack ----------

  getLayerFilters(layerId = this.activeLayerId): LiveFilterInstance[] {
    return cloneFilterList(this.layerFilters.get(layerId));
  }

  addLayerFilter(layerId: string, filter: LiveFilterInstance): EngineStateSummary {
    const before = this.captureFullStateSnapshot();
    const list = cloneFilterList(this.layerFilters.get(layerId));
    list.push(filter);
    this.layerFilters.set(layerId, list);
    this.invalidateFilterCache(layerId);
    this.recordStructuralSnapshot(before);
    return this.getSummary();
  }

  updateLayerFilter(
    layerId: string,
    filterUid: string,
    patch: Partial<LiveFilterInstance>,
    recordHistory = false
  ): EngineStateSummary {
    const list = cloneFilterList(this.layerFilters.get(layerId));
    const idx = list.findIndex((f) => f.uid === filterUid);
    if (idx < 0) return this.getSummary();
    const before = recordHistory ? this.captureFullStateSnapshot() : null;
    list[idx] = {
      ...list[idx],
      ...patch,
      params: patch.params ? { ...list[idx].params, ...patch.params } : list[idx].params,
    };
    this.layerFilters.set(layerId, list);
    this.invalidateFilterCache(layerId);
    if (before) this.recordStructuralSnapshot(before);
    return this.getSummary();
  }

  removeLayerFilter(layerId: string, filterUid: string): EngineStateSummary {
    const before = this.captureFullStateSnapshot();
    const list = cloneFilterList(this.layerFilters.get(layerId)).filter((f) => f.uid !== filterUid);
    this.layerFilters.set(layerId, list);
    this.invalidateFilterCache(layerId);
    this.recordStructuralSnapshot(before);
    return this.getSummary();
  }

  bakeLayerFilters(layerId = this.activeLayerId): EngineStateSummary {
    const layer = this.layers.find((l) => l.id === layerId);
    if (!layer || layer.locked) return this.getSummary();
    const rendered = this.getRenderedLayerCanvas(layerId);
    const dst = this.layerCanvases.get(layerId);
    const ctx = dst && getLayerContext(dst);
    if (!rendered || !ctx) return this.getSummary();
    const before = this.captureFullStateSnapshot();
    if (rendered !== dst) {
      ctx.clearRect(0, 0, this.width, this.height);
      ctx.drawImage(rendered, 0, 0);
    }
    this.layerFilters.delete(layerId);
    this.captureLayerPixels(layerId);
    this.recordStructuralSnapshot(before);
    return this.getSummary();
  }

  private getRenderedLayerCanvas(layerId: string): HTMLCanvasElement | null {
    const raw = this.layerCanvases.get(layerId);
    if (!raw) return null;
    const filters = this.layerFilters.get(layerId);
    if (!filters || !filters.some((f) => f.enabled && f.opacity > 0.001)) {
      return raw;
    }
    const cached = this.filteredLayerCache.get(layerId);
    if (cached) return cached;

    const out = createOffscreenCanvas(this.width, this.height);
    const ctx = getLayerContext(out);
    if (!ctx) return raw;
    ctx.drawImage(raw, 0, 0);
    const imgData = ctx.getImageData(0, 0, this.width, this.height);
    for (const flt of filters) {
      if (flt.enabled && flt.opacity > 0.001) {
        applyStudioFilterToImageData(imgData, flt);
      }
    }
    ctx.putImageData(imgData, 0, 0);
    this.filteredLayerCache.set(layerId, out);
    return out;
  }

  // ---------- Canvas Reset / Reversible-Delta & Dirty-Rect History ----------

  resetToNewCanvas(options?: {
    width?: number;
    height?: number;
    transparentBg?: boolean;
  }): EngineStateSummary {
    if (options?.width !== undefined || options?.height !== undefined) {
      this.width = clampCanvasDimension(options.width ?? this.width, PRO_STUDIO_CANVAS_WIDTH);
      this.height = clampCanvasDimension(options.height ?? this.height, PRO_STUDIO_CANVAS_HEIGHT);
      this.resizeAuxCanvases(this.width, this.height);
    }
    this.knifeCarryColor = null;
    this.selection = null;
    this.activeTransform = null;
    this.transformSourceCanvas = null;
    this.transformBeforeSnapshot = null;
    this.activeStrokeRuntime = null;
    this.activeStrokePreset = null;
    this.activeStrokeOverrides = null;
    this.activeStrokeLayerId = null;
    this.activeStrokeOnLiveCanvas = false;
    this.activeStrokeIsErase = false;
    this.activeStrokeRenderParams = null;
    this.layerCanvases.clear();
    this.layerFilters.clear();
    this.filteredLayerCache.clear();
    this.committedPixels.clear();
    this.revokeAllThumbnailBlobUrls();
    this.thumbnails.clear();
    this.serializedLayerCache.clear();
    this.undoStack = [];
    this.redoStack = [];
    this.layerCounter = 2;

    const bgMeta: ProLayerMeta = {
      id: 'layer_bg',
      name: options?.transparentBg ? 'Nền trong suốt' : 'Nền giấy',
      visible: true,
      locked: false,
      alphaLock: false,
      clipped: false,
      isReference: false,
      opacity: 1,
      blendMode: 'source-over',
    };
    const drawMeta: ProLayerMeta = {
      id: 'layer_1',
      name: 'Layer 1',
      visible: true,
      locked: false,
      alphaLock: false,
      clipped: false,
      isReference: false,
      opacity: 1,
      blendMode: 'source-over',
    };

    const bgCanvas = createOffscreenCanvas(this.width, this.height);
    const bgCtx = getLayerContext(bgCanvas);
    if (bgCtx && !options?.transparentBg) {
      bgCtx.fillStyle = '#FFFFFF';
      bgCtx.fillRect(0, 0, this.width, this.height);
    }

    const drawCanvas = createOffscreenCanvas(this.width, this.height);
    getLayerContext(drawCanvas);

    this.layerCanvases.set(bgMeta.id, bgCanvas);
    this.layerCanvases.set(drawMeta.id, drawCanvas);
    this.layers = [bgMeta, drawMeta];
    this.activeLayerId = drawMeta.id;
    this.refreshAllThumbnails(false);
    return this.getSummary();
  }

  private getOrCaptureLayerImageData(layerId: string): ImageData | null {
    const cached = this.committedPixels.get(layerId);
    if (cached && cached.width === this.width && cached.height === this.height) {
      return cached;
    }
    const canvas = this.layerCanvases.get(layerId);
    const ctx = canvas && getLayerContext(canvas);
    if (!ctx) return null;
    const imgData = ctx.getImageData(0, 0, this.width, this.height);
    this.committedPixels.set(layerId, imgData);
    return imgData;
  }

  private captureLayerPixels(layerId: string, deferThumb = true) {
    this.invalidateLayerCaches(layerId);
    const canvas = this.layerCanvases.get(layerId);
    const ctx = canvas && getLayerContext(canvas);
    if (ctx) {
      this.committedPixels.set(layerId, ctx.getImageData(0, 0, this.width, this.height));
    }
    if (deferThumb) {
      this.scheduleLayerThumbnailRefresh(layerId);
    } else {
      this.refreshLayerThumbnailSync(layerId);
    }
  }

  private captureFullStateSnapshot(): FullStateSnapshot {
    const pixelMap = new Map<string, ImageData>();
    const filtersMap = new Map<string, LiveFilterInstance[]>();
    for (const layer of this.layers) {
      const imgData = this.getOrCaptureLayerImageData(layer.id);
      if (imgData) {
        pixelMap.set(layer.id, imgData);
      }
      const fl = this.layerFilters.get(layer.id);
      if (fl && fl.length > 0) {
        filtersMap.set(layer.id, cloneFilterList(fl));
      }
    }
    return {
      width: this.width,
      height: this.height,
      layers: cloneLayerMetas(this.layers),
      activeLayerId: this.activeLayerId,
      pixelMap,
      filtersMap,
    };
  }

  private pushHistoryEntry(entry: HistoryEntry) {
    this.undoStack.push(entry);
    if (this.undoStack.length > PRO_STUDIO_MAX_HISTORY) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  private recordStructuralSnapshot(before: FullStateSnapshot) {
    const after = this.captureFullStateSnapshot();
    this.pushHistoryEntry({ kind: 'snapshot', before, after });
  }

  private restoreSnapshot(snap: FullStateSnapshot) {
    if (snap.width !== this.width || snap.height !== this.height) {
      this.width = snap.width;
      this.height = snap.height;
      this.resizeAuxCanvases(this.width, this.height);
    }
    this.layers = cloneLayerMetas(snap.layers);
    this.activeLayerId = snap.activeLayerId;
    this.layerCanvases.clear();
    this.layerFilters.clear();
    this.filteredLayerCache.clear();
    this.committedPixels.clear();
    this.serializedLayerCache.clear();

    for (const layer of this.layers) {
      const canvas = createOffscreenCanvas(this.width, this.height);
      const ctx = getLayerContext(canvas);
      const imgData = snap.pixelMap.get(layer.id);
      if (ctx && imgData) {
        ctx.putImageData(imgData, 0, 0);
        this.committedPixels.set(layer.id, imgData);
      }
      this.layerCanvases.set(layer.id, canvas);
      const fl = snap.filtersMap.get(layer.id);
      if (fl && fl.length > 0) {
        this.layerFilters.set(layer.id, cloneFilterList(fl));
      }
    }
    this.refreshAllThumbnails(true);
  }

  private applyPixelPatch(layerId: string, rect: { x: number; y: number; w: number; h: number }, data: ImageData) {
    const canvas = this.layerCanvases.get(layerId);
    const ctx = canvas && getLayerContext(canvas);
    if (!ctx) return;
    ctx.putImageData(data, rect.x, rect.y);
    this.invalidateLayerCaches(layerId);
    this.scheduleLayerThumbnailRefresh(layerId);
  }

  private syncLayerMetaInHistory(layerId: string, opacity: number) {
    for (const stack of [this.undoStack, this.redoStack]) {
      for (const entry of stack) {
        if (entry.kind !== 'snapshot') continue;
        for (const snap of [entry.before, entry.after]) {
          const idx = snap.layers.findIndex((layer) => layer.id === layerId);
          if (idx >= 0) snap.layers[idx] = { ...snap.layers[idx], opacity };
        }
      }
    }
  }

  commitActiveLayerMutation(): EngineStateSummary {
    if (this.activeLayerId) {
      const before = this.captureFullStateSnapshot();
      this.captureLayerPixels(this.activeLayerId);
      this.recordStructuralSnapshot(before);
    }
    return this.getSummary();
  }

  undo(): EngineStateSummary {
    if (this.undoStack.length === 0) return this.getSummary();
    const entry = this.undoStack.pop()!;
    this.redoStack.push(entry);
    if (entry.kind === 'pixel-patch') {
      this.applyPixelPatch(entry.layerId, entry.rect, entry.before);
    } else {
      this.restoreSnapshot(entry.before);
    }
    return this.getSummary();
  }

  redo(): EngineStateSummary {
    if (this.redoStack.length === 0) return this.getSummary();
    const entry = this.redoStack.pop()!;
    this.undoStack.push(entry);
    if (entry.kind === 'pixel-patch') {
      this.applyPixelPatch(entry.layerId, entry.rect, entry.after);
    } else {
      this.restoreSnapshot(entry.after);
    }
    return this.getSummary();
  }

  // ---------- Layer CRUD & Image Import ----------

  addLayer(customName?: string): EngineStateSummary {
    if (this.layers.length >= PRO_STUDIO_MAX_LAYERS) {
      return this.getSummary();
    }
    const before = this.captureFullStateSnapshot();
    const id = `layer_${Date.now().toString(36)}_${this.layerCounter}`;
    const name = customName?.trim() || `Layer ${this.layerCounter}`;
    this.layerCounter += 1;

    const meta: ProLayerMeta = {
      id,
      name,
      visible: true,
      locked: false,
      alphaLock: false,
      clipped: false,
      isReference: false,
      opacity: 1,
      blendMode: 'source-over',
    };
    const canvas = createOffscreenCanvas(this.width, this.height);
    const ctx = getLayerContext(canvas);
    if (ctx) {
      this.committedPixels.set(id, ctx.getImageData(0, 0, this.width, this.height));
    }
    this.layerCanvases.set(id, canvas);

    const activeIdx = this.layers.findIndex((l) => l.id === this.activeLayerId);
    const insertAt = activeIdx >= 0 ? activeIdx + 1 : this.layers.length;
    this.layers.splice(insertAt, 0, meta);
    this.activeLayerId = id;
    this.scheduleLayerThumbnailRefresh(id, 40);
    this.recordStructuralSnapshot(before);
    return this.getSummary();
  }

  importImageAsLayer(img: HTMLImageElement, name = 'Ảnh nhập'): EngineStateSummary {
    if (this.layers.length >= PRO_STUDIO_MAX_LAYERS) return this.getSummary();
    const before = this.captureFullStateSnapshot();
    const id = `layer_img_${Date.now().toString(36)}_${this.layerCounter}`;
    this.layerCounter += 1;
    const meta: ProLayerMeta = {
      id,
      name: name.slice(0, 28),
      visible: true,
      locked: false,
      alphaLock: false,
      clipped: false,
      isReference: false,
      opacity: 1,
      blendMode: 'source-over',
    };
    const canvas = createOffscreenCanvas(this.width, this.height);
    const ctx = getLayerContext(canvas);
    if (ctx) {
      const iw = img.naturalWidth || img.width || this.width;
      const ih = img.naturalHeight || img.height || this.height;
      const scale = Math.min(this.width / iw, this.height / ih, 1);
      const dw = iw * scale;
      const dh = ih * scale;
      ctx.drawImage(img, (this.width - dw) * 0.5, (this.height - dh) * 0.5, dw, dh);
      this.committedPixels.set(id, ctx.getImageData(0, 0, this.width, this.height));
    }
    this.layerCanvases.set(id, canvas);
    const activeIdx = this.layers.findIndex((l) => l.id === this.activeLayerId);
    const insertAt = activeIdx >= 0 ? activeIdx + 1 : this.layers.length;
    this.layers.splice(insertAt, 0, meta);
    this.activeLayerId = id;
    this.scheduleLayerThumbnailRefresh(id, 40);
    this.recordStructuralSnapshot(before);
    return this.getSummary();
  }

  duplicateLayer(layerId = this.activeLayerId): EngineStateSummary {
    if (this.layers.length >= PRO_STUDIO_MAX_LAYERS) return this.getSummary();
    const idx = this.layers.findIndex((l) => l.id === layerId);
    if (idx < 0) return this.getSummary();
    const source = this.layers[idx];
    const sourceCanvas = this.layerCanvases.get(source.id);
    if (!sourceCanvas) return this.getSummary();

    const before = this.captureFullStateSnapshot();
    const newId = `layer_${Date.now().toString(36)}_${this.layerCounter}`;
    this.layerCounter += 1;
    const copyMeta: ProLayerMeta = {
      ...source,
      id: newId,
      name: `${source.name} (Bản sao)`.slice(0, 28),
      locked: false,
    };
    const copyCanvas = createOffscreenCanvas(this.width, this.height);
    const copyCtx = getLayerContext(copyCanvas);
    if (copyCtx) {
      copyCtx.drawImage(sourceCanvas, 0, 0);
      this.committedPixels.set(newId, copyCtx.getImageData(0, 0, this.width, this.height));
    }
    this.layerCanvases.set(newId, copyCanvas);
    const srcFilters = this.layerFilters.get(source.id);
    if (srcFilters && srcFilters.length > 0) {
      this.layerFilters.set(newId, cloneFilterList(srcFilters));
    }
    this.layers.splice(idx + 1, 0, copyMeta);
    this.activeLayerId = newId;
    this.scheduleLayerThumbnailRefresh(newId, 40);
    this.recordStructuralSnapshot(before);
    return this.getSummary();
  }

  deleteLayer(layerId: string): EngineStateSummary {
    if (this.layers.length <= 1) return this.getSummary();
    const idx = this.layers.findIndex((l) => l.id === layerId);
    if (idx < 0) return this.getSummary();
    if (this.layers[idx].locked) return this.getSummary();

    const before = this.captureFullStateSnapshot();
    this.layers.splice(idx, 1);
    this.layerCanvases.delete(layerId);
    this.layerFilters.delete(layerId);
    this.filteredLayerCache.delete(layerId);
    this.committedPixels.delete(layerId);
    this.revokeThumbnailBlobUrl(layerId);
    this.thumbnails.delete(layerId);
    this.serializedLayerCache.delete(layerId);
    if (this.layers[0]?.clipped) {
      this.layers[0] = { ...this.layers[0], clipped: false };
    }
    if (this.activeLayerId === layerId) {
      const nextIdx = Math.max(0, Math.min(this.layers.length - 1, idx - 1));
      this.activeLayerId = this.layers[nextIdx].id;
    }
    this.recordStructuralSnapshot(before);
    return this.getSummary();
  }

  reorderLayer(layerId: string, direction: 'up' | 'down'): EngineStateSummary {
    const next = moveLayerOrder(this.layers, layerId, direction);
    const changed = next.some((l, i) => l.id !== this.layers[i]?.id);
    if (!changed) return this.getSummary();
    const before = this.captureFullStateSnapshot();
    this.layers = next;
    this.recordStructuralSnapshot(before);
    return this.getSummary();
  }

  mergeDown(layerId = this.activeLayerId): EngineStateSummary {
    if (!canMergeLayerDown(this.layers, layerId)) return this.getSummary();
    const idx = this.layers.findIndex((l) => l.id === layerId);
    const upper = this.layers[idx];
    const lower = this.layers[idx - 1];
    const upperCanvas = this.getRenderedLayerCanvas(upper.id);
    const lowerCanvas = this.layerCanvases.get(lower.id);
    const lowerCtx = lowerCanvas && getLayerContext(lowerCanvas);
    if (!upperCanvas || !lowerCtx) return this.getSummary();

    const before = this.captureFullStateSnapshot();
    lowerCtx.save();
    lowerCtx.globalAlpha = Math.max(0, Math.min(1, upper.opacity));
    lowerCtx.globalCompositeOperation = upper.clipped ? 'source-atop' : upper.blendMode;
    lowerCtx.drawImage(upperCanvas, 0, 0);
    lowerCtx.restore();

    this.captureLayerPixels(lower.id);
    this.layers.splice(idx, 1);
    this.layerCanvases.delete(upper.id);
    this.layerFilters.delete(upper.id);
    this.filteredLayerCache.delete(upper.id);
    this.committedPixels.delete(upper.id);
    this.revokeThumbnailBlobUrl(upper.id);
    this.thumbnails.delete(upper.id);
    this.activeLayerId = lower.id;
    this.recordStructuralSnapshot(before);
    return this.getSummary();
  }

  clearLayer(layerId = this.activeLayerId): EngineStateSummary {
    const meta = this.layers.find((l) => l.id === layerId);
    if (!meta || meta.locked) return this.getSummary();
    const canvas = this.layerCanvases.get(layerId);
    const ctx = canvas && getLayerContext(canvas);
    if (!ctx) return this.getSummary();
    const before = this.captureFullStateSnapshot();
    ctx.clearRect(0, 0, this.width, this.height);
    this.captureLayerPixels(layerId);
    this.recordStructuralSnapshot(before);
    return this.getSummary();
  }

  updateLayerMeta(
    layerId: string,
    patch: Partial<
      Pick<
        ProLayerMeta,
        'name' | 'visible' | 'locked' | 'alphaLock' | 'clipped' | 'isReference' | 'opacity' | 'blendMode'
      >
    >,
    recordHistory = false
  ): EngineStateSummary {
    const idx = this.layers.findIndex((l) => l.id === layerId);
    if (idx < 0) return this.getSummary();
    const before = recordHistory ? this.captureFullStateSnapshot() : null;
    const prev = this.layers[idx];
    const nextClipped =
      patch.clipped !== undefined
        ? Boolean(patch.clipped) && canClipLayer(this.layers, layerId)
        : Boolean(prev.clipped);

    this.layers[idx] = {
      ...prev,
      ...patch,
      clipped: nextClipped,
      opacity:
        patch.opacity !== undefined
          ? Math.max(0, Math.min(1, Number(patch.opacity)))
          : prev.opacity,
      blendMode: (patch.blendMode ?? prev.blendMode) as ProBlendMode,
    };
    if (before) {
      this.recordStructuralSnapshot(before);
    } else if (patch.opacity !== undefined) {
      this.syncLayerMetaInHistory(layerId, this.layers[idx].opacity);
    }
    return this.getSummary();
  }

  // ---------- New Multi-Engine Studio Brush Session API (GPU Live Stroke + Dirty-Rect Undo) ----------

  private getSymmetryTransforms(symmetry: ProSymmetryMode): Array<(p: StudioStrokePoint) => StudioStrokePoint> {
    const id = (p: StudioStrokePoint) => p;
    if (symmetry === 'none') return [id];
    if (symmetry === 'vertical') {
      return [id, (p) => ({ ...p, x: this.width - p.x })];
    }
    if (symmetry === 'horizontal') {
      return [id, (p) => ({ ...p, y: this.height - p.y })];
    }
    if (symmetry === 'quadrant') {
      return [
        id,
        (p) => ({ ...p, x: this.width - p.x }),
        (p) => ({ ...p, y: this.height - p.y }),
        (p) => ({ ...p, x: this.width - p.x, y: this.height - p.y }),
      ];
    }
    // 6-fold radial mandala symmetry around canvas center
    const cx = this.width * 0.5;
    const cy = this.height * 0.5;
    const list: Array<(p: StudioStrokePoint) => StudioStrokePoint> = [];
    for (let k = 0; k < 6; k += 1) {
      const ang = (k * Math.PI * 2) / 6;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      list.push((p) => {
        const dx = p.x - cx;
        const dy = p.y - cy;
        return {
          ...p,
          x: cx + dx * cosA - dy * sinA,
          y: cy + dx * sinA + dy * cosA,
        };
      });
    }
    return list;
  }

  beginStudioStroke(
    preset: StudioBrushPreset,
    overrides: BrushOverrideSettings,
    options?: { dodgeBurn?: 'dodge' | 'burn' }
  ): boolean {
    const layer = this.getActiveLayer();
    if (!layer || layer.locked || !layer.visible) return false;
    const canvas = this.layerCanvases.get(layer.id);
    const ctx = canvas && getLayerContext(canvas);
    if (!canvas || !ctx) return false;

    const runtime = createStrokeRuntime();
    const needsPixels = needsLayerPixelReads(preset, overrides, options?.dodgeBurn);
    const useLiveGpuCanvas = !needsPixels && !this.hasEnabledFilters(layer.id);

    this.activeStrokeRuntime = runtime;
    this.activeStrokePreset = preset;
    this.activeStrokeOverrides = { ...overrides };
    this.activeStrokeLayerId = layer.id;
    this.activeStrokeOnLiveCanvas = useLiveGpuCanvas;
    this.activeStrokeIsErase = preset.execution === 'Erase';
    this.activeStrokeRenderParams = null;

    if (useLiveGpuCanvas) {
      // GPU live stroke canvas: zero full-layer CPU read on pointerdown and zero 4MB layer upload per frame!
      const strokeCtx = this.activeStrokeCanvas.getContext('2d');
      strokeCtx?.clearRect(0, 0, this.width, this.height);
    } else {
      // Fast GPU-to-GPU backup copy for dirty-rect undo of pixel-reading brushes (Oil, Smudge, Liquify, Retouch, Watercolor)
      const backup = this.ensurePreStrokeBackupCanvas();
      const backupCtx = getLayerContext(backup);
      if (backupCtx) {
        backupCtx.clearRect(0, 0, this.width, this.height);
        backupCtx.drawImage(canvas, 0, 0);
      }
      if (
        preset.execution === 'Watercolor' ||
        (preset.execution === 'Liquify' && preset.deform?.mode === 'Reconstruct')
      ) {
        runtime.preStrokeSnapshot = ctx.getImageData(0, 0, this.width, this.height);
      }
    }
    return true;
  }

  continueStudioStroke(
    from: StudioStrokePoint,
    to: StudioStrokePoint,
    fgHex: string,
    bgHex: string,
    options: {
      canvasPaperId: string;
      symmetry: ProSymmetryMode;
      cloneSource?: { x: number; y: number } | null;
      dodgeBurn?: 'dodge' | 'burn';
    }
  ): boolean {
    const layer = this.getActiveLayer();
    if (!layer || layer.locked || !layer.visible) return false;
    if (!this.activeStrokeRuntime || !this.activeStrokePreset || !this.activeStrokeOverrides) {
      return false;
    }

    // If tool unexpectedly switches to dodge/burn mid-stroke, safely fall back off live GPU canvas
    const drawOnLiveGpu = this.activeStrokeOnLiveCanvas && !options.dodgeBurn;
    const targetCanvas = drawOnLiveGpu
      ? this.activeStrokeCanvas
      : this.layerCanvases.get(layer.id);
    const ctx = drawOnLiveGpu
      ? targetCanvas?.getContext('2d')
      : targetCanvas && getLayerContext(targetCanvas);
    if (!ctx) return false;

    const fg = hexToRgba(fgHex, 255);
    const bg = hexToRgba(bgHex, 255);
    const fgRgb: [number, number, number] = [fg[0], fg[1], fg[2]];
    const bgRgb: [number, number, number] = [bg[0], bg[1], bg[2]];
    const transforms = this.getSymmetryTransforms(options.symmetry);

    if (drawOnLiveGpu && this.activeStrokeRuntime.recordedSegments.length < 4000) {
      this.activeStrokeRenderParams = {
        fgHex,
        bgHex,
        canvasPaperId: options.canvasPaperId,
        symmetry: options.symmetry,
        cloneSource: options.cloneSource ?? null,
        dodgeBurn: options.dodgeBurn,
      };
      this.activeStrokeRuntime.recordedSegments.push({
        from: { ...from },
        to: { ...to },
      });
    }

    ctx.save();
    if (this.selection) {
      this.applySelectionClip(ctx);
    }
    let painted = false;
    for (const mapPt of transforms) {
      const ok = this.stampRenderer.renderStrokeSegment(
        ctx,
        this.width,
        this.height,
        this.activeStrokePreset,
        this.activeStrokeOverrides,
        mapPt(from),
        mapPt(to),
        fgRgb,
        bgRgb,
        options.canvasPaperId,
        drawOnLiveGpu ? false : layer.alphaLock,
        this.activeStrokeRuntime,
        options.cloneSource ?? null,
        options.dodgeBurn,
        drawOnLiveGpu && this.activeStrokeIsErase
      );
      if (ok) painted = true;
    }
    ctx.restore();

    if (painted && !drawOnLiveGpu) {
      this.invalidateFilterCache(layer.id);
    }
    return painted;
  }

  endStudioStroke(): EngineStateSummary {
    const layer = this.getActiveLayer();
    const runtime = this.activeStrokeRuntime;
    const preset = this.activeStrokePreset;
    const overrides = this.activeStrokeOverrides;
    const wasOnLiveGpu = this.activeStrokeOnLiveCanvas;
    const wasErase = this.activeStrokeIsErase;
    const renderParams = this.activeStrokeRenderParams;

    if (layer && runtime && preset && overrides && preset.execution === 'Watercolor') {
      const canvas = this.layerCanvases.get(layer.id);
      const ctx = canvas && getLayerContext(canvas);
      if (ctx) {
        const edgeW = Math.max(1, Math.min(8, Math.round(preset.rendering.edgeWidth || 3)));
        ctx.save();
        if (this.selection) this.applySelectionClip(ctx);
        this.stampRenderer.finalizeWatercolorStroke(
          ctx,
          this.width,
          this.height,
          runtime,
          overrides.wetEdge || preset.rendering.wetEdge || 0.55,
          preset.rendering.burntEdge || 0.28,
          edgeW,
          overrides.opacity,
          layer.alphaLock
        );
        ctx.restore();
        if (Number.isFinite(runtime.wcDirtyMinX) && runtime.wcDirtyMaxX > runtime.wcDirtyMinX) {
          runtime.dirtyMinX = Math.min(runtime.dirtyMinX, Math.max(0, Math.floor(runtime.wcDirtyMinX) - edgeW * 2));
          runtime.dirtyMinY = Math.min(runtime.dirtyMinY, Math.max(0, Math.floor(runtime.wcDirtyMinY) - edgeW * 2));
          runtime.dirtyMaxX = Math.max(runtime.dirtyMaxX, Math.min(this.width, Math.ceil(runtime.wcDirtyMaxX) + edgeW * 2));
          runtime.dirtyMaxY = Math.max(runtime.dirtyMaxY, Math.min(this.height, Math.ceil(runtime.wcDirtyMaxY) + edgeW * 2));
        }
      }
    }

    this.activeStrokeRuntime = null;
    this.activeStrokePreset = null;
    this.activeStrokeOverrides = null;
    this.activeStrokeLayerId = null;
    this.activeStrokeOnLiveCanvas = false;
    this.activeStrokeIsErase = false;
    this.activeStrokeRenderParams = null;

    if (layer && runtime) {
      const canvas = this.layerCanvases.get(layer.id);
      const layerCtx = canvas && getLayerContext(canvas);
      const hasDirtyRect =
        Number.isFinite(runtime.dirtyMinX) &&
        Number.isFinite(runtime.dirtyMinY) &&
        runtime.dirtyMaxX > runtime.dirtyMinX &&
        runtime.dirtyMaxY > runtime.dirtyMinY;

      if (layerCtx && hasDirtyRect) {
        const x0 = Math.max(0, Math.floor(runtime.dirtyMinX));
        const y0 = Math.max(0, Math.floor(runtime.dirtyMinY));
        const x1 = Math.min(this.width, Math.ceil(runtime.dirtyMaxX));
        const y1 = Math.min(this.height, Math.ceil(runtime.dirtyMaxY));
        const bw = x1 - x0;
        const bh = y1 - y0;

        if (bw > 0 && bh > 0) {
          if (wasOnLiveGpu) {
            const strokeCtx = this.activeStrokeCanvas.getContext('2d');

            // Apply crisp calligraphic BOTH-END taper replay on the GPU live stroke canvas
            // (resolves blunt fat ends on mouse/touch Auto-taper and Fixed/Proportional modes!)
            if (
              strokeCtx &&
              preset &&
              overrides &&
              renderParams &&
              !wasErase &&
              runtime.recordedSegments.length >= 2
            ) {
              const taperMode = overrides.taperMode ?? preset.taper.mode;
              const isPenStroke = runtime.recordedSegments.some((seg) =>
                Boolean(seg.to.isPen || seg.from.isPen)
              );
              const transforms = this.getSymmetryTransforms(renderParams.symmetry);
              const fg = hexToRgba(renderParams.fgHex, 255);
              const bg = hexToRgba(renderParams.bgHex, 255);
              const fgRgb: [number, number, number] = [fg[0], fg[1], fg[2]];
              const bgRgb: [number, number, number] = [bg[0], bg[1], bg[2]];
              const symCount = Math.max(1, transforms.length);
              const singlePathDistPx = runtime.distancePx / symCount;

              const shouldReplayBothEnds =
                taperMode !== 'Off' &&
                !(taperMode === 'Auto' && isPenStroke) &&
                singlePathDistPx > overrides.size * 0.4;

              if (shouldReplayBothEnds) {
                const totalDiam = Math.max(0.5, singlePathDistPx / Math.max(1, overrides.size));
                strokeCtx.clearRect(x0, y0, bw, bh);
                const replayRuntime = createStrokeRuntime(runtime.strokeSeed);
                strokeCtx.save();
                if (this.selection) this.applySelectionClip(strokeCtx);
                for (const seg of runtime.recordedSegments) {
                  for (const mapPt of transforms) {
                    this.stampRenderer.renderStrokeSegment(
                      strokeCtx,
                      this.width,
                      this.height,
                      preset,
                      overrides,
                      mapPt(seg.from),
                      mapPt(seg.to),
                      fgRgb,
                      bgRgb,
                      renderParams.canvasPaperId,
                      false,
                      replayRuntime,
                      renderParams.cloneSource,
                      renderParams.dodgeBurn,
                      false,
                      totalDiam * symCount
                    );
                  }
                }
                strokeCtx.restore();
              } else if (isPenStroke && taperMode === 'Auto') {
                // Smooth short lift-off tail if hardware stylus lifted suddenly while pressure was still high
                const lastSeg = runtime.recordedSegments[runtime.recordedSegments.length - 1];
                const ddx = lastSeg.to.x - lastSeg.from.x;
                const ddy = lastSeg.to.y - lastSeg.from.y;
                const segLen = Math.hypot(ddx, ddy);
                if (segLen >= 1.5 && lastSeg.to.pressure > 0.16) {
                  const tailLen = Math.min(Math.max(4, overrides.size * 0.45), segLen * 0.85);
                  const tailTo: StudioStrokePoint = {
                    ...lastSeg.to,
                    x: lastSeg.to.x + (ddx / segLen) * tailLen,
                    y: lastSeg.to.y + (ddy / segLen) * tailLen,
                    pressure: 0.03,
                  };
                  strokeCtx.save();
                  if (this.selection) this.applySelectionClip(strokeCtx);
                  for (const mapPt of transforms) {
                    this.stampRenderer.renderStrokeSegment(
                      strokeCtx,
                      this.width,
                      this.height,
                      preset,
                      overrides,
                      mapPt(lastSeg.to),
                      mapPt(tailTo),
                      fgRgb,
                      bgRgb,
                      renderParams.canvasPaperId,
                      false,
                      runtime,
                      renderParams.cloneSource,
                      renderParams.dodgeBurn,
                      false
                    );
                  }
                  strokeCtx.restore();
                }
              }
            }

            // Recompute final clamped dirty rect (in case pen lift-off tail extended by a few px)
            const fx0 = Math.max(0, Math.floor(runtime.dirtyMinX));
            const fy0 = Math.max(0, Math.floor(runtime.dirtyMinY));
            const fx1 = Math.min(this.width, Math.ceil(runtime.dirtyMaxX));
            const fy1 = Math.min(this.height, Math.ceil(runtime.dirtyMaxY));
            const fbw = Math.max(1, fx1 - fx0);
            const fbh = Math.max(1, fy1 - fy0);

            // Merge ONLY the dirty rect from GPU activeStrokeCanvas onto the layer & capture tight before/after patch!
            const before = layerCtx.getImageData(fx0, fy0, fbw, fbh);
            layerCtx.save();
            if (this.selection) this.applySelectionClip(layerCtx);
            layerCtx.globalCompositeOperation = wasErase
              ? 'destination-out'
              : layer.alphaLock
              ? 'source-atop'
              : 'source-over';
            layerCtx.drawImage(this.activeStrokeCanvas, fx0, fy0, fbw, fbh, fx0, fy0, fbw, fbh);
            layerCtx.restore();
            const after = layerCtx.getImageData(fx0, fy0, fbw, fbh);

            strokeCtx?.clearRect(fx0, fy0, fbw, fbh);

            this.invalidateLayerCaches(layer.id);
            this.pushHistoryEntry({
              kind: 'pixel-patch',
              layerId: layer.id,
              rect: { x: fx0, y: fy0, w: fbw, h: fbh },
              before,
              after,
            });
            this.scheduleLayerThumbnailRefresh(layer.id);
          } else {
            const backupCtx = this.preStrokeBackupCanvas
              ? getLayerContext(this.preStrokeBackupCanvas)
              : null;
            const before = backupCtx
              ? backupCtx.getImageData(x0, y0, bw, bh)
              : layerCtx.getImageData(x0, y0, bw, bh);
            const after = layerCtx.getImageData(x0, y0, bw, bh);

            this.invalidateLayerCaches(layer.id);
            this.pushHistoryEntry({
              kind: 'pixel-patch',
              layerId: layer.id,
              rect: { x: x0, y: y0, w: bw, h: bh },
              before,
              after,
            });
            this.scheduleLayerThumbnailRefresh(layer.id);
          }
        }
      } else if (wasOnLiveGpu) {
        this.activeStrokeCanvas.getContext('2d')?.clearRect(0, 0, this.width, this.height);
      }
    }

    return this.getSummary();
  }

  // ---------- Legacy Compatible Brush Method (Preserved for existing tests & direct callers) ----------

  private paintDab(
    ctx: CanvasRenderingContext2D,
    preset: ProBrushPreset,
    x: number,
    y: number,
    size: number,
    opacity: number,
    hardness: number,
    rgba: [number, number, number, number],
    pressure: number,
    angleRad: number,
    alphaLock: boolean
  ) {
    const p = Math.max(0.08, Math.min(1, Number.isFinite(pressure) && pressure > 0 ? pressure : 0.72));
    const widthScale = preset.minPressureWidth + (1 - preset.minPressureWidth) * p;
    const opacityScale = preset.minPressureOpacity + (1 - preset.minPressureOpacity) * p;
    const effectiveSize = preset.id === 'eraser' && size <= 3 ? size : Math.max(1, size * widthScale);
    const radius = Math.max(0.5, effectiveSize / 2);
    const dabAlpha = Math.max(0.02, Math.min(1, opacity * opacityScale));
    const h = Math.max(0.05, Math.min(1, hardness));
    const [r, g, b] = rgba;

    ctx.save();
    if (preset.id === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      if (size <= 2) {
        const pxSize = Math.max(1, Math.round(size));
        ctx.fillStyle = `rgba(0,0,0,${Math.max(0.2, opacity)})`;
        ctx.fillRect(
          Math.floor(x - pxSize / 2 + 0.5),
          Math.floor(y - pxSize / 2 + 0.5),
          pxSize,
          pxSize
        );
      } else {
        ctx.fillStyle = `rgba(0,0,0,${dabAlpha})`;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    ctx.globalCompositeOperation = alphaLock ? 'source-atop' : 'source-over';
    const grad = ctx.createRadialGradient(x, y, radius * h * 0.7, x, y, radius);
    grad.addColorStop(0, `rgba(${r},${g},${b},${dabAlpha})`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = h >= 0.92 ? `rgba(${r},${g},${b},${dabAlpha})` : grad;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    void angleRad;
    void deterministicNoise;
    ctx.restore();
  }

  strokeSegment(
    brushId: ProBrushId,
    from: ProPoint,
    to: ProPoint,
    size: number,
    opacity: number,
    hexColor: string,
    options?: { hardness?: number; symmetryVertical?: boolean }
  ): boolean {
    const layer = this.getActiveLayer();
    if (!layer || layer.locked || !layer.visible) return false;
    const canvas = this.layerCanvases.get(layer.id);
    const ctx = canvas && getLayerContext(canvas);
    if (!ctx) return false;

    const preset = PRO_BRUSH_PRESETS[brushId];
    const hardness = options?.hardness ?? preset.defaultHardness;
    const symmetryVertical = Boolean(options?.symmetryVertical);
    const rgba = hexToRgba(hexColor, 255);

    const drawPass = (p0: ProPoint, p1: ProPoint) => {
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const dist = Math.hypot(dx, dy);
      const angleRad = dist > 0.01 ? Math.atan2(dy, dx) : 0;
      const spacing =
        brushId === 'eraser' && size <= 3
          ? 0.5
          : Math.max(0.8, size * preset.spacingRatio);
      const steps = Math.max(1, Math.min(320, Math.ceil(dist / spacing)));

      for (let i = 0; i <= steps; i += 1) {
        const t = steps === 0 ? 1 : i / steps;
        const x = p0.x + dx * t;
        const y = p0.y + dy * t;
        const pressure = p0.pressure + (p1.pressure - p0.pressure) * t;
        this.paintDab(
          ctx,
          preset,
          x,
          y,
          size,
          opacity,
          hardness,
          rgba,
          pressure,
          angleRad,
          layer.alphaLock
        );
      }
    };

    drawPass(from, to);
    if (symmetryVertical) {
      drawPass(
        { x: this.width - from.x, y: from.y, pressure: from.pressure },
        { x: this.width - to.x, y: to.y, pressure: to.pressure }
      );
    }
    this.invalidateFilterCache(layer.id);
    return true;
  }

  // ---------- Region Fill, Enclose & Fill, Gradient, Geometric Shapes ----------

  fillPolygonActiveLayer(
    points: readonly ProPoint[],
    hexColor: string,
    opacity: number,
    symmetryVertical = false
  ): { filled: boolean; summary: EngineStateSummary } {
    if (points.length < 3) return { filled: false, summary: this.getSummary() };
    const layer = this.getActiveLayer();
    if (!layer || layer.locked || !layer.visible) {
      return { filled: false, summary: this.getSummary() };
    }
    const canvas = this.layerCanvases.get(layer.id);
    const ctx = canvas && getLayerContext(canvas);
    if (!ctx) return { filled: false, summary: this.getSummary() };

    const before = this.captureFullStateSnapshot();
    const [r, g, b] = hexToRgba(hexColor, 255);
    const fillPass = (pts: readonly ProPoint[]) => {
      ctx.save();
      if (this.selection) this.applySelectionClip(ctx);
      ctx.globalCompositeOperation = layer.alphaLock ? 'source-atop' : 'source-over';
      ctx.fillStyle = `rgba(${r},${g},${b},${Math.max(0.05, Math.min(1, opacity))})`;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i += 1) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    fillPass(points);
    if (symmetryVertical) {
      fillPass(points.map((p) => ({ x: this.width - p.x, y: p.y, pressure: p.pressure })));
    }

    this.captureLayerPixels(layer.id);
    this.recordStructuralSnapshot(before);
    return { filled: true, summary: this.getSummary() };
  }

  /**
   * Enclose & Fill (comic flatting hero tool):
   * Fills all enclosed regions inside the user's lasso loop that do not escape outside the lasso
   * across Reference Layers (or active layer) lineart!
   */
  encloseAndFillActiveLayer(
    polygon: readonly ProPoint[],
    hexColor: string,
    opacity: number,
    tolerance = 36
  ): { filled: boolean; summary: EngineStateSummary } {
    if (polygon.length < 3) return { filled: false, summary: this.getSummary() };
    const layer = this.getActiveLayer();
    if (!layer || layer.locked || !layer.visible) return { filled: false, summary: this.getSummary() };
    const canvas = this.layerCanvases.get(layer.id);
    const ctx = canvas && getLayerContext(canvas);
    if (!canvas || !ctx) return { filled: false, summary: this.getSummary() };

    // Build boundary mask from any Reference Layers (or composited lineart)
    const refCanvas = createOffscreenCanvas(this.width, this.height);
    const refCtx = getLayerContext(refCanvas);
    if (!refCtx) return { filled: false, summary: this.getSummary() };
    const refLayers = this.layers.filter((l) => l.visible && l.isReference);
    if (refLayers.length > 0) {
      for (const rl of refLayers) {
        const rc = this.layerCanvases.get(rl.id);
        if (rc) refCtx.drawImage(rc, 0, 0);
      }
    } else {
      refCtx.drawImage(canvas, 0, 0);
    }

    let minX = this.width, minY = this.height, maxX = 0, maxY = 0;
    for (const p of polygon) {
      minX = Math.min(minX, Math.floor(p.x));
      minY = Math.min(minY, Math.floor(p.y));
      maxX = Math.max(maxX, Math.ceil(p.x));
      maxY = Math.max(maxY, Math.ceil(p.y));
    }
    minX = Math.max(0, minX - 2);
    minY = Math.max(0, minY - 2);
    maxX = Math.min(this.width - 1, maxX + 2);
    maxY = Math.min(this.height - 1, maxY + 2);
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    if (bw < 3 || bh < 3) return { filled: false, summary: this.getSummary() };

    // Rasterize lasso mask in bounding box
    const maskCanvas = createOffscreenCanvas(bw, bh);
    const mCtx = getLayerContext(maskCanvas);
    if (!mCtx) return { filled: false, summary: this.getSummary() };
    mCtx.fillStyle = '#FFFFFF';
    mCtx.beginPath();
    mCtx.moveTo(polygon[0].x - minX, polygon[0].y - minY);
    for (let i = 1; i < polygon.length; i += 1) {
      mCtx.lineTo(polygon[i].x - minX, polygon[i].y - minY);
    }
    mCtx.closePath();
    mCtx.fill();
    const lassoMask = mCtx.getImageData(0, 0, bw, bh).data;
    const refData = refCtx.getImageData(minX, minY, bw, bh).data;

    // Identify walls (dark opaque strokes on reference/active layer)
    const wall = new Uint8Array(bw * bh);
    const alphaCut = Math.max(24, 200 - tolerance * 2);
    for (let i = 0; i < bw * bh; i += 1) {
      const o = i * 4;
      const a = refData[o + 3];
      const luma = 0.2126 * refData[o] + 0.7152 * refData[o + 1] + 0.0722 * refData[o + 2];
      if (a > alphaCut && luma < 235) wall[i] = 1;
    }

    // BFS from all exterior pixels outside lasso to mark open (leaking) pixels
    const open = new Uint8Array(bw * bh);
    const queue = new Int32Array(bw * bh);
    let head = 0;
    let tail = 0;
    for (let y = 0; y < bh; y += 1) {
      for (let x = 0; x < bw; x += 1) {
        const idx = y * bw + x;
        const onEdge = x === 0 || y === 0 || x === bw - 1 || y === bh - 1;
        if ((onEdge || lassoMask[idx * 4 + 3] === 0) && !wall[idx]) {
          open[idx] = 1;
          queue[tail++] = idx;
        }
      }
    }
    while (head < tail) {
      const curr = queue[head++];
      const cx = curr % bw;
      const cy = (curr - cx) / bw;
      const neighbors = [
        cx > 0 ? curr - 1 : -1,
        cx < bw - 1 ? curr + 1 : -1,
        cy > 0 ? curr - bw : -1,
        cy < bh - 1 ? curr + bw : -1,
      ];
      for (const n of neighbors) {
        if (n >= 0 && !open[n] && !wall[n]) {
          open[n] = 1;
          queue[tail++] = n;
        }
      }
    }

    // Fill every enclosed non-wall pixel inside the lasso!
    const beforePatch = ctx.getImageData(minX, minY, bw, bh);
    const dstImg = new ImageData(new Uint8ClampedArray(beforePatch.data), bw, bh);
    const dd = dstImg.data;
    const [fr, fg, fb] = hexToRgba(hexColor, 255);
    const fa = Math.round(Math.max(0.05, Math.min(1, opacity)) * 255);
    let modified = false;
    for (let i = 0; i < bw * bh; i += 1) {
      if (!open[i] && !wall[i] && lassoMask[i * 4 + 3] > 0) {
        const o = i * 4;
        dd[o] = fr;
        dd[o + 1] = fg;
        dd[o + 2] = fb;
        dd[o + 3] = fa;
        modified = true;
      }
    }
    if (modified) {
      ctx.putImageData(dstImg, minX, minY);
      this.invalidateLayerCaches(layer.id);
      this.pushHistoryEntry({
        kind: 'pixel-patch',
        layerId: layer.id,
        rect: { x: minX, y: minY, w: bw, h: bh },
        before: beforePatch,
        after: dstImg,
      });
      this.scheduleLayerThumbnailRefresh(layer.id);
    }
    return { filled: modified, summary: this.getSummary() };
  }

  floodFillActiveLayer(
    x: number,
    y: number,
    hexColor: string,
    opacity: number,
    tolerance: number,
    options?: {
      useReferenceLayers?: boolean;
      expandPx?: number;
      gapClosePx?: number;
    }
  ): { filled: boolean; summary: EngineStateSummary } {
    const layer = this.getActiveLayer();
    if (!layer || layer.locked || !layer.visible) {
      return { filled: false, summary: this.getSummary() };
    }
    const canvas = this.layerCanvases.get(layer.id);
    const ctx = canvas && getLayerContext(canvas);
    if (!canvas || !ctx) return { filled: false, summary: this.getSummary() };

    const useRef = Boolean(options?.useReferenceLayers);
    const expandPx = Math.max(0, Math.min(6, Math.round(options?.expandPx ?? 0)));
    const gapClosePx = Math.max(0, Math.min(6, Math.round(options?.gapClosePx ?? 0)));
    const fillRgba = hexToRgba(hexColor, Math.round(Math.max(0.05, Math.min(1, opacity)) * 255));
    const [fr, fg, fb, fa] = fillRgba;

    if (!useRef && expandPx === 0 && gapClosePx === 0 && !this.selection) {
      const imgData = ctx.getImageData(0, 0, this.width, this.height);
      const before = this.captureFullStateSnapshot();
      const modified = scanlineFloodFill(
        imgData.data,
        this.width,
        this.height,
        x,
        y,
        fillRgba,
        tolerance
      );
      if (modified) {
        if (layer.alphaLock) {
          const orig = ctx.getImageData(0, 0, this.width, this.height).data;
          const dd = imgData.data;
          for (let i = 0; i < dd.length; i += 4) {
            if (orig[i + 3] === 0) {
              dd[i] = orig[i];
              dd[i + 1] = orig[i + 1];
              dd[i + 2] = orig[i + 2];
              dd[i + 3] = 0;
            }
          }
        }
        ctx.putImageData(imgData, 0, 0);
        this.captureLayerPixels(layer.id);
        this.recordStructuralSnapshot(before);
      }
      return { filled: modified, summary: this.getSummary() };
    }

    // Build sampling image buffer: Reference layers -> All visible layers -> Active layer fallback.
    let sampleData: Uint8ClampedArray;
    if (useRef) {
      const refCanvas = createOffscreenCanvas(this.width, this.height);
      const refCtx = getLayerContext(refCanvas);
      if (!refCtx) return { filled: false, summary: this.getSummary() };
      const refLayers = this.layers.filter((l) => l.visible && l.isReference);
      const layersToSample =
        refLayers.length > 0 ? refLayers : this.layers.filter((l) => l.visible);
      for (const rl of layersToSample) {
        const rc = this.layerCanvases.get(rl.id);
        if (rc) {
          refCtx.save();
          refCtx.globalAlpha = Math.max(0, Math.min(1, rl.opacity));
          refCtx.drawImage(rc, 0, 0);
          refCtx.restore();
        }
      }
      sampleData = refCtx.getImageData(0, 0, this.width, this.height).data;
    } else {
      sampleData = ctx.getImageData(0, 0, this.width, this.height).data;
    }

    const mask = computeReferenceFloodFillMask(
      sampleData,
      this.width,
      this.height,
      x,
      y,
      tolerance,
      gapClosePx,
      expandPx
    );
    if (!mask) return { filled: false, summary: this.getSummary() };

    const before = this.captureFullStateSnapshot();
    const paintCanvas = createOffscreenCanvas(this.width, this.height);
    const paintCtx = getLayerContext(paintCanvas);
    if (!paintCtx) return { filled: false, summary: this.getSummary() };

    const patch = paintCtx.createImageData(this.width, this.height);
    const pd = patch.data;
    const total = this.width * this.height;
    let hasPixel = false;
    for (let i = 0; i < total; i += 1) {
      if (mask[i]) {
        const o = i * 4;
        pd[o] = fr;
        pd[o + 1] = fg;
        pd[o + 2] = fb;
        pd[o + 3] = fa;
        hasPixel = true;
      }
    }
    if (!hasPixel) return { filled: false, summary: this.getSummary() };
    paintCtx.putImageData(patch, 0, 0);

    ctx.save();
    if (this.selection) this.applySelectionClip(ctx);
    ctx.globalCompositeOperation = layer.alphaLock ? 'source-atop' : 'source-over';
    ctx.drawImage(paintCanvas, 0, 0);
    ctx.restore();

    this.captureLayerPixels(layer.id);
    this.recordStructuralSnapshot(before);
    return { filled: true, summary: this.getSummary() };
  }

  applyGradientActiveLayer(
    from: { x: number; y: number },
    to: { x: number; y: number },
    fgHex: string,
    bgHex: string,
    opacity: number,
    style: 'linear' | 'radial' = 'linear',
    toTransparent = false
  ): EngineStateSummary {
    const layer = this.getActiveLayer();
    if (!layer || layer.locked || !layer.visible) return this.getSummary();
    const canvas = this.layerCanvases.get(layer.id);
    const ctx = canvas && getLayerContext(canvas);
    if (!ctx) return this.getSummary();

    const before = this.captureFullStateSnapshot();
    const [r1, g1, b1] = hexToRgba(fgHex, 255);
    const [r2, g2, b2] = hexToRgba(bgHex, 255);
    const a = Math.max(0.05, Math.min(1, opacity));
    ctx.save();
    if (this.selection) this.applySelectionClip(ctx);
    ctx.globalCompositeOperation = layer.alphaLock ? 'source-atop' : 'source-over';
    const dist = Math.max(2, Math.hypot(to.x - from.x, to.y - from.y));
    const grad =
      style === 'radial'
        ? ctx.createRadialGradient(from.x, from.y, 0, from.x, from.y, dist)
        : ctx.createLinearGradient(from.x, from.y, to.x, to.y);
    grad.addColorStop(0, `rgba(${r1},${g1},${b1},${a})`);
    grad.addColorStop(1, toTransparent ? `rgba(${r1},${g1},${b1},0)` : `rgba(${r2},${g2},${b2},${a})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.restore();
    this.captureLayerPixels(layer.id);
    this.recordStructuralSnapshot(before);
    return this.getSummary();
  }

  drawGeometricShapeActiveLayer(
    kind: 'line' | 'rect' | 'ellipse',
    from: { x: number; y: number },
    to: { x: number; y: number },
    hexColor: string,
    strokeWidth: number,
    opacity: number,
    filled = false
  ): EngineStateSummary {
    const layer = this.getActiveLayer();
    if (!layer || layer.locked || !layer.visible) return this.getSummary();
    const canvas = this.layerCanvases.get(layer.id);
    const ctx = canvas && getLayerContext(canvas);
    if (!ctx) return this.getSummary();

    const before = this.captureFullStateSnapshot();
    const [r, g, b] = hexToRgba(hexColor, 255);
    const color = `rgba(${r},${g},${b},${Math.max(0.05, Math.min(1, opacity))})`;
    ctx.save();
    if (this.selection) this.applySelectionClip(ctx);
    ctx.globalCompositeOperation = layer.alphaLock ? 'source-atop' : 'source-over';
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = Math.max(1, strokeWidth);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    if (kind === 'line') {
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    } else if (kind === 'rect') {
      const rx = Math.min(from.x, to.x);
      const ry = Math.min(from.y, to.y);
      const rw = Math.abs(to.x - from.x);
      const rh = Math.abs(to.y - from.y);
      ctx.rect(rx, ry, rw, rh);
      if (filled) ctx.fill();
      else ctx.stroke();
    } else {
      const cx = (from.x + to.x) * 0.5;
      const cy = (from.y + to.y) * 0.5;
      const rx = Math.max(1, Math.abs(to.x - from.x) * 0.5);
      const ry = Math.max(1, Math.abs(to.y - from.y) * 0.5);
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      if (filled) ctx.fill();
      else ctx.stroke();
    }
    ctx.restore();
    this.captureLayerPixels(layer.id);
    this.recordStructuralSnapshot(before);
    return this.getSummary();
  }

  // ---------- Compositing (GPU Live Stroke + Clipping Masks + Live Layer Filters + Proof Grayscale) ----------

  private getEffectiveLayerCanvas(layer: ProLayerMeta): HTMLCanvasElement | null {
    const base = this.getRenderedLayerCanvas(layer.id);
    if (!base) return null;
    if (
      !this.activeStrokeOnLiveCanvas ||
      this.activeStrokeLayerId !== layer.id ||
      !this.activeStrokeRuntime
    ) {
      return base;
    }
    const rt = this.activeStrokeRuntime;
    if (!Number.isFinite(rt.dirtyMinX) || rt.dirtyMaxX <= rt.dirtyMinX) {
      return base;
    }
    const cCtx = this.activeStrokeCompositeScratch.getContext('2d');
    if (!cCtx) return base;
    cCtx.clearRect(0, 0, this.width, this.height);
    cCtx.globalAlpha = 1;
    cCtx.globalCompositeOperation = 'source-over';
    cCtx.drawImage(base, 0, 0);
    cCtx.save();
    if (this.selection) this.applySelectionClip(cCtx);
    cCtx.globalCompositeOperation = this.activeStrokeIsErase
      ? 'destination-out'
      : layer.alphaLock
      ? 'source-atop'
      : 'source-over';
    cCtx.drawImage(this.activeStrokeCanvas, 0, 0);
    cCtx.restore();
    return this.activeStrokeCompositeScratch;
  }

  compositeTo(displayCanvas: HTMLCanvasElement, options?: { proofGrayscale?: boolean }) {
    if (displayCanvas.width !== this.width || displayCanvas.height !== this.height) {
      displayCanvas.width = this.width;
      displayCanvas.height = this.height;
    }
    const ctx = displayCanvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, this.width, this.height);

    const hasLiveStroke =
      this.activeStrokeOnLiveCanvas &&
      this.activeStrokeRuntime !== null &&
      Number.isFinite(this.activeStrokeRuntime.dirtyMinX) &&
      this.activeStrokeRuntime.dirtyMaxX > this.activeStrokeRuntime.dirtyMinX;

    let i = 0;
    while (i < this.layers.length) {
      const base = this.layers[i];
      let j = i + 1;
      while (j < this.layers.length && this.layers[j].clipped) {
        j += 1;
      }

      const hasClippedChildren = j > i + 1;

      if (!base.visible || base.opacity <= 0) {
        i = j;
        continue;
      }

      const isBaseLiveFastPath =
        hasLiveStroke &&
        !hasClippedChildren &&
        this.activeStrokeLayerId === base.id &&
        !this.activeStrokeIsErase &&
        !base.alphaLock &&
        base.opacity >= 0.999 &&
        base.blendMode === 'source-over';

      if (isBaseLiveFastPath) {
        const rawBase = this.getRenderedLayerCanvas(base.id);
        if (rawBase) {
          ctx.save();
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
          ctx.drawImage(rawBase, 0, 0);
          if (this.selection) this.applySelectionClip(ctx);
          ctx.drawImage(this.activeStrokeCanvas, 0, 0);
          ctx.restore();
        }
        i = j;
        continue;
      }

      const baseCanvas = this.getEffectiveLayerCanvas(base);
      if (!baseCanvas) {
        i = j;
        continue;
      }

      if (!hasClippedChildren) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, base.opacity));
        ctx.globalCompositeOperation = base.blendMode;
        ctx.drawImage(baseCanvas, 0, 0);
        ctx.restore();
      } else {
        const sCtx = this.clipScratchCanvas.getContext('2d');
        if (sCtx) {
          sCtx.clearRect(0, 0, this.width, this.height);
          sCtx.globalAlpha = 1;
          sCtx.globalCompositeOperation = 'source-over';
          sCtx.drawImage(baseCanvas, 0, 0);

          for (let k = i + 1; k < j; k += 1) {
            const child = this.layers[k];
            if (!child.visible || child.opacity <= 0) continue;
            const childCanvas = this.getEffectiveLayerCanvas(child);
            if (!childCanvas) continue;
            sCtx.save();
            sCtx.globalAlpha = Math.max(0, Math.min(1, child.opacity));
            sCtx.globalCompositeOperation = 'source-atop';
            sCtx.drawImage(childCanvas, 0, 0);
            sCtx.restore();
          }

          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, base.opacity));
          ctx.globalCompositeOperation = base.blendMode;
          ctx.drawImage(this.clipScratchCanvas, 0, 0);
          ctx.restore();
        }
      }

      i = j;
    }

    if (options?.proofGrayscale) {
      ctx.save();
      ctx.globalCompositeOperation = 'saturation';
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }
  }

  sampleCompositedColor(displayCanvas: HTMLCanvasElement, x: number, y: number): string | null {
    const px = Math.floor(x);
    const py = Math.floor(y);
    if (px < 0 || px >= this.width || py < 0 || py >= this.height) return null;
    // Read via tiny 1x1 scratch canvas so displayCanvas stays 100% GPU-accelerated!
    const eCtx = this.eyedropScratchCanvas.getContext('2d', { willReadFrequently: true });
    if (!eCtx) return null;
    eCtx.clearRect(0, 0, 1, 1);
    eCtx.drawImage(displayCanvas, px, py, 1, 1, 0, 0, 1, 1);
    const pixel = eCtx.getImageData(0, 0, 1, 1).data;
    if (pixel[3] === 0) return null;
    return rgbaToHex(pixel[0], pixel[1], pixel[2]);
  }

  exportFlattenedPngDataUrl(mimeType: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/png', quality = 0.94): string {
    const out = createOffscreenCanvas(this.width, this.height);
    if (mimeType === 'image/jpeg') {
      const ctx = out.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, this.width, this.height);
      }
    }
    this.compositeTo(out);
    return out.toDataURL(mimeType, quality);
  }

  serializeDraft(fgColor: string, bgColor: string): Omit<ProStudioDraftRecord, 'id' | 'savedAt'> {
    return {
      width: this.width,
      height: this.height,
      activeLayerId: this.activeLayerId,
      fgColor,
      bgColor,
      layers: this.layers.map((meta) => {
        const cached = this.serializedLayerCache.get(meta.id);
        if (cached !== undefined) {
          return { meta: { ...meta }, dataUrl: cached };
        }
        const canvas = this.layerCanvases.get(meta.id);
        const dataUrl = canvas ? canvas.toDataURL('image/png') : '';
        this.serializedLayerCache.set(meta.id, dataUrl);
        return {
          meta: { ...meta },
          dataUrl,
        };
      }),
    };
  }

  async serializeDraftAsync(
    fgColor: string,
    bgColor: string,
    extra?: { paperId?: string; projectName?: string }
  ): Promise<Omit<ProStudioDraftRecord, 'id' | 'savedAt'>> {
    const layers = await Promise.all(
      this.layers.map(async (meta) => {
        const cached = this.serializedLayerCache.get(meta.id);
        if (cached !== undefined) {
          return { meta: { ...meta }, dataUrl: cached };
        }
        const canvas = this.layerCanvases.get(meta.id);
        const dataUrl = canvas ? await canvasToDataUrlAsync(canvas, 'image/png') : '';
        this.serializedLayerCache.set(meta.id, dataUrl);
        return {
          meta: { ...meta },
          dataUrl,
        };
      })
    );
    const layerFilters: Record<string, LiveFilterInstance[]> = {};
    for (const meta of this.layers) {
      const fl = this.layerFilters.get(meta.id);
      if (fl && fl.length > 0) {
        layerFilters[meta.id] = cloneFilterList(fl);
      }
    }
    return {
      version: 2,
      projectName: extra?.projectName,
      width: this.width,
      height: this.height,
      activeLayerId: this.activeLayerId,
      fgColor,
      bgColor,
      paperId: extra?.paperId || 'none',
      layerFilters,
      layers,
    };
  }

  async hydrateFromDraft(draft: ProStudioDraftRecord): Promise<EngineStateSummary> {
    if (!draft || !Array.isArray(draft.layers) || draft.layers.length === 0) {
      return this.resetToNewCanvas();
    }

    const nextW = clampCanvasDimension(draft.width, PRO_STUDIO_CANVAS_WIDTH);
    const nextH = clampCanvasDimension(draft.height, PRO_STUDIO_CANVAS_HEIGHT);
    if (nextW !== this.width || nextH !== this.height) {
      this.width = nextW;
      this.height = nextH;
      this.resizeAuxCanvases(this.width, this.height);
    }

    this.knifeCarryColor = null;
    this.selection = null;
    this.layerCanvases.clear();
    this.layerFilters.clear();
    this.filteredLayerCache.clear();
    this.committedPixels.clear();
    this.revokeAllThumbnailBlobUrls();
    this.thumbnails.clear();
    this.serializedLayerCache.clear();
    this.undoStack = [];
    this.redoStack = [];
    this.layers = [];
    this.layerCounter = draft.layers.length + 1;

    for (const item of draft.layers) {
      const meta: ProLayerMeta = {
        id: item.meta.id,
        name: item.meta.name || 'Layer',
        visible: item.meta.visible !== false,
        locked: Boolean(item.meta.locked),
        alphaLock: Boolean(item.meta.alphaLock),
        clipped: Boolean(item.meta.clipped),
        isReference: Boolean(item.meta.isReference),
        opacity: Number.isFinite(item.meta.opacity)
          ? Math.max(0, Math.min(1, item.meta.opacity))
          : 1,
        blendMode: item.meta.blendMode || 'source-over',
      };
      const canvas = createOffscreenCanvas(this.width, this.height);
      const ctx = getLayerContext(canvas);
      if (ctx && item.dataUrl) {
        const img = await loadImageFromDataUrl(item.dataUrl);
        if (img) {
          ctx.drawImage(img, 0, 0, this.width, this.height);
        }
      }
      this.layerCanvases.set(meta.id, canvas);
      this.layers.push(meta);
    }

    if (draft.layerFilters && typeof draft.layerFilters === 'object') {
      for (const layer of this.layers) {
        const savedFilters = draft.layerFilters[layer.id];
        if (Array.isArray(savedFilters) && savedFilters.length > 0) {
          this.layerFilters.set(layer.id, cloneFilterList(savedFilters));
        }
      }
    }

    if (this.layers[0]?.clipped) {
      this.layers[0] = { ...this.layers[0], clipped: false };
    }
    this.activeLayerId = this.layers.some((l) => l.id === draft.activeLayerId)
      ? draft.activeLayerId
      : this.layers[this.layers.length - 1].id;
    this.refreshAllThumbnails(true);
    return this.getSummary();
  }

  loadFromDrawableMedia(
    media: DecodedDrawableMedia,
    layerName = 'Tranh Pro'
  ): EngineStateSummary {
    const nextW = clampCanvasDimension(media.width, PRO_STUDIO_CANVAS_WIDTH);
    const nextH = clampCanvasDimension(media.height, PRO_STUDIO_CANVAS_HEIGHT);
    if (nextW !== this.width || nextH !== this.height) {
      this.width = nextW;
      this.height = nextH;
      this.resizeAuxCanvases(this.width, this.height);
    }

    this.knifeCarryColor = null;
    this.selection = null;
    this.layerCanvases.clear();
    this.layerFilters.clear();
    this.filteredLayerCache.clear();
    this.committedPixels.clear();
    this.revokeAllThumbnailBlobUrls();
    this.thumbnails.clear();
    this.serializedLayerCache.clear();
    this.undoStack = [];
    this.redoStack = [];
    this.layers = [];
    this.layerCounter = 2;

    const baseId = 'pro_layer_artwork';
    const baseMeta: ProLayerMeta = {
      id: baseId,
      name: layerName,
      visible: true,
      locked: false,
      alphaLock: false,
      clipped: false,
      isReference: false,
      opacity: 1,
      blendMode: 'source-over',
    };
    const baseCanvas = createOffscreenCanvas(this.width, this.height);
    drawDecodedMediaOntoCanvas(baseCanvas, media, this.width, this.height, 1);
    getLayerContext(baseCanvas);
    this.layerCanvases.set(baseId, baseCanvas);
    this.layers.push(baseMeta);

    const drawId = 'pro_layer_continue';
    const drawMeta: ProLayerMeta = {
      id: drawId,
      name: 'Layer vẽ tiếp',
      visible: true,
      locked: false,
      alphaLock: false,
      clipped: false,
      isReference: false,
      opacity: 1,
      blendMode: 'source-over',
    };
    const drawCanvas = createOffscreenCanvas(this.width, this.height);
    getLayerContext(drawCanvas);
    this.layerCanvases.set(drawId, drawCanvas);
    this.layers.push(drawMeta);

    this.activeLayerId = drawId;
    this.refreshAllThumbnails(true);
    return this.getSummary();
  }
}
