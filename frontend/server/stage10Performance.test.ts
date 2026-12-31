import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ProStudioCanvasEngine } from '../src/components/ProStudioCanvasEngine.ts';
import type { StudioBrushPreset } from '../src/services/proStudioAssets.ts';
import {
  needsLayerPixelReads,
  type BrushOverrideSettings,
} from '../src/studio/brushEngines.ts';
import { DEFAULT_TILT_CALIBRATION } from '../src/studio/pressureDynamics.ts';
import { getStrokeBounds } from '../src/utils/stage3ToolsLogic.ts';
import {
  ActiveStrokePathBuilder,
  buildHighlighterSvgPath,
  buildRibbonSvgPath,
  createStylusPressureChannel,
} from '../src/utils/stylusEngine.ts';
import type { StrokeItem, StrokePoint } from '../src/types/board.ts';

/**
 * Pixel-accurate minimal in-memory Canvas 2D mock for Node unit testing of
 * dirty-rect undo, GPU live stroke merging, and eraser alpha equivalence.
 */
function installPixelCanvasDocument() {
  const originalDoc = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalImageData = Object.getOwnPropertyDescriptor(globalThis, 'ImageData');

  class FakeImageData {
    width: number;
    height: number;
    data: Uint8ClampedArray;
    constructor(dataOrWidth: Uint8ClampedArray | number, widthOrHeight: number, maybeHeight?: number) {
      if (typeof dataOrWidth === 'number') {
        this.width = dataOrWidth;
        this.height = widthOrHeight;
        this.data = new Uint8ClampedArray(this.width * this.height * 4);
      } else {
        this.data = dataOrWidth;
        this.width = widthOrHeight;
        this.height = maybeHeight ?? Math.floor(dataOrWidth.length / (widthOrHeight * 4));
      }
    }
  }

  Object.defineProperty(globalThis, 'ImageData', {
    configurable: true,
    value: FakeImageData,
  });

  const makeCanvas = () => {
    let w = 0;
    let h = 0;
    let buf = new Uint8ClampedArray(0);
    const resize = (nw: number, nh: number) => {
      w = Math.max(0, Math.floor(nw));
      h = Math.max(0, Math.floor(nh));
      buf = new Uint8ClampedArray(w * h * 4);
    };

    let tx = 0;
    let ty = 0;
    let lastArc: { cx: number; cy: number; r: number } | null = null;
    const stateStack: Array<{ tx: number; ty: number; alpha: number; gco: string; fillStyle: string }> = [];

    const ctx: any = {
      canvas: null as any,
      fillStyle: '#000000',
      strokeStyle: '#000000',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      save() {
        stateStack.push({
          tx,
          ty,
          alpha: this.globalAlpha,
          gco: this.globalCompositeOperation,
          fillStyle: this.fillStyle,
        });
      },
      restore() {
        const s = stateStack.pop();
        if (s) {
          tx = s.tx;
          ty = s.ty;
          this.globalAlpha = s.alpha;
          this.globalCompositeOperation = s.gco;
          this.fillStyle = s.fillStyle;
        }
      },
      translate(dx: number, dy: number) {
        tx += dx;
        ty += dy;
      },
      rotate() {},
      scale() {},
      beginPath() {
        lastArc = null;
      },
      arc(cx: number, cy: number, r: number) {
        lastArc = { cx, cy, r };
      },
      rect() {},
      ellipse() {},
      moveTo() {},
      lineTo() {},
      closePath() {},
      clip() {},
      stroke() {},
      fill() {
        const cx = Math.round(tx + (lastArc ? lastArc.cx : 0));
        const cy = Math.round(ty + (lastArc ? lastArc.cy : 0));
        const rad = Math.max(2, Math.round(lastArc ? lastArc.r : 2));
        const r2 = rad * rad;
        for (let py = Math.max(0, cy - rad); py <= Math.min(h - 1, cy + rad); py += 1) {
          for (let px = Math.max(0, cx - rad); px <= Math.min(w - 1, cx + rad); px += 1) {
            if ((px - cx) * (px - cx) + (py - cy) * (py - cy) > r2) continue;
            const off = (py * w + px) * 4;
            if (this.globalCompositeOperation === 'destination-out') {
              buf[off + 3] = 0;
            } else {
              buf[off] = 37;
              buf[off + 1] = 99;
              buf[off + 2] = 235;
              buf[off + 3] = Math.round(Math.max(0, Math.min(1, this.globalAlpha)) * 255);
            }
          }
        }
      },
      clearRect(x: number, y: number, rw: number, rh: number) {
        const x0 = Math.max(0, Math.floor(x));
        const y0 = Math.max(0, Math.floor(y));
        const x1 = Math.min(w, Math.ceil(x + rw));
        const y1 = Math.min(h, Math.ceil(y + rh));
        for (let py = y0; py < y1; py += 1) {
          for (let px = x0; px < x1; px += 1) {
            const off = (py * w + px) * 4;
            buf[off] = 0;
            buf[off + 1] = 0;
            buf[off + 2] = 0;
            buf[off + 3] = 0;
          }
        }
      },
      fillRect(x: number, y: number, rw: number, rh: number) {
        const x0 = Math.max(0, Math.floor(tx + x));
        const y0 = Math.max(0, Math.floor(ty + y));
        const x1 = Math.min(w, Math.ceil(tx + x + rw));
        const y1 = Math.min(h, Math.ceil(ty + y + rh));
        const isWhite = String(this.fillStyle).toLowerCase() === '#ffffff';
        const r = isWhite ? 255 : 37;
        const g = isWhite ? 255 : 99;
        const b = isWhite ? 255 : 235;
        const a = Math.round(Math.max(0, Math.min(1, this.globalAlpha)) * 255);
        for (let py = y0; py < y1; py += 1) {
          for (let px = x0; px < x1; px += 1) {
            const off = (py * w + px) * 4;
            if (this.globalCompositeOperation === 'destination-out') {
              buf[off + 3] = 0;
            } else if (this.globalCompositeOperation === 'source-in') {
              if (buf[off + 3] > 0) {
                buf[off] = r;
                buf[off + 1] = g;
                buf[off + 2] = b;
              }
            } else {
              buf[off] = r;
              buf[off + 1] = g;
              buf[off + 2] = b;
              buf[off + 3] = a;
            }
          }
        }
      },
      drawImage(src: any, ...args: number[]) {
        const sBuf: Uint8ClampedArray | undefined = src?._getBuf?.();
        const sw: number = src?.width ?? 0;
        const sh: number = src?.height ?? 0;
        if (!sBuf || sw <= 0 || sh <= 0) return;

        let sx = 0, sy = 0, sWidth = sw, sHeight = sh;
        let dx = 0, dy = 0, dWidth = sw, dHeight = sh;
        if (args.length === 2) {
          [dx, dy] = args;
        } else if (args.length === 4) {
          [dx, dy, dWidth, dHeight] = args;
        } else if (args.length === 8) {
          [sx, sy, sWidth, sHeight, dx, dy, dWidth, dHeight] = args;
        }
        const ox = Math.floor(tx + dx);
        const oy = Math.floor(ty + dy);
        const rw = Math.max(1, Math.round(dWidth));
        const rh = Math.max(1, Math.round(dHeight));
        for (let py = 0; py < rh; py += 1) {
          const dstY = oy + py;
          if (dstY < 0 || dstY >= h) continue;
          const srcY = Math.max(0, Math.min(sh - 1, Math.floor(sy + (py / rh) * sHeight)));
          for (let px = 0; px < rw; px += 1) {
            const dstX = ox + px;
            if (dstX < 0 || dstX >= w) continue;
            const srcX = Math.max(0, Math.min(sw - 1, Math.floor(sx + (px / rw) * sWidth)));
            const sOff = (srcY * sw + srcX) * 4;
            const sa = sBuf[sOff + 3];
            if (sa === 0) continue;
            const dOff = (dstY * w + dstX) * 4;
            if (this.globalCompositeOperation === 'destination-out') {
              const effA = (sa / 255) * this.globalAlpha;
              buf[dOff + 3] = Math.round(buf[dOff + 3] * (1 - effA));
            } else if (this.globalCompositeOperation === 'source-atop') {
              if (buf[dOff + 3] > 0) {
                buf[dOff] = sBuf[sOff];
                buf[dOff + 1] = sBuf[sOff + 1];
                buf[dOff + 2] = sBuf[sOff + 2];
              }
            } else {
              buf[dOff] = sBuf[sOff];
              buf[dOff + 1] = sBuf[sOff + 1];
              buf[dOff + 2] = sBuf[sOff + 2];
              buf[dOff + 3] = Math.min(255, Math.round(sa * this.globalAlpha));
            }
          }
        }
      },
      createImageData(iw: number, ih: number) {
        return new FakeImageData(iw, ih);
      },
      getImageData(x: number, y: number, rw: number, rh: number) {
        const out = new FakeImageData(rw, rh);
        for (let py = 0; py < rh; py += 1) {
          const sy = Math.floor(y) + py;
          if (sy < 0 || sy >= h) continue;
          for (let px = 0; px < rw; px += 1) {
            const sx = Math.floor(x) + px;
            if (sx < 0 || sx >= w) continue;
            const sOff = (sy * w + sx) * 4;
            const dOff = (py * rw + px) * 4;
            out.data[dOff] = buf[sOff];
            out.data[dOff + 1] = buf[sOff + 1];
            out.data[dOff + 2] = buf[sOff + 2];
            out.data[dOff + 3] = buf[sOff + 3];
          }
        }
        return out;
      },
      putImageData(img: FakeImageData, dx: number, dy: number) {
        for (let py = 0; py < img.height; py += 1) {
          const dstY = Math.floor(dy) + py;
          if (dstY < 0 || dstY >= h) continue;
          for (let px = 0; px < img.width; px += 1) {
            const dstX = Math.floor(dx) + px;
            if (dstX < 0 || dstX >= w) continue;
            const sOff = (py * img.width + px) * 4;
            const dOff = (dstY * w + dstX) * 4;
            buf[dOff] = img.data[sOff];
            buf[dOff + 1] = img.data[sOff + 1];
            buf[dOff + 2] = img.data[sOff + 2];
            buf[dOff + 3] = img.data[sOff + 3];
          }
        }
      },
    };

    const canvas: any = {
      get width() {
        return w;
      },
      set width(val: number) {
        resize(val, h);
      },
      get height() {
        return h;
      },
      set height(val: number) {
        resize(w, val);
      },
      getContext: () => ctx,
      toDataURL: () => 'data:image/png;base64,',
      _getBuf: () => buf,
    };
    ctx.canvas = canvas;
    return canvas;
  };

  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: () => makeCanvas() } as unknown as Document,
  });

  return () => {
    if (originalDoc) Object.defineProperty(globalThis, 'document', originalDoc);
    else Reflect.deleteProperty(globalThis, 'document');
    if (originalImageData) Object.defineProperty(globalThis, 'ImageData', originalImageData);
    else Reflect.deleteProperty(globalThis, 'ImageData');
  };
}

function makePreset(overrides: Partial<StudioBrushPreset> = {}): StudioBrushPreset {
  return {
    id: 1,
    slug: 'GPen',
    nameEn: 'G-Pen',
    nameVi: 'Bút G-Pen',
    group: 'Ink',
    execution: 'Dry',
    size: 14,
    minSize: 1,
    maxSize: 200,
    spacing: 0.12,
    opacity: 1,
    strength: 1,
    hardness: 0.96,
    aspect: 1,
    angleRad: 0,
    stabilization: 0.12,
    tipSlugs: [],
    grain: { paperId: null, textureSlug: null, scale: 1, depth: 0, invert: false },
    wetMix: { pull: 0, paintLoad: 0, dilution: 0, depletion: 0 },
    rendering: { wetEdge: 0, burntEdge: 0, edgeWidth: 0 },
    shape: { count: 1, sizeJitter: 0, rotationJitter: 0, followDirection: 0, followTilt: 0, flipX: 0, flipY: 0 },
    path: { jitterAlong: 0, jitterAcross: 0 },
    colorDynamics: { hueJitter: 0, satJitter: 0, lightJitter: 0, secondaryJitter: 0 },
    taper: { mode: 'Off', startLength: 0, endLength: 0, minSize: 0.2 },
    mappings: [],
    ...overrides,
  } as StudioBrushPreset;
}

function makeOverrides(overrides: Partial<BrushOverrideSettings> = {}): BrushOverrideSettings {
  return {
    size: 14,
    strength: 1,
    opacity: 1,
    hardness: 0.96,
    spacing: 0.15,
    paintLoad: 0,
    colorPickup: 0,
    waterLoad: 0,
    wetEdge: 0,
    grainDepth: 0,
    mixSpace: 'Paint',
    pressureEnabled: true,
    tiltCalibration: DEFAULT_TILT_CALIBRATION,
    ...overrides,
  };
}

describe('Stage 10 — Whiteboard & Pro Studio Performance Optimizations', () => {
  it('ActiveStrokePathBuilder matches buildRibbonSvgPath and buildHighlighterSvgPath exactly across growing strokes', () => {
    const pts: StrokePoint[] = [];
    const penBuilder = new ActiveStrokePathBuilder();
    const hlBuilder = new ActiveStrokePathBuilder();
    penBuilder.reset('pen', 6);
    hlBuilder.reset('highlighter', 10);

    for (let i = 0; i < 45; i += 1) {
      pts.push({
        x: 100 + i * 8 + Math.sin(i * 0.4) * 5,
        y: 200 + Math.cos(i * 0.3) * 14,
        pressure: 0.25 + ((i % 7) / 10),
        timestamp: i * 16,
      });
      assert.equal(penBuilder.update(pts), buildRibbonSvgPath(pts, 6), `Pen mismatch at len=${pts.length}`);
      assert.equal(hlBuilder.update(pts), buildHighlighterSvgPath(pts), `Highlighter mismatch at len=${pts.length}`);
    }
  });

  it('getStrokeBounds WeakMap cache returns identical bounds and invalidates when points grow or shift', () => {
    const stroke: StrokeItem = {
      id: 'str_cache_1',
      authorId: 'u1',
      authorName: 'A',
      tool: 'pen',
      color: '#111827',
      baseWidth: 4,
      opacity: 1,
      isPenInput: false,
      points: [
        { x: 10, y: 20, pressure: 0.5, timestamp: 1 },
        { x: 30, y: 50, pressure: 0.5, timestamp: 2 },
      ],
    };

    const b1 = getStrokeBounds(stroke);
    const b2 = getStrokeBounds(stroke);
    assert.strictEqual(b1, b2, 'Repeated call on unchanged stroke should hit WeakMap cache');

    stroke.points.push({ x: 120, y: 90, pressure: 0.5, timestamp: 3 });
    const b3 = getStrokeBounds(stroke);
    assert.notStrictEqual(b3, b1);
    assert.ok(b3 && b3.maxX > 120);
  });

  it('StylusPressureChannel delivers updates without redundant emissions', () => {
    const ch = createStylusPressureChannel();
    const seen: number[] = [];
    const unsub = ch.subscribe((p) => seen.push(p));
    assert.deepEqual(seen, [0]);

    ch.emit(0.5);
    ch.emit(0.501); // within 0.005 epsilon -> deduped
    ch.emit(0.8);
    ch.emit(0);
    unsub();
    ch.emit(0.9);
    assert.deepEqual(seen, [0, 0.5, 0.8, 0]);
  });

  it('needsLayerPixelReads routes normal/eraser brushes to GPU live stroke canvas and wet/smudge/liquify to direct pixel path', () => {
    const ink = makePreset({ group: 'Ink', execution: 'Dry' });
    const eraser = makePreset({ group: 'Eraser', execution: 'Erase' });
    const oil = makePreset({ group: 'Oil', execution: 'Dry' });
    const smudge = makePreset({ group: 'Smudge', execution: 'Smudge' });
    const watercolor = makePreset({ group: 'Watercolor', execution: 'Watercolor' });
    const ov = makeOverrides();

    assert.equal(needsLayerPixelReads(ink, ov), false);
    assert.equal(needsLayerPixelReads(eraser, ov), false);
    assert.equal(needsLayerPixelReads(ink, makeOverrides({ colorPickup: 0.4 })), true);
    assert.equal(needsLayerPixelReads(ink, ov, 'dodge'), true);
    assert.equal(needsLayerPixelReads(oil, ov), true);
    assert.equal(needsLayerPixelReads(smudge, ov), true);
    assert.equal(needsLayerPixelReads(watercolor, ov), true);
  });

  it('ProStudioCanvasEngine uses GPU live stroke canvas and compact dirty-rect pixel patches for Undo/Redo', () => {
    const restore = installPixelCanvasDocument();
    try {
      const engine = new ProStudioCanvasEngine(800, 600);
      const displayCanvas = document.createElement('canvas');
      const preset = makePreset();
      const ov = makeOverrides({ size: 12 });

      assert.equal(engine.getSummary().canUndo, false);

      // Start a small stroke around (200, 200) -> (240, 220)
      assert.equal(engine.beginStudioStroke(preset, ov), true);
      assert.equal(engine.getHistoryDebugStats().usingLiveGpuStrokeCanvas, true);

      engine.continueStudioStroke(
        { x: 200, y: 200, pressure: 0.8 },
        { x: 240, y: 220, pressure: 0.8 },
        '#2563EB',
        '#FFFFFF',
        { canvasPaperId: 'none', symmetry: 'none' }
      );

      // Mid-stroke compositeTo MUST already render the live stroke from activeStrokeCanvas!
      engine.compositeTo(displayCanvas);
      const liveSample = engine.sampleCompositedColor(displayCanvas, 200, 200);
      assert.equal(liveSample, '#2563EB');

      const summaryAfter = engine.endStudioStroke();
      assert.equal(summaryAfter.canUndo, true);
      assert.equal(summaryAfter.canRedo, false);

      const stats = engine.getHistoryDebugStats();
      assert.equal(stats.usingLiveGpuStrokeCanvas, false);
      assert.equal(stats.pixelPatchCount, 1);
      assert.equal(stats.snapshotCount, 0);
      // Full layer is 800*600*4 = 1,920,000 bytes; dirty-rect before+after patch MUST be < 15% of one full layer!
      const fullLayerBytes = 800 * 600 * 4;
      assert.ok(
        stats.totalPixelPatchBytes > 0 && stats.totalPixelPatchBytes < fullLayerBytes * 0.15,
        `Expected tiny dirty-rect undo bytes, got ${stats.totalPixelPatchBytes} vs full layer ${fullLayerBytes}`
      );

      // Committed pixel is visible after stroke lift
      engine.compositeTo(displayCanvas);
      assert.equal(engine.sampleCompositedColor(displayCanvas, 200, 200), '#2563EB');

      // Undo restores exact pre-stroke background white (#FFFFFF)
      const afterUndo = engine.undo();
      assert.equal(afterUndo.canUndo, false);
      assert.equal(afterUndo.canRedo, true);
      engine.compositeTo(displayCanvas);
      assert.equal(engine.sampleCompositedColor(displayCanvas, 200, 200), '#FFFFFF');

      // Redo restores exact painted pixel (#2563EB)
      const afterRedo = engine.redo();
      assert.equal(afterRedo.canUndo, true);
      assert.equal(afterRedo.canRedo, false);
      engine.compositeTo(displayCanvas);
      assert.equal(engine.sampleCompositedColor(displayCanvas, 200, 200), '#2563EB');

      // Live Eraser on GPU canvas + Undo restores erased pixels
      const eraserPreset = makePreset({ id: 99, group: 'Eraser', execution: 'Erase' });
      assert.equal(engine.beginStudioStroke(eraserPreset, makeOverrides({ size: 16 })), true);
      assert.equal(engine.getHistoryDebugStats().usingLiveGpuStrokeCanvas, true);
      engine.continueStudioStroke(
        { x: 200, y: 200, pressure: 1 },
        { x: 200, y: 200, pressure: 1 },
        '#000000',
        '#FFFFFF',
        { canvasPaperId: 'none', symmetry: 'none' }
      );
      engine.continueStudioStroke(
        { x: 200, y: 200, pressure: 1 },
        { x: 215, y: 200, pressure: 1 },
        '#000000',
        '#FFFFFF',
        { canvasPaperId: 'none', symmetry: 'none' }
      );
      engine.compositeTo(displayCanvas);
      assert.equal(engine.sampleCompositedColor(displayCanvas, 200, 200), '#FFFFFF');
      engine.endStudioStroke();

      engine.compositeTo(displayCanvas);
      assert.equal(engine.sampleCompositedColor(displayCanvas, 200, 200), '#FFFFFF');

      engine.undo();
      engine.compositeTo(displayCanvas);
      assert.equal(engine.sampleCompositedColor(displayCanvas, 200, 200), '#2563EB');

      engine.dispose();
    } finally {
      restore();
    }
  });

  it('PressureResponseCurve, computeStudioPressure, and evaluateStrokeTaper produce genuine thin-thick-thin tapering for both pen and mouse', async () => {
    const {
      PressureResponseCurve,
      computeStudioPressure,
      evaluateStrokeTaper,
    } = await import('../src/studio/pressureDynamics.ts');

    const curve = new PressureResponseCurve();
    // Balanced default curve must NOT saturate at 25% pressure!
    const pLight = curve.map(0.2);
    const pMed = curve.map(0.5);
    const pHeavy = curve.map(0.9);
    assert.ok(pLight < 0.32, `Light pressure should stay thin, got ${pLight}`);
    assert.ok(pMed > pLight + 0.2 && pMed < 0.65, `Medium pressure should be balanced, got ${pMed}`);
    assert.ok(pHeavy > pMed + 0.25, `Heavy pressure should swell thick, got ${pHeavy}`);

    // Real stylus lifting to 0 pressure must taper down cleanly (NOT jump to 0.5!)
    const afterLift = computeStudioPressure(0, 'pen', 200, 0.8, curve, {
      pressureEnabled: true,
      simulateMousePressure: true,
      pressureSmoothing: 0.25,
    });
    assert.ok(afterLift < 0.25, `Pen lift should rapidly drop pressure below 0.25, got ${afterLift}`);

    // Mouse speed simulation: slow -> bold thick, fast flick -> sleek tapered
    const slowMouse = computeStudioPressure(0.5, 'mouse', 120, 0.5, curve, {
      pressureEnabled: true,
      simulateMousePressure: true,
      pressureSmoothing: 0,
    });
    const fastMouse = computeStudioPressure(0.5, 'mouse', 2200, 0.5, curve, {
      pressureEnabled: true,
      simulateMousePressure: true,
      pressureSmoothing: 0,
    });
    assert.ok(slowMouse > 0.85 && fastMouse < 0.55, `Expected thick slow (${slowMouse}) vs sleek fast (${fastMouse})`);

    // Symmetric start + end taper on a 20-diameter stroke
    const taper = {
      mode: 'Auto' as const,
      startWidths: 5,
      endWidths: 5,
      startShare: 0.3,
      endShare: 0.3,
      pointiness: 0.5,
    };
    const tStart = evaluateStrokeTaper(taper, 0.2, 20, false);
    const tMid = evaluateStrokeTaper(taper, 10, 20, false);
    const tEnd = evaluateStrokeTaper(taper, 19.8, 20, false);
    assert.ok(tStart < 0.25, `Start taper should be thin (${tStart})`);
    assert.equal(tMid, 1, 'Middle of stroke should be full width');
    assert.ok(tEnd < 0.25, `End taper should also narrow down to a sharp tip (${tEnd})`);
  });
});
