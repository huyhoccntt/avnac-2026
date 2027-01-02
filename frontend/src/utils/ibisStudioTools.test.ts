import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyPullStringStabilizer,
  computeReferenceFloodFillMask,
  computeTwoFingerTransform,
  createDefaultRuler,
  detectRecommendedStudioUiMode,
  dilateBinaryMask,
  snapPointToRuler,
} from './ibisStudioTools';

describe('ibisStudioTools', () => {
  it('detectRecommendedStudioUiMode picks mobile for narrow or coarse-pointer devices', () => {
    assert.equal(detectRecommendedStudioUiMode(390, true), 'mobile');
    assert.equal(detectRecommendedStudioUiMode(1024, false), 'mobile');
    assert.equal(detectRecommendedStudioUiMode(1440, true), 'mobile');
    assert.equal(detectRecommendedStudioUiMode(1440, false), 'pc');
  });

  it('applyPullStringStabilizer holds within radius and advances cleanly past radius', () => {
    const still = applyPullStringStabilizer({ x: 100, y: 100 }, { x: 112, y: 105 }, 20);
    assert.equal(still.moved, false);
    assert.equal(still.x, 100);
    assert.equal(still.y, 100);

    const moved = applyPullStringStabilizer({ x: 100, y: 100 }, { x: 150, y: 100 }, 20);
    assert.equal(moved.moved, true);
    assert.ok(Math.abs(moved.x - 130) < 1e-6);
    assert.ok(Math.abs(moved.y - 100) < 1e-6);
  });

  it('snapPointToRuler projects onto straight, circle/ellipse, and radial rulers', () => {
    const straight = { ...createDefaultRuler('straight', 1000, 800), cx: 0, cy: 0, angleDeg: 0 };
    const pStraight = snapPointToRuler({ x: 120, y: 45 }, straight);
    assert.ok(Math.abs(pStraight.x - 120) < 1e-6);
    assert.ok(Math.abs(pStraight.y) < 1e-6);

    const diag = { ...straight, angleDeg: 45 };
    const pDiag = snapPointToRuler({ x: 100, y: 0 }, diag);
    assert.ok(Math.abs(pDiag.x - 50) < 1e-5);
    assert.ok(Math.abs(pDiag.y - 50) < 1e-5);

    const circle = {
      ...createDefaultRuler('circle', 1000, 800),
      cx: 100,
      cy: 100,
      radiusX: 50,
      radiusY: 30,
    };
    const pCircle = snapPointToRuler({ x: 200, y: 100 }, circle);
    assert.ok(Math.abs(pCircle.x - 150) < 1e-5);
    assert.ok(Math.abs(pCircle.y - 100) < 1e-5);

    const radial = { ...createDefaultRuler('radial', 1000, 800), cx: 0, cy: 0 };
    const pRadial = snapPointToRuler({ x: 10, y: 40 }, radial, { x: 0, y: 100 });
    assert.ok(Math.abs(pRadial.x) < 1e-5);
    assert.ok(Math.abs(pRadial.y - 40) < 1e-5);
  });

  it('computeTwoFingerTransform handles pinch zoom, rotation, and pan simultaneously', () => {
    const center = { x: 500, y: 400 };
    // Pure 2x pinch centered at viewport center
    const zoomed = computeTwoFingerTransform(
      { x: 450, y: 400 },
      { x: 550, y: 400 },
      { x: 400, y: 400 },
      { x: 600, y: 400 },
      1,
      { x: 0, y: 0 },
      0,
      center
    );
    assert.ok(Math.abs(zoomed.zoom - 2) < 1e-6);
    assert.ok(Math.abs(zoomed.rotationDeg) < 1e-6);
    assert.ok(Math.abs(zoomed.pan.x) < 1e-6);
    assert.ok(Math.abs(zoomed.pan.y) < 1e-6);

    // Pure 90deg clockwise rotation around viewport center
    const rotated = computeTwoFingerTransform(
      { x: 450, y: 400 },
      { x: 550, y: 400 },
      { x: 500, y: 350 },
      { x: 500, y: 450 },
      1,
      { x: 0, y: 0 },
      0,
      center
    );
    assert.ok(Math.abs(rotated.zoom - 1) < 1e-6);
    assert.ok(Math.abs(rotated.rotationDeg - 90) < 1e-5);

    // Pure pan (+30, -20)
    const panned = computeTwoFingerTransform(
      { x: 450, y: 400 },
      { x: 550, y: 400 },
      { x: 480, y: 380 },
      { x: 580, y: 380 },
      1,
      { x: 0, y: 0 },
      0,
      center
    );
    assert.ok(Math.abs(panned.pan.x - 30) < 1e-5);
    assert.ok(Math.abs(panned.pan.y + 20) < 1e-5);
  });

  it('dilateBinaryMask expands a single pixel by radiusPx', () => {
    const mask = new Uint8Array(5 * 5);
    mask[2 * 5 + 2] = 1;
    const dilated = dilateBinaryMask(mask, 5, 5, 1);
    assert.equal(dilated[1 * 5 + 1], 1);
    assert.equal(dilated[3 * 5 + 3], 1);
    assert.equal(dilated[0], 0);
  });

  it('computeReferenceFloodFillMask closes small lineart gaps and expands fill edges', () => {
    const w = 16;
    const h = 16;
    // White background
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i += 1) {
      data[i * 4] = 255;
      data[i * 4 + 1] = 255;
      data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }

    const setBlack = (x: number, y: number) => {
      const o = (y * w + x) * 4;
      data[o] = 0;
      data[o + 1] = 0;
      data[o + 2] = 0;
      data[o + 3] = 255;
    };

    // Draw box from (3,3) to (12,12) with a 2px gap at top border (x=7,8, y=3)
    for (let x = 3; x <= 12; x += 1) {
      if (x !== 7 && x !== 8) setBlack(x, 3);
      setBlack(x, 12);
    }
    for (let y = 3; y <= 12; y += 1) {
      setBlack(3, y);
      setBlack(12, y);
    }

    // Without gap closing, fill leaks outside to (0,0)
    const leaked = computeReferenceFloodFillMask(data, w, h, 8, 8, 24, 0, 0);
    assert.ok(leaked);
    assert.equal(leaked[0], 1);

    // With gapClosePx=2, the 2px gap is bridged so exterior (0,0) stays unfilled!
    const closed = computeReferenceFloodFillMask(data, w, h, 8, 8, 24, 2, 0);
    assert.ok(closed);
    assert.equal(closed[8 * w + 8], 1);
    assert.equal(closed[0], 0);
    // Border pixel itself (3,8) is not filled when expandPx=0
    assert.equal(closed[8 * w + 3], 0);

    // With expandPx=1, fill expands 1px under the lineart border (3,8)
    const expanded = computeReferenceFloodFillMask(data, w, h, 8, 8, 24, 2, 1);
    assert.ok(expanded);
    assert.equal(expanded[8 * w + 3], 1);
    assert.equal(expanded[0], 0);
  });
});
