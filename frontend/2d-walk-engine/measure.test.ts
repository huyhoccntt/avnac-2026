import test from 'node:test';
import assert from 'node:assert/strict';
import { measure } from './measure';

test('Checks all transitions including 8 to 1, ignoring faint edges', () => {
  const data = new Uint8Array(2048 * 256 * 4);
  function mark(i: number, y: number, alpha = 255) {
    data[(y * 2048 + i * 256 + 128) * 4 + 3] = alpha;
  }
  for (let i = 0; i < 8; i++) {
    mark(i, 0, 64);
    mark(i, 10 + i);
    mark(i, 238);
  }
  const rows = measure(data);
  assert.deepEqual(rows.map(r => r.warning), [false,false,false,false,false,false,false,true]);
  assert.equal(rows[7].delta, 7);
  mark(3, 241);
  assert.equal(measure(data)[2].warning, true);
  assert.equal(measure(data)[3].ground, -3);
});

test('Rejects wrong dimensions and empty frames', () => {
  assert.throws(() => measure([]), /2048/);
  assert.throws(() => measure(new Uint8Array(2048 * 256 * 4)), /trống/);
});
