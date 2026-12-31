import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { ProStudioCanvasEngine } from '../src/components/ProStudioCanvasEngine.ts';
import {
  clearProStudioDraft,
  getProArtworkDraftKey,
  loadProStudioDraft,
  saveProStudioDraft,
} from '../src/services/proStudioDrafts.ts';
import {
  adjustBrushSizeStep,
  adjustSizeByWheel,
  canClipLayer,
  canMergeLayerDown,
  clampProZoom,
  computeProZoomAroundCursor,
  hexToHsv,
  hexToRgba,
  hsvToHex,
  moveLayerOrder,
  PRO_BRUSH_PRESETS,
  PRO_STUDIO_MAX_SIZE,
  PRO_STUDIO_MAX_ZOOM,
  PRO_STUDIO_MIN_SIZE,
  PRO_STUDIO_MIN_ZOOM,
  ProLayerMeta,
  resolveProStudioShortcut,
  rgbaToHex,
  scanlineFloodFill,
  selectAdjacentLayerId,
  smoothStrokePoint,
} from '../src/utils/proStudioLogic.ts';

function installFakeCanvasDocument() {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const fakeDocument = {
    createElement: () => {
      const context = {
        fillStyle: '',
        globalAlpha: 1,
        globalCompositeOperation: 'source-over',
        clearRect() {},
        fillRect() {},
        drawImage() {},
        putImageData() {},
        getImageData: (_x: number, _y: number, width: number, height: number) => ({
          width,
          height,
          data: new Uint8ClampedArray(width * height * 4),
        }),
      };
      return {
        width: 0,
        height: 0,
        getContext: () => context,
        toDataURL: () => 'data:image/png;base64,',
      };
    },
  };
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: fakeDocument as unknown as Document,
  });
  return () => {
    if (original) Object.defineProperty(globalThis, 'document', original);
    else Reflect.deleteProperty(globalThis, 'document');
  };
}

describe('Stage 5 — Pro Studio Shortcuts (Web-safe artist map)', () => {
  it('resolves all single-key tool, color, size, zen, and previous-tool shortcuts', () => {
    assert.deepEqual(resolveProStudioShortcut({ key: 'b' }, false), { type: 'tool', tool: 'brush' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'p' }, false), { type: 'tool', tool: 'ink' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'e' }, false), { type: 'tool', tool: 'eraser' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'l' }, false), { type: 'tool', tool: 'lassoFill' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'f' }, false), { type: 'tool', tool: 'fill' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'i' }, false), { type: 'tool', tool: 'eyedropper' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'h' }, false), { type: 'tool', tool: 'hand' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'x' }, false), { type: 'swapColors' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'd' }, false), { type: 'resetColors' });
    assert.deepEqual(resolveProStudioShortcut({ key: '[' }, false), { type: 'sizeDecrease' });
    assert.deepEqual(resolveProStudioShortcut({ key: ']' }, false), { type: 'sizeIncrease' });
    assert.deepEqual(resolveProStudioShortcut({ key: '/' }, false), { type: 'previousTool' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'Tab' }, false), { type: 'toggleZen' });
    // Ergonomic left-hand brush size & quick zoom shortcuts (including Vietnamese IME BracketLeft/Right)
    assert.deepEqual(resolveProStudioShortcut({ key: 'q' }, false), { type: 'sizeDecrease' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'w' }, false), { type: 'sizeIncrease' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'ư', code: 'BracketLeft' }, false), { type: 'sizeDecrease' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'ơ', code: 'BracketRight' }, false), { type: 'sizeIncrease' });
    assert.deepEqual(resolveProStudioShortcut({ key: '=' }, false), { type: 'zoomIn' });
    assert.deepEqual(resolveProStudioShortcut({ key: '-' }, false), { type: 'zoomOut' });
    assert.deepEqual(resolveProStudioShortcut({ key: '0' }, false), { type: 'fitCanvas' });
    assert.deepEqual(resolveProStudioShortcut({ key: '1' }, false), { type: 'actualPixels' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'z' }, false), { type: 'tool', tool: 'zoom' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'j' }, false), { type: 'tool', tool: 'smudge' });
    assert.deepEqual(resolveProStudioShortcut({ key: 's' }, false), { type: 'tool', tool: 'smudge' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'c' }, false), { type: 'toggleTransparentColor' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'C', shiftKey: true }, false), { type: 'tool', tool: 'crop' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'd', ctrlKey: true }, false), { type: 'deselect' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'a', ctrlKey: true }, false), { type: 'selectAll' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'I', ctrlKey: true, shiftKey: true }, false), { type: 'invertSelection' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'Delete', altKey: true }, false), { type: 'fillWithFg' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'Backspace', altKey: true }, false), { type: 'fillWithFg' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'r' }, false), { type: 'resetRotation' });
    assert.deepEqual(resolveProStudioShortcut({ key: '{', shiftKey: true }, false), { type: 'rotateCCW' });
    assert.deepEqual(resolveProStudioShortcut({ key: '}', shiftKey: true }, false), { type: 'rotateCW' });

    // Cursor-anchored zoom keeps the canvas pixel under cursor stationary
    const zoomed = computeProZoomAroundCursor(1, 2, { x: 0, y: 0 }, { x: 100, y: -50 });
    assert.equal(zoomed.zoom, 2);
    assert.deepEqual(zoomed.pan, { x: -100, y: 50 });
  });

  it('resolves modifier chords for history, layer navigation, merge, flip, add layer, zoom, export, and help', () => {
    assert.deepEqual(resolveProStudioShortcut({ key: 'z', ctrlKey: true }, false), { type: 'undo' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'z', ctrlKey: true, shiftKey: true }, false), { type: 'redo' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'y', ctrlKey: true }, false), { type: 'redo' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'z', metaKey: true }, false), { type: 'undo' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'e', ctrlKey: true }, false), { type: 'mergeDown' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'e', ctrlKey: true, shiftKey: true }, false), { type: 'exportPng' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'H', shiftKey: true }, false), { type: 'flipHorizontal' });
    assert.deepEqual(resolveProStudioShortcut({ key: 'N', shiftKey: true }, false), { type: 'addLayer' });
    assert.deepEqual(resolveProStudioShortcut({ key: '?', shiftKey: true }, false), { type: 'toggleHelp' });
    assert.deepEqual(resolveProStudioShortcut({ key: ']', altKey: true }, false), { type: 'selectLayerAbove' });
    assert.deepEqual(resolveProStudioShortcut({ key: '[', altKey: true }, false), { type: 'selectLayerBelow' });
    assert.deepEqual(resolveProStudioShortcut({ key: '=', ctrlKey: true }, false), { type: 'zoomIn' });
    assert.deepEqual(resolveProStudioShortcut({ key: '-', ctrlKey: true }, false), { type: 'zoomOut' });
    assert.deepEqual(resolveProStudioShortcut({ key: '0', ctrlKey: true }, false), { type: 'fitCanvas' });
    assert.deepEqual(resolveProStudioShortcut({ key: '1', ctrlKey: true }, false), { type: 'actualPixels' });
  });

  it('never intercepts browser-reserved keys or editable inputs', () => {
    assert.equal(resolveProStudioShortcut({ key: 'F5' }, false), null);
    assert.equal(resolveProStudioShortcut({ key: 'F11' }, false), null);
    assert.equal(resolveProStudioShortcut({ key: 'F12' }, false), null);
    assert.equal(resolveProStudioShortcut({ key: 'n', ctrlKey: true }, false), null);
    assert.equal(resolveProStudioShortcut({ key: 'n', metaKey: true }, false), null);
    assert.equal(resolveProStudioShortcut({ key: 'b' }, true), null);
    assert.equal(resolveProStudioShortcut({ key: 'z', ctrlKey: true }, true), null);
  });
});

describe('Stage 5 — Brush Presets, Size Stepping, Wheel 1px Resizing, Zoom & Color Math', () => {
  it('defines 14 distinct pro brush presets (including gouache, glaze, paletteKnife, pastel, chalk, spray, eraser)', () => {
    const keys = Object.keys(PRO_BRUSH_PRESETS).sort();
    assert.deepEqual(keys, [
      'brush',
      'chalk',
      'charcoal',
      'eraser',
      'glaze',
      'gouache',
      'ink',
      'marker',
      'oil',
      'paletteKnife',
      'pastel',
      'pencil',
      'spray',
      'watercolor',
    ]);
    assert.ok(PRO_BRUSH_PRESETS.pencil.scatter > 0);
    assert.ok(PRO_BRUSH_PRESETS.charcoal.scatter > PRO_BRUSH_PRESETS.pencil.scatter);
    assert.ok(PRO_BRUSH_PRESETS.ink.hardness > PRO_BRUSH_PRESETS.brush.hardness);
    assert.equal(PRO_BRUSH_PRESETS.eraser.category, 'eraser');
  });

  it('steps and clamps brush size, supports exact 1px wheel resizing, and smooths strokes', () => {
    assert.equal(adjustBrushSizeStep(PRO_STUDIO_MIN_SIZE, 'decrease'), PRO_STUDIO_MIN_SIZE);
    assert.equal(adjustBrushSizeStep(PRO_STUDIO_MAX_SIZE, 'increase'), PRO_STUDIO_MAX_SIZE);
    assert.ok(adjustBrushSizeStep(10, 'increase') > 10);
    assert.ok(adjustBrushSizeStep(50, 'decrease') < 50);

    // Wheel down steps 1px cleanly when <= 10 down to exact 1px minimum
    assert.equal(adjustSizeByWheel(11, 100), 10);
    assert.equal(adjustSizeByWheel(10, 100), 9);
    assert.equal(adjustSizeByWheel(2, 100), 1);
    assert.equal(adjustSizeByWheel(1, 100), 1);
    // Wheel up steps cleanly up from 1px and clamps at 200px
    assert.equal(adjustSizeByWheel(1, -100), 2);
    assert.equal(adjustSizeByWheel(PRO_STUDIO_MAX_SIZE, -100), PRO_STUDIO_MAX_SIZE);

    // Stroke stabilizer smoothing
    assert.deepEqual(smoothStrokePoint({ x: 0, y: 0 }, { x: 100, y: 50 }, 0), { x: 100, y: 50 });
    const smoothed = smoothStrokePoint({ x: 0, y: 0 }, { x: 100, y: 50 }, 0.5);
    assert.equal(smoothed.x, 50);
    assert.equal(smoothed.y, 25);

    assert.equal(clampProZoom(0.01), PRO_STUDIO_MIN_ZOOM);
    assert.equal(clampProZoom(99), PRO_STUDIO_MAX_ZOOM);
    assert.equal(clampProZoom(Number.NaN), 1);
  });

  it('round-trips Hex, RGBA, and HSV accurately', () => {
    assert.deepEqual(hexToRgba('#2563EB', 200), [37, 99, 235, 200]);
    assert.equal(rgbaToHex(37, 99, 235), '#2563EB');

    const hsv = hexToHsv('#2563EB');
    const back = hsvToHex(hsv.h, hsv.s, hsv.v);
    const [r1, g1, b1] = hexToRgba('#2563EB');
    const [r2, g2, b2] = hexToRgba(back);
    assert.ok(Math.abs(r1 - r2) <= 2 && Math.abs(g1 - g2) <= 2 && Math.abs(b1 - b2) <= 2);
  });
});

describe('Stage 5 — Iterative Scanline Flood Fill', () => {
  function createSolidGrid(w: number, h: number, rgba: [number, number, number, number]) {
    const buf = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i += 1) {
      buf[i * 4] = rgba[0];
      buf[i * 4 + 1] = rgba[1];
      buf[i * 4 + 2] = rgba[2];
      buf[i * 4 + 3] = rgba[3];
    }
    return buf;
  }

  function setPixel(buf: Uint8ClampedArray, w: number, x: number, y: number, rgba: [number, number, number, number]) {
    const off = (y * w + x) * 4;
    buf[off] = rgba[0];
    buf[off + 1] = rgba[1];
    buf[off + 2] = rgba[2];
    buf[off + 3] = rgba[3];
  }

  function getPixel(buf: Uint8ClampedArray, w: number, x: number, y: number): [number, number, number, number] {
    const off = (y * w + x) * 4;
    return [buf[off], buf[off + 1], buf[off + 2], buf[off + 3]];
  }

  it('fills enclosed region without leaking past dark wall boundary', () => {
    const w = 10;
    const h = 10;
    const buf = createSolidGrid(w, h, [255, 255, 255, 255]);
    // Draw a vertical wall at x = 5 from y = 0..9
    for (let y = 0; y < h; y += 1) {
      setPixel(buf, w, 5, y, [0, 0, 0, 255]);
    }
    const changed = scanlineFloodFill(buf, w, h, 2, 2, [37, 99, 235, 255], 16);
    assert.equal(changed, true);
    assert.deepEqual(getPixel(buf, w, 0, 0), [37, 99, 235, 255]);
    assert.deepEqual(getPixel(buf, w, 4, 9), [37, 99, 235, 255]);
    // Wall & right side remain untouched
    assert.deepEqual(getPixel(buf, w, 5, 5), [0, 0, 0, 255]);
    assert.deepEqual(getPixel(buf, w, 7, 5), [255, 255, 255, 255]);
  });

  it('returns false for out-of-bounds or identical target color', () => {
    const buf = createSolidGrid(4, 4, [10, 20, 30, 255]);
    assert.equal(scanlineFloodFill(buf, 4, 4, -1, 0, [255, 0, 0, 255], 10), false);
    assert.equal(scanlineFloodFill(buf, 4, 4, 1, 1, [10, 20, 30, 255], 10), false);
  });
});

describe('Stage 5 — Layer Ordering, Clipping Masks, Merge Guards & Local Draft Storage', () => {
  const sampleLayers: ProLayerMeta[] = [
    { id: 'bg', name: 'Paper', visible: true, locked: false, alphaLock: false, clipped: false, opacity: 1, blendMode: 'source-over' },
    { id: 'l1', name: 'Sketch', visible: true, locked: false, alphaLock: false, clipped: true, opacity: 0.8, blendMode: 'multiply' },
    { id: 'l2', name: 'Lineart', visible: true, locked: true, alphaLock: false, clipped: false, opacity: 1, blendMode: 'source-over' },
  ];

  it('navigates above/below layers, moves order safely, and clears clipping if moved to bottom', () => {
    assert.equal(selectAdjacentLayerId(sampleLayers, 'l1', 'above'), 'l2');
    assert.equal(selectAdjacentLayerId(sampleLayers, 'l1', 'below'), 'bg');
    assert.equal(selectAdjacentLayerId(sampleLayers, 'bg', 'below'), 'bg');

    assert.equal(canClipLayer(sampleLayers, 'bg'), false);
    assert.equal(canClipLayer(sampleLayers, 'l1'), true);

    const movedUp = moveLayerOrder(sampleLayers, 'bg', 'up');
    assert.deepEqual(movedUp.map((l) => l.id), ['l1', 'bg', 'l2']);
    // l1 is now bottom-most layer, so clipped MUST be cleared automatically
    assert.equal(movedUp[0].clipped, false);

    const movedDown = moveLayerOrder(sampleLayers, 'l2', 'down');
    assert.deepEqual(movedDown.map((l) => l.id), ['bg', 'l2', 'l1']);
  });

  it('enforces merge-down safety on bottom and locked layers', () => {
    assert.equal(canMergeLayerDown(sampleLayers, 'bg'), false);
    assert.equal(canMergeLayerDown(sampleLayers, 'l1'), true);
    assert.equal(canMergeLayerDown(sampleLayers, 'l2'), false);
  });

  it('keeps a live layer opacity through paint undo and redo', () => {
    const restoreDocument = installFakeCanvasDocument();
    try {
      const engine = new ProStudioCanvasEngine(16, 16);
      const layerId = engine.getActiveLayer()!.id;
      engine.commitActiveLayerMutation();
      engine.updateLayerMeta(layerId, { opacity: 0.38 });
      engine.commitActiveLayerMutation();

      assert.equal(engine.undo().layers.find((layer) => layer.id === layerId)?.opacity, 0.38);
      assert.equal(engine.redo().layers.find((layer) => layer.id === layerId)?.opacity, 0.38);
    } finally {
      restoreDocument();
    }
  });

  it('persists, reloads, and clears Pro Studio local drafts cleanly', async () => {
    await clearProStudioDraft();
    assert.equal(await loadProStudioDraft(), null);

    const saved = await saveProStudioDraft({
      width: 1280,
      height: 800,
      activeLayerId: 'l1',
      fgColor: '#2563EB',
      bgColor: '#FFFFFF',
      layers: [
        { meta: sampleLayers[0], dataUrl: 'data:image/png;base64,AAAA' },
        { meta: sampleLayers[1], dataUrl: 'data:image/png;base64,BBBB' },
      ],
    });
    assert.equal(saved.ok, true);

    const loaded = await loadProStudioDraft();
    assert.ok(loaded);
    assert.equal(loaded.activeLayerId, 'l1');
    assert.equal(loaded.layers.length, 2);
    assert.equal(loaded.fgColor, '#2563EB');

    await clearProStudioDraft();
    assert.equal(await loadProStudioDraft(), null);
  });

  it('stores per-artwork Pro Studio drafts independently so exported artworks can be reopened with all layers intact', async () => {
    const keyA = getProArtworkDraftKey('img_pro_A');
    const keyB = getProArtworkDraftKey('img_pro_B');
    assert.notEqual(keyA, keyB);
    assert.notEqual(keyA, 'default');

    await saveProStudioDraft(
      {
        width: 1024,
        height: 768,
        activeLayerId: 'l1',
        fgColor: '#EF4444',
        bgColor: '#FFFFFF',
        layers: [
          { meta: sampleLayers[0], dataUrl: 'data:image/png;base64,AAA1' },
          { meta: sampleLayers[1], dataUrl: 'data:image/png;base64,BBB1' },
        ],
      },
      keyA
    );
    await saveProStudioDraft(
      {
        width: 1920,
        height: 1080,
        activeLayerId: 'bg',
        fgColor: '#2563EB',
        bgColor: '#FFFFFF',
        layers: [{ meta: sampleLayers[0], dataUrl: 'data:image/png;base64,CCC2' }],
      },
      keyB
    );

    const loadedA = await loadProStudioDraft(keyA);
    const loadedB = await loadProStudioDraft(keyB);
    assert.ok(loadedA && loadedB);
    assert.equal(loadedA.width, 1024);
    assert.equal(loadedA.layers.length, 2);
    assert.equal(loadedB.width, 1920);
    assert.equal(loadedB.layers.length, 1);

    await clearProStudioDraft(keyA);
    assert.equal(await loadProStudioDraft(keyA), null);
    assert.ok(await loadProStudioDraft(keyB));
    await clearProStudioDraft(keyB);
  });

  it('keeps Anva Pro Studio branding clean without external Capy branding strings in UI components', () => {
    const files = [
      path.resolve('src/components/ProStudioWorkspace.tsx'),
      path.resolve('src/components/ToolRail.tsx'),
      path.resolve('src/components/studio/StudioColorPanel.tsx'),
      path.resolve('src/components/studio/BrushStudioPanel.tsx'),
      path.resolve('src/components/studio/StudioLayersPanel.tsx'),
      path.resolve('src/components/studio/NavigatorAndHistogramPanel.tsx'),
    ];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      assert.equal(/capy\s*canvas|capy\s*atelier/i.test(content), false, `Forbidden branding found in ${file}`);
    }
  });
});

describe('Stage 8 — Pro Studio Spectral Mixing, Pressure/Tilt Curves, Papers, Filters & Bundled Assets', () => {
  it('mixes pigments accurately via 5-band Kubelka-Munk spectral model (Blue + Yellow -> Green) and OKLCH round-trip', async () => {
    const { mixRgb255, hexToOklch, oklchToHex, getOklchHarmonies } = await import(
      '../src/studio/colorMath.ts'
    );
    // Ultramarine Blue (#002185) + Cadmium Yellow (#FCD200) -> Natural Green (~#3D933E)
    const green = mixRgb255([0x00, 0x21, 0x85], [0xfc, 0xd2, 0x00], 0.5, 'Paint');
    assert.ok(green[1] > green[0] && green[1] > green[2], `Expected green mix, got ${green.join(',')}`);
    assert.ok(Math.abs(green[0] - 0x3d) <= 10 && Math.abs(green[1] - 0x93) <= 10 && Math.abs(green[2] - 0x3e) <= 10);

    const oklch = hexToOklch('#2563EB');
    const back = oklchToHex(oklch.l, oklch.c, oklch.h);
    const [r1, g1, b1] = hexToRgba('#2563EB');
    const [r2, g2, b2] = hexToRgba(back);
    assert.ok(Math.abs(r1 - r2) <= 3 && Math.abs(g1 - g2) <= 3 && Math.abs(b1 - b2) <= 3);

    const triad = getOklchHarmonies('#2563EB', 'triadic');
    assert.equal(triad.length, 3);
  });

  it('evaluates midpoint quadratic B-spline pressure curve, tilt shading, and sensor mappings accurately', async () => {
    const {
      PressureResponseCurve,
      evaluateStylusTilt,
      evaluateBrushMappings,
      evaluateStartTaper,
      computeStudioPressure,
    } = await import('../src/studio/pressureDynamics.ts');

    const curve = new PressureResponseCurve();
    assert.equal(curve.map(0), 0.04);
    assert.ok(curve.map(0.25) > 0.22 && curve.map(0.25) < 0.35);
    assert.ok(curve.map(0.5) > 0.48 && curve.map(0.5) < 0.6);
    assert.equal(curve.map(1), 1);

    let prev = 0;
    for (let i = 0; i <= 50; i += 1) {
      const y = curve.map(i / 50);
      assert.ok(y >= prev - 1e-6 && y <= 1.00001);
      prev = y;
    }

    const tilt = evaluateStylusTilt(45, 0);
    assert.ok(tilt.magnitude > 0.5 && tilt.magnitude <= 1);
    assert.ok(Math.abs(tilt.azimuthRad) < 0.01);

    const dyn = evaluateBrushMappings(
      [
        {
          sensor: 'Pressure',
          target: 'Diameter',
          combine: 'Multiply',
          inputMin: 0,
          inputMax: 1,
          outputScale: 0.8,
          outputBias: 0.2,
        },
      ],
      {
        pressure: 0.5,
        speedPxPerSec: 120,
        tiltMagnitude: 0,
        twistRad: 0,
        strokeDistancePx: 20,
        strokeDiameters: 2,
        strokeRandom: 0.5,
        dabRandom: 0.5,
        fadeStepProgress: 0.1,
      },
      true
    );
    assert.ok(Math.abs(dyn.diameterMult - 0.6) < 0.001);

    // Taper narrows mouse stroke start, skips real pen in Auto mode
    const mouseTaper = evaluateStartTaper(
      { mode: 'Auto', startWidths: 5, endWidths: 5, startShare: 0.3, endShare: 0.3, pointiness: 0.5 },
      0.5,
      false
    );
    const penTaper = evaluateStartTaper(
      { mode: 'Auto', startWidths: 5, endWidths: 5, startShare: 0.3, endShare: 0.3, pointiness: 0.5 },
      0.5,
      true
    );
    assert.ok(mouseTaper < 0.5);
    assert.equal(penTaper, 1);

    const p = computeStudioPressure(0.4, 'pen', 100, 0.4, curve, {
      pressureEnabled: true,
      simulateMousePressure: true,
      pressureSmoothing: 0,
    });
    assert.ok(p > 0.35 && p < 0.55);
  });

  it('generates deterministic tileable paper heightfields and applies live filters & curve LUTs', async () => {
    const { getPaperHeightfield, samplePaperHeight } = await import('../src/studio/paperTextures.ts');
    const { buildCurveLut, applyStudioFilterToImageData } = await import('../src/studio/filterEngine.ts');

    const coldPress = getPaperHeightfield('cold_press');
    assert.equal(coldPress.size, 128);
    assert.equal(samplePaperHeight(coldPress, 10, 20), samplePaperHeight(coldPress, 10 + 128, 20 + 128));

    const lut = buildCurveLut([
      { x: 0, y: 0 },
      { x: 0.5, y: 0.75 },
      { x: 1, y: 1 },
    ]);
    assert.equal(lut[0], 0);
    assert.equal(lut[255], 255);
    assert.ok(lut[128] > 175 && lut[128] < 205);

    const fakeImg = {
      width: 2,
      height: 2,
      data: new Uint8ClampedArray([
        10, 20, 30, 255, 200, 100, 50, 255,
        0, 0, 0, 255, 255, 255, 255, 255,
      ]),
    } as unknown as ImageData;
    applyStudioFilterToImageData(fakeImg, {
      uid: 'f1',
      filterId: 'invert',
      nameVi: 'Đảo màu',
      enabled: true,
      opacity: 1,
      params: {},
    });
    assert.equal(fakeImg.data[0], 245);
    assert.equal(fakeImg.data[1], 235);
    assert.equal(fakeImg.data[2], 225);
  });

  it('ships complete bundled Pro Studio assets in public/pro-studio-assets ready for GitHub', () => {
    const base = path.resolve('public/pro-studio-assets');
    const manifest = JSON.parse(fs.readFileSync(path.join(base, 'manifest.json'), 'utf8'));
    const brushes = JSON.parse(fs.readFileSync(path.join(base, 'brushes/catalog.json'), 'utf8'));
    const papers = JSON.parse(fs.readFileSync(path.join(base, 'papers/catalog.json'), 'utf8'));
    const filters = JSON.parse(fs.readFileSync(path.join(base, 'filters/catalog.json'), 'utf8'));

    assert.ok(manifest.brushCount >= 160);
    assert.equal(brushes.brushes.length, manifest.brushCount);
    assert.equal(brushes.groups.length, 17);
    assert.ok(papers.papers.length >= 38);
    assert.ok(filters.filters.length >= 58);

    // Confirm real WebP previews & tips exist on disk and tips are true 4-channel RGBA transparent masks
    const firstWithTip = brushes.brushes.find((b: any) => b.tipSlugs?.length > 0);
    assert.ok(firstWithTip);
    const tipFile = path.join(base, 'brushes/tips', `${firstWithTip.tipSlugs[0]}.webp`);
    assert.ok(fs.existsSync(tipFile));
    assert.ok(fs.existsSync(path.join(base, firstWithTip.previewLight)));
  });

  it('encodes bundled brush tips as true transparent RGBA alpha masks (never solid opaque squares)', async () => {
    const sharp = (await import('sharp')).default;
    const tipsDir = path.resolve('public/pro-studio-assets/brushes/tips');
    const files = fs.readdirSync(tipsDir).filter((f) => f.endsWith('.webp'));
    assert.ok(files.length >= 200);
    // Spot-check 20 tips across alphabet to guarantee transparent corner alpha === 0 & 4 channels
    const step = Math.max(1, Math.floor(files.length / 20));
    for (let i = 0; i < files.length; i += step) {
      const { data, info } = await sharp(path.join(tipsDir, files[i]))
        .raw()
        .toBuffer({ resolveWithObject: true });
      assert.equal(info.channels, 4, `${files[i]} must be 4-channel RGBA`);
      assert.ok(data[3] <= 5, `${files[i]} corner alpha must be transparent, got ${data[3]}`);
    }
  });
});
