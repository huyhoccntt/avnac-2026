import test from 'node:test';
import assert from 'node:assert/strict';
import { parseWalkPoses, projectFrame, toGuide, walkPoses } from './pose-studio';
import { parseGuide } from './controlnet-data';
import defaultGuide from './pose-studio-default.json';
import { reviewPoses } from './pose-review';

test('all views export eight valid independently articulated frames',()=>{
  const poses=walkPoses();
  for(const view of ['front','three-quarter','side'] as const){
    const guide=parseGuide(toGuide(poses,view));
    assert.equal(guide.frames.length,8);
    assert.ok(guide.frames.every(f=>f.joints.length===18 && f.feet));
    assert.notDeepEqual(guide.frames[0].joints,guide.frames[4].joints);
    for(const p of poses) assert.ok(projectFrame(p,view).every(v=>v.every(Number.isFinite)));
  }
  assert.notDeepEqual(toGuide(poses,'front').frames[0].joints,toGuide(poses,'three-quarter').frames[0].joints);
});

test('3D pose files round-trip and reject malformed data', () => {
  assert.deepEqual(parseWalkPoses(walkPoses()),walkPoses());
  assert.throws(()=>parseWalkPoses([]));
  const broken=walkPoses(); broken[0][0][0]=Number.NaN;
  assert.throws(()=>parseWalkPoses(broken));
});

test('pose review catches a broken leg before map export', () => {
  const poses=walkPoses();
  assert.equal(reviewPoses(poses,'three-quarter').filter(f=>f.level==='error').length,0);
  poses[3][13][1]-=70;
  assert.ok(reviewPoses(poses,'three-quarter').some(f=>f.frame===4&&f.level==='error'));
});

test('shared template alternates anatomical contact and opposite arms', () => {
  const poses=walkPoses();
  assert.deepEqual(toGuide(poses,'three-quarter'),defaultGuide);
  assert.equal(poses.length,8);
  assert.ok(poses[0][10][2]>poses[0][13][2], 'right foot leads at contact 1');
  assert.ok(poses[4][13][2]>poses[4][10][2], 'left foot leads at contact 5');
  assert.ok(poses[0][4][2]<poses[0][7][2], 'right arm trails at contact 1');
  assert.ok(poses[4][7][2]<poses[4][4][2], 'left arm trails at contact 5');
  assert.ok(poses[7][10][2]>poses[6][10][2], 'right foot advances into the loop');
  poses[0][0][0]=999;
  assert.notEqual(walkPoses()[0][0][0],999, 'editor changes cannot mutate the shared template');
});
