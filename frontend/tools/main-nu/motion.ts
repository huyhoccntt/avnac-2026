import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export type Point = [number, number];
export type Foot = { heel: Point; toe: Point };
export type Pose = {
  joints: Point[];
  feet: { left: Foot; right: Foot };
  support: 'left' | 'right';
  swing: 'left' | 'right';
  phase: string;
};
export type Guide = {
  cellSize: number; renderSize: number; baselineY: number; jointOrder: string[];
  frames: Pose[]; facing: string; description: string; referenceSheet?: string;
};
export const skillRoot = process.env.ANVA_WALK_CYCLE_SKILL_PATH ??
  path.join(homedir(), '.codex', 'skills', '2d-walk');
export const template = path.join(skillRoot, 'assets', 'walk-8.json');
export const round = (n: number) => Math.round(n * 100) / 100;
export const angle = (a: Point, b: Point) => Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;

// A 3/4 view facing right exposes the anatomical right side. Reflect the whole
// template, exchanging bilateral landmarks AND rotating its phase by half a cycle.
export async function mainNuGuide(): Promise<Guide> {
  const { check } = await import(pathToFileURL(path.join(skillRoot, 'scripts', 'check-poses.mjs')).href);
  const base: Guide = JSON.parse(await readFile(template, 'utf8'));
  const mirror = ([x, y]: Point): Point => [256 - x, y];
  const frames = base.frames.map(({ phase, support, swing }, i) => {
    const source = base.frames[(i + 4) % 8];
    const joints = [0,1,5,6,7,2,3,4,11,12,13,8,9,10,15,14,17,16].map(k => mirror(source.joints[k]));
    // Place the ankle above the insole in the local axes of the heeled shoe.
    function shoe(foot: Foot, index: number): Foot {
      const heel = mirror(foot.heel), toe = mirror(foot.toe);
      const a = angle(heel, toe) * Math.PI / 180;
      joints[index] = [round(heel[0] + 4 * Math.cos(a) + 17.5 * Math.sin(a)),
        round(heel[1] + 4 * Math.sin(a) - 17.5 * Math.cos(a))];
      return { heel, toe };
    }
    const feet = { right: shoe(source.feet.left, 10), left: shoe(source.feet.right, 13) };
    const [x, y] = joints[1];
    // Register the smaller face and exposed ear to the neck, retaining the bob.
    joints[0] = [x+16,y-20];
    joints[14] = [x-4,y-27]; joints[15] = [x+23,y-27];
    joints[16] = [x-26,y-25]; joints[17] = [x+34,y-27];
    return { phase, support, swing, joints, feet };
  });
  const guide = { ...base, frames, facing: 'right',
    description: 'Main Nữ, three-quarter right, near right arm and leg. Far ear and occluded joints are construction points.' };
  const result = check(guide);
  if (result.issues.length || result.review.length) throw new Error(JSON.stringify(result));
  return guide;
}

export function standing(guide: Guide): Pose {
  const still = structuredClone(guide.frames[2]);
  still.joints = still.joints.map(([x,y]) => [x-1,y]);
  const limbs: Record<number, Point> = {
    2: [114,118], 3: [107,139], 4: [98,155], 5: [139,118], 6: [150,138], 7: [159,155],
    8: [121,165], 9: [117,194], 10: [110,223.5], 11: [135,165], 12: [135,194], 13: [136,223.5],
  };
  for (const [i, p] of Object.entries(limbs)) still.joints[Number(i)] = p;
  still.feet = { right: { heel: [104,234], toe: [122,234] }, left: { heel: [130,234], toe: [150,234] } };
  return still;
}

export function movement(guide: Guide, i: number) {
  const pose = i < 0 ? standing(guide) : guide.frames[i];
  const prev = i < 0 ? pose : guide.frames[(i + 7) % 8];
  const [nx, ny] = pose.joints[1];
  const [px, py] = prev.joints[1];
  const swing = (p: Pose) => (p.joints[4][0] - p.joints[2][0] - p.joints[7][0] + p.joints[5][0]) / 38;
  const turn = i < 0 ? 0 : swing(pose);
  const lag = i < 0 ? 0 : swing(prev);
  const bounce = py - ny;
  return {
    pose, nx, ny, turn, lag, bounce,
    // Both contact poses have the longest stride. Passing is the shortest.
    strideLift: i < 0 ? 0 : (1 + Math.cos(i * Math.PI / 2)) / 2,
    // Local tip displacement, not a translation of the head or upper body.
    trail: i < 0 ? 0 : -5 + 2.8 * lag + (px - nx) * 0.75,
    flutter: 0.85 * bounce + 0.7 * lag,
  };
}
export type Motion = ReturnType<typeof movement>;
