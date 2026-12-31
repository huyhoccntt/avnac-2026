import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { measure } from '../../2d-walk-engine/measure';

test('Usagi Lady walk WebP has eight transparent, grounded frames for local review', async () => {
  const bytes = await sharp('public/sprites/usagi_lady_walk.webp').toBuffer();
  const metadata = await sharp(bytes).metadata();
  assert.equal(metadata.width, 2048);
  assert.equal(metadata.height, 256);
  assert.equal(metadata.hasAlpha, true);
  assert.ok(bytes.length < 150_000);

  const { data } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const frames = measure(data);
  assert.equal(frames.length, 8);
  assert.ok(frames.every((frame) => !frame.warning));
  assert.ok(frames.every((frame) => frame.height === frames[0].height));
  assert.ok(frames.every((frame) => frame.bottom === frames[0].bottom));
});
