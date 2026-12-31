import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import sharp from 'sharp';
import { mainNuGuide, type Pose, type Point } from '../../tools/main-nu/motion';

// Check the actual decoded art, including under the skirt and around the
// moving joints. Leave the intended negative space between the legs alone.
function checkCoverage(alpha: Buffer, size: number, pose: Pose, label: string) {
  const scale = size / 256;
  const joints = pose.joints;
  function checkBone(a: Point, b: Point, radius: number) {
    const n = Math.ceil(scale * Math.hypot(b[0]-a[0], b[1]-a[1]));
    for (let i = 0; i <= n; i++) {
      const x = Math.floor(scale * (a[0] + (b[0]-a[0]) * i/n));
      const y = Math.floor(scale * (a[1] + (b[1]-a[1]) * i/n));
      for (let dy = -radius*scale; dy <= radius*scale; dy++) {
        for (let dx = -radius*scale; dx <= radius*scale; dx++) {
          if (alpha[(y+dy)*size + x+dx] < 225) {
            assert.fail(`${label} has a gap at ${x+dx},${y+dy}`);
          }
        }
      }
    }
  }
  checkBone(joints[0], joints[1], 2);
  for (const k of [2, 5, 8, 11]) {
    checkBone(joints[1], joints[k], 2);
    checkBone(joints[k], joints[k+1], 3);
    checkBone(joints[k+1], joints[k+2], 2);
  }
  for (const side of ['left', 'right'] as const) {
    const {heel, toe} = pose.feet[side];
    const x = heel[0]*.45 + toe[0]*.55;
    const y = heel[1]*.45 + toe[1]*.55;
    checkBone(joints[side === 'right' ? 10 : 13], [x, y-4], 1);
  }
  let last = alpha.length - 1;
  while (last >= 0 && alpha[last] <= 32) last--;
  assert.equal(Math.floor(last / size), 234 * scale, label);
}

test('Main Nữ keeps limbs filled and feet grounded through idle and all eight steps', async () => {
  const guide = await mainNuGuide();
  const idle = await sharp('public/sprites/main_nu_idle.webp').extractChannel('alpha').raw().toBuffer();
  // Idle is now cut from the approved portrait, so its landmarks differ from
  // the walking rig. Check the actual face, sleeves, skirt, legs and shoes.
  for (const [x, y] of [[260,125], [255,215], [220,240], [200,295], [320,295],
    [250,330], [225,390], [280,390], [215,455], [295,455]]) {
    assert.ok(idle[y * 512 + x] >= 225, `idle artwork has a gap at ${x},${y}`);
  }
  assert.equal(idle[0], 0, 'idle background must be transparent');
  let top = 512, bottom = -1;
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
    if (idle[y * 512 + x] < 32) continue;
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  assert.ok(top >= 50 && top <= 70, `idle hair top ${top}`);
  assert.ok(bottom >= 465 && bottom <= 480, `idle shoes bottom ${bottom}`);
  for (const size of [256]) {
    const file = 'public/sprites/main_nu_walk.webp';
    for (const [i, pose] of guide.frames.entries()) {
      const alpha = await sharp(file).extract({ left: i*size, top: 0, width: size, height: size })
        .extractChannel('alpha').raw().toBuffer();
      checkCoverage(alpha, size, pose, `${size}px ${pose.phase}`);
    }
  }
});

for (const id of ['main_nu', 'femme_soul']) {
  test(`${id} exports eight grounded transparent poses in one WebP`, async () => {
    for (const size of [256]) {
      const file = `public/sprites/${id}_walk.webp`;
      const bytes = await readFile(file);
      const meta = await sharp(bytes).metadata();
      assert.equal(meta.width, size * 8);
      assert.equal(meta.height, size);
      assert.equal(meta.hasAlpha, true);
      assert.ok(bytes.length < 150_000);
      const lowerBodies = new Set<string>();
      for (let i = 0; i < 8; i++) {
        const pixels = await sharp(bytes).extract({ left: i * size, top: 0, width: size, height: size })
          .ensureAlpha().raw().toBuffer();
        let bottom = -1, top = size, left = size, right = -1;
        const lower = Buffer.alloc(size * Math.ceil(size * 0.36));
        const startY = size - Math.ceil(size * 0.36);
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
          const alpha = pixels[(y * size + x) * 4 + 3];
          if (alpha > 32) {
            bottom = Math.max(bottom, y); top = Math.min(top, y);
            left = Math.min(left, x); right = Math.max(right, x);
          }
          if (y >= startY) lower[(y - startY) * size + x] = alpha > 32 ? 1 : 0;
        }
        assert.ok(bottom >= size * 0.91 && bottom <= size * 0.94, `frame ${i + 1} bottom ${bottom}`);
        assert.ok(top > 0 && left > 0 && right < size - 1, `frame ${i + 1} clips the cell`);
        lowerBodies.add(createHash('sha256').update(lower).digest('hex'));
      }
      assert.equal(lowerBodies.size, 8);
    }
  });
}

test('Femme Soule frame 4 keeps the outer right knee covered by the sock', async () => {
  // The rebuilt pose places the supporting sock under the centre of the skirt.
  const pixels = await sharp('public/sprites/femme_soul_walk.webp')
    .extract({ left: 3 * 256 + 117, top: 195, width: 9, height: 6 })
    .ensureAlpha().raw().toBuffer();
  for (let i = 0; i < pixels.length; i += 4) {
    assert.ok(pixels[i + 3] >= 225, 'gap at the knee');
  }
});

test('Femme Soule swings the right shoe above ground before contact in frame 5', async () => {
  const sheet = 'public/sprites/femme_soul_walk.webp';
  async function shoe(frame: number, start: number, width: number) {
    const alpha = await sharp(sheet)
      .extract({left: (frame - 1) * 256 + start, top: 216, width, height: 30})
      .extractChannel('alpha').raw().toBuffer();
    let last = alpha.length - 1;
    while (last >= 0 && alpha[last] <= 64) last--;
    assert.ok(last >= 0, 'missing shoe');
    return 216 + Math.floor(last / width);
  }
  const swing = await shoe(4, 45, 65);
  const support = await shoe(4, 125, 60);
  const contact = await shoe(5, 45, 65);
  assert.ok(support - swing >= 0 && support - swing <= 4);
  assert.ok(Math.abs(contact - support) <= 2);
});

test('Femme Soule keeps both Up poses aligned through the loop seam', async () => {
  const alpha = await sharp('public/sprites/femme_soul_walk.webp').extractChannel('alpha').raw().toBuffer();
  const heights = Array.from({ length: 8 }, (_, i) => {
    let top = 256, bottom = -1;
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      if (alpha[y * 2048 + i * 256 + x] <= 64) continue;
      top = Math.min(top, y);
      bottom = y;
    }
    assert.equal(bottom, 238);
    return bottom - top + 1;
  });
  assert.equal(heights[3], heights[7]);
  assert.ok(Math.abs(heights[7] - heights[6]) <= 6);
  assert.ok(Math.abs(heights[7] - heights[0]) <= 6);
});

test('Femme Soule frame 4 stays within the height and ground range of its neighbors', async () => {
  const bounds: { top: number; bottom: number }[] = [];
  for (const frame of [3, 4, 5]) {
    const alpha = await sharp('public/sprites/femme_soul_walk.webp')
      .extract({ left: (frame - 1) * 256, top: 0, width: 256, height: 256 })
      .extractChannel('alpha').raw().toBuffer();
    let top = 256, bottom = -1;
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      if (alpha[y * 256 + x] > 64) {
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
    bounds.push({ top, bottom });
  }
  const [before, rebuilt, after] = bounds;
  assert.ok(rebuilt.top > 0 && rebuilt.bottom < 255);
  assert.ok(Math.abs(rebuilt.top - before.top) <= 6 && Math.abs(rebuilt.top - after.top) <= 6);
  assert.ok(Math.abs(rebuilt.bottom - before.bottom) <= 2 && Math.abs(rebuilt.bottom - after.bottom) <= 2);
});
