import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { OWL_BLACK_CAT_WALK_FRAME_MS, OWL_BLACK_CAT_WALK_FRAMES } from './owlBlackCatWalk';

test('Owl Black Cat uses six distinct registered WebP walk frames', async () => {
  assert.equal(OWL_BLACK_CAT_WALK_FRAMES.length, 6);
  assert.equal(OWL_BLACK_CAT_WALK_FRAME_MS * OWL_BLACK_CAT_WALK_FRAMES.length, 600);
  const frames = await Promise.all(OWL_BLACK_CAT_WALK_FRAMES.map((url) => readFile(new URL(url))));
  const hashes = new Set<string>();
  for (const frame of frames) {
    assert.equal(frame.toString('ascii', 0, 4), 'RIFF');
    assert.equal(frame.toString('ascii', 8, 12), 'WEBP');
    hashes.add(createHash('sha256').update(frame).digest('hex'));
  }
  assert.equal(hashes.size, frames.length);
});
