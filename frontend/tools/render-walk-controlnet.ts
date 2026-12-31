import sharp from 'sharp';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

type Point = [number, number];
type Foot = { heel: Point; toe: Point };
type Frame = { phase?: string; support?: string; swing?: string; joints: Point[]; feet?: { right: Foot; left: Foot } };
type Guide = {
  schema: string; cellSize: number; renderSize: number; baselineY?: number; facing?: string;
  referenceSheet?: string; jointOrder: string[]; frames: Frame[];
};

// COCO/OpenPose 18-point order and standard body connections.
const jointOrder = ['nose', 'neck', 'rShoulder', 'rElbow', 'rWrist', 'lShoulder', 'lElbow', 'lWrist',
  'rHip', 'rKnee', 'rAnkle', 'lHip', 'lKnee', 'lAnkle', 'rEye', 'lEye', 'rEar', 'lEar'];
const limbs = [[1, 2], [1, 5], [2, 3], [3, 4], [5, 6], [6, 7], [1, 8], [8, 9],
  [9, 10], [1, 11], [11, 12], [12, 13], [1, 0], [0, 14], [14, 16], [0, 15], [15, 17]];
const colors = ['#ff0000', '#ff5500', '#ffaa00', '#ffff00', '#aaff00', '#55ff00', '#00ff00', '#00ff55',
  '#00ffaa', '#00ffff', '#00aaff', '#0055ff', '#0000ff', '#5500ff', '#aa00ff', '#ff00ff', '#ff00aa', '#ff0055'];

function validate(guide: Guide) {
  if (!['anva.walk-pose-guide.v1', 'anva.pose-guide.v1'].includes(guide.schema) ||
      !Number.isInteger(guide.cellSize) || guide.cellSize < 64 ||
      !Number.isInteger(guide.renderSize) || guide.renderSize < guide.cellSize ||
      !Array.isArray(guide.frames) || guide.frames.length < 1 || guide.frames.length > 64 ||
      (guide.schema === 'anva.walk-pose-guide.v1' && (guide.cellSize !== 256 || guide.frames.length !== 8)) ||
      JSON.stringify(guide.jointOrder) !== JSON.stringify(jointOrder)) {
    throw new Error('Invalid guide dimensions, schema, frame count or COCO/OpenPose 18 joint order');
  }
  for (const [i, frame] of guide.frames.entries()) {
    if (frame.joints.length !== 18) throw new Error(`Frame ${i + 1} needs 18 joints`);
    for (const point of [...frame.joints, ...Object.values(frame.feet ?? {}).flatMap(f => [f.heel, f.toe])]) {
      if (point.length !== 2 || point.some(n => !Number.isFinite(n) || n < 0 || n >= guide.cellSize)) {
        throw new Error(`Frame ${i + 1} has an out-of-bounds point`);
      }
    }
  }
}

function svg(guide: Guide, frame: Frame, review: boolean) {
  const size = guide.cellSize;
  const bones = limbs.map(([a, b], i) => {
    const [x1, y1] = frame.joints[a], [x2, y2] = frame.joints[b];
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${colors[i]}" stroke-width="4" stroke-linecap="round"/>`;
  }).join('');
  const dots = frame.joints.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="3" fill="${colors[i]}"/>`).join('');
  let labels = '';
  if (review) {
    if (guide.baselineY !== undefined) labels += `<path d="M0 ${guide.baselineY} H${size}" stroke="#eeeeee" stroke-width="1" stroke-dasharray="4 3"/>`;
    for (const side of ['right', 'left'] as const) {
      const color = side === 'right' ? '#ff5b5b' : '#52caff';
      const foot = frame.feet?.[side];
      if (foot) for (const [x, y] of [foot.heel, foot.toe]) labels += `<circle cx="${x}" cy="${y}" r="2.5" fill="${color}"/>`;
      const [x, y] = frame.joints[side === 'right' ? 10 : 13];
      labels += `<text x="${x + 4}" y="${y - 4}" fill="${color}" stroke="#111" stroke-width=".5" font-size="8" paint-order="stroke">${side === 'right' ? 'R' : 'L'}</text>`;
    }
  }
  const background = review ? '' : `<rect width="${size}" height="${size}" fill="black"/>`;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${background}${bones}${dots}${labels}</svg>`);
}

async function main() {
  const input = process.argv[2];
  if (!input) throw new Error('Provide a pose guide JSON path.');
  const output = process.argv[3] ?? path.join(path.dirname(input), 'generated');
  const guide = JSON.parse(await readFile(input, 'utf8')) as Guide;
  validate(guide);
  await mkdir(path.join(output, 'maps'), { recursive: true });
  await mkdir(path.join(output, 'openpose'), { recursive: true });
  const tiles: { input: Buffer; left: number; top: number }[] = [];
  const tileSize = guide.renderSize;
  for (const [i, frame] of guide.frames.entries()) {
    const name = `frame-${String(i + 1).padStart(2, '0')}`;
    const map = await sharp(svg(guide, frame, false)).resize(tileSize, tileSize).png().toBuffer();
    await writeFile(path.join(output, 'maps', `${name}.png`), map);
    const ratio = tileSize / guide.cellSize;
    const keypoints = frame.joints.flatMap(([x, y]) => [x * ratio, y * ratio, 1]);
    await writeFile(path.join(output, 'openpose', `${name}.json`), JSON.stringify({
      version: 1.3, people: [{ person_id: [-1], pose_keypoints_2d: keypoints,
        face_keypoints_2d: [], hand_left_keypoints_2d: [], hand_right_keypoints_2d: [],
        pose_keypoints_3d: [], face_keypoints_3d: [], hand_left_keypoints_3d: [], hand_right_keypoints_3d: [] }],
    }, null, 2) + '\n');
    let tile = map;
    if (guide.referenceSheet) {
      const sprite = await sharp(guide.referenceSheet).extract({ left: i * guide.cellSize, top: 0,
        width: guide.cellSize, height: guide.cellSize }).resize(tileSize, tileSize)
        .flatten({ background: '#e8e4db' }).png().toBuffer();
      const overlay = await sharp(svg(guide, frame, true)).resize(tileSize, tileSize).png().toBuffer();
      tile = await sharp(sprite).composite([{ input: overlay }]).png().toBuffer();
    }
    tiles.push({ input: tile, left: (i % 4) * tileSize, top: Math.floor(i / 4) * tileSize });
  }
  const columns = Math.min(4, guide.frames.length);
  await sharp({ create: { width: tileSize * columns, height: tileSize * Math.ceil(guide.frames.length / columns), channels: 4, background: 'black' } })
    .composite(tiles).png().toFile(path.join(output, 'review.png'));
  console.log(`Wrote ${guide.frames.length} pose maps and OpenPose JSON files to ${output}`);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
