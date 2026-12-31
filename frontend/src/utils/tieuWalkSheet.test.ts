import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import sharp from 'sharp';
import { WalkSprite } from '../components/WalkSprite';
import { removeSolidBackgroundFromImageData } from './spriteCutout';

function legOverlap(first: Buffer, second: Buffer) {
  let intersection = 0, union = 0;
  for (let y = 150; y < 240; y++) for (let x = 0; x < 256; x++) {
    const alpha = (y * 256 + x) * 4 + 3;
    const a = first[alpha] > 32, b = second[alpha] > 32;
    if (a && b) intersection++;
    if (a || b) union++;
  }
  return union ? intersection / union : 1;
}

test('Tiêu Dật walk sheet matches idle size and keeps eight transparent, grounded cells', async () => {
  const bytes = await readFile('public/sprites/tieu_dat_walk.webp');
  const metadata = await sharp(bytes).metadata();
  assert.equal(metadata.width, 2048);
  assert.equal(metadata.height, 256);
  assert.equal(metadata.hasAlpha, true);
  assert.ok(bytes.length < 150_000);

  const idle = await sharp('src/assets/images/tieu_dat_iris_chibi_1798401403885.jpg')
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const idlePixels = new Uint8ClampedArray(idle.data);
  assert.equal(removeSolidBackgroundFromImageData(idlePixels, idle.info.width, idle.info.height), true);
  let idleTop = idle.info.height, idleBottom = -1;
  for (let y = 0; y < idle.info.height; y++) for (let x = 0; x < idle.info.width; x++) {
    if (idlePixels[(y * idle.info.width + x) * 4 + 3] <= 32) continue;
    idleTop = Math.min(idleTop, y);
    idleBottom = Math.max(idleBottom, y);
  }
  const idleHeight = (idleBottom - idleTop + 1) / idle.info.height;
  const idleBaseline = (idleBottom + 1) / idle.info.height;

  const hashes = new Set<string>();
  for (let i = 0; i < 8; i++) {
    const cell = await sharp(bytes).extract({ left: i * 256, top: 0, width: 256, height: 256 })
      .ensureAlpha().raw().toBuffer();
    hashes.add(createHash('sha256').update(cell).digest('hex'));
    let top = 256, bottom = -1;
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      if (cell[(y * 256 + x) * 4 + 3] > 32) {
        top = Math.min(top, y);
        bottom = y;
      }
    }
    assert.ok(bottom >= 248 && bottom <= 250, `cell ${i + 1} baseline ${bottom}`);
    assert.ok(Math.abs((bottom + 1) / 256 - idleBaseline) <= 1 / 256,
      `cell ${i + 1} baseline should match idle`);
    assert.ok(Math.abs((bottom - top + 1) / 256 - idleHeight) <= 0.02,
      `cell ${i + 1} height should match idle`);
  }
  assert.equal(hashes.size, 8);
});

test('walk sprite supports eight steps and horizontal flipping', () => {
  const html = renderToStaticMarkup(createElement(WalkSprite, { src: '/sprites/tieu_dat_walk.webp', flipX: true }));
  assert.match(html, /0\.72s steps\(8, end\)/);
  assert.match(html, /scaleX\(-1\)/);
  assert.match(html, /contain:paint/);
});

test('Tiêu Dật passing pose differs from the preceding down pose', async () => {
  const sheet = await readFile('public/sprites/tieu_dat_walk.webp');
  const [down, passing, next] = await Promise.all([1, 2, 3].map(index => sharp(sheet)
    .extract({ left: index * 256, top: 0, width: 256, height: 256 })
    .ensureAlpha().raw().toBuffer()));
  assert.ok(legOverlap(down, passing) < 0.65, 'frames 2 and 3 have overly similar leg silhouettes');
  assert.ok(legOverlap(passing, next) < 0.75, 'frames 3 and 4 have overly similar leg silhouettes');
});

test('Tiêu Dật second step has distinct transition silhouettes', async () => {
  const sheet = await readFile('public/sprites/tieu_dat_walk.webp');
  const [contact, down, passing, up] = await Promise.all([4, 5, 6, 7].map(index => sharp(sheet)
    .extract({ left: index * 256, top: 0, width: 256, height: 256 }).ensureAlpha().raw().toBuffer()));
  assert.ok(legOverlap(contact, down) < 0.8);
  assert.ok(legOverlap(down, passing) < 0.7);
  assert.ok(legOverlap(passing, up) < 0.75);
});
