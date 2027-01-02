import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBoardImageMaskDataUrl, getBoardImageMaskStyle } from './imageMasks.ts';

test('image mask presets render SVG masks and expose radial and feather controls', () => {
  const maskUrl = buildBoardImageMaskDataUrl({ shape: 'heart', feather: 12, radialFade: 50 });
  assert.ok(maskUrl?.startsWith('url("data:image/svg+xml,'));
  const svg = decodeURIComponent(maskUrl!.slice('url("data:image/svg+xml,'.length, -2));
  assert.match(svg, /M50 94/);
  assert.match(svg, /feGaussianBlur/);
  assert.match(svg, /radialGradient/);
  assert.deepEqual(getBoardImageMaskStyle({ shape: 'none', feather: 0, radialFade: 0 }), {});
});
