import type { ChibiCharacter } from '../data/chibiRoster';

export const WALK_CYCLE_FRAME_COUNT = 8;

export type WalkCycleStyle =
  | 'humanoid'
  | 'waddle'
  | 'quadruped'
  | 'worm'
  | 'beanHop'
  | 'drunk';

export interface WalkCycleFramePose {
  frameIndex: number;
  /** Left leg rotation in degrees (+ swings forward, - swings back) */
  leftAngleDeg: number;
  leftDx: number;
  leftDy: number;
  /** Right leg rotation in degrees */
  rightAngleDeg: number;
  rightDx: number;
  rightDy: number;
  /** Vertical bob of the upper body (px at 224px sprite height) */
  torsoDy: number;
  /** Subtle upper body lean/sway (degrees) */
  torsoTiltDeg: number;
  /** Elastic squash-and-stretch scale (primarily used for creatures/hops) */
  scaleX: number;
  scaleY: number;
  /** Which leg draws on top (closer to viewer) on this frame */
  frontLeg: 'left' | 'right';
}

/**
 * Classic Richard Williams 8-frame walk cycle (Contact -> Down -> Passing -> Up × 2 steps).
 * Calibrated for calm, natural humanoid chibi steps matching Nian & Dusk's beloved style,
 * with 8 smooth baked frames instead of harsh CSS polygon slicing.
 */
export const HUMANOID_WALK_KEYFRAMES: ReadonlyArray<WalkCycleFramePose> = [
  // 0: Left Contact
  { frameIndex: 0, leftAngleDeg: 11.5, leftDx: 3.0, leftDy: -0.6, rightAngleDeg: -11.0, rightDx: -2.6, rightDy: -1.6, torsoDy: -0.6, torsoTiltDeg: 1.1, scaleX: 1, scaleY: 1, frontLeg: 'left' },
  // 1: Left Down (weight settles smoothly)
  { frameIndex: 1, leftAngleDeg: 6.5, leftDx: 1.5, leftDy: 0.8, rightAngleDeg: -13.0, rightDx: -3.2, rightDy: -2.8, torsoDy: 2.0, torsoTiltDeg: 1.7, scaleX: 1.015, scaleY: 0.988, frontLeg: 'left' },
  // 2: Left Passing (right foot lifts cleanly to pass)
  { frameIndex: 2, leftAngleDeg: 0.0, leftDx: 0.0, leftDy: 0.0, rightAngleDeg: -3.0, rightDx: -0.4, rightDy: -4.8, torsoDy: -1.6, torsoTiltDeg: 0.4, scaleX: 0.995, scaleY: 1.008, frontLeg: 'right' },
  // 3: Left Up / High Point (right foot reaches forward)
  { frameIndex: 3, leftAngleDeg: -7.5, leftDx: -1.8, leftDy: -0.8, rightAngleDeg: 8.5, rightDx: 2.2, rightDy: -2.8, torsoDy: -3.0, torsoTiltDeg: -0.8, scaleX: 0.992, scaleY: 1.012, frontLeg: 'right' },
  // 4: Right Contact
  { frameIndex: 4, leftAngleDeg: -11.0, leftDx: -2.6, leftDy: -1.6, rightAngleDeg: 11.5, rightDx: 3.0, rightDy: -0.6, torsoDy: -0.6, torsoTiltDeg: -1.1, scaleX: 1, scaleY: 1, frontLeg: 'right' },
  // 5: Right Down
  { frameIndex: 5, leftAngleDeg: -13.0, leftDx: -3.2, leftDy: -2.8, rightAngleDeg: 6.5, rightDx: 1.5, rightDy: 0.8, torsoDy: 2.0, torsoTiltDeg: -1.7, scaleX: 1.015, scaleY: 0.988, frontLeg: 'right' },
  // 6: Right Passing (left foot lifts cleanly to pass)
  { frameIndex: 6, leftAngleDeg: -3.0, leftDx: -0.4, leftDy: -4.8, rightAngleDeg: 0.0, rightDx: 0.0, rightDy: 0.0, torsoDy: -1.6, torsoTiltDeg: -0.4, scaleX: 0.995, scaleY: 1.008, frontLeg: 'left' },
  // 7: Right Up / High Point (left foot reaches forward)
  { frameIndex: 7, leftAngleDeg: 8.5, leftDx: 2.2, leftDy: -2.8, rightAngleDeg: -7.5, rightDx: -1.8, rightDy: -0.8, torsoDy: -3.0, torsoTiltDeg: 0.8, scaleX: 0.992, scaleY: 1.012, frontLeg: 'left' },
];

/**
 * Playful 8-frame comedic waddle for chubby creatures (Usagi, Chuột Herstam, standing V1).
 */
export const WADDLE_WALK_KEYFRAMES: ReadonlyArray<WalkCycleFramePose> = [
  { frameIndex: 0, leftAngleDeg: 14, leftDx: 3.6, leftDy: -1.2, rightAngleDeg: -12, rightDx: -2.6, rightDy: -4.0, torsoDy: -1.5, torsoTiltDeg: 4.5, scaleX: 0.98, scaleY: 1.02, frontLeg: 'left' },
  { frameIndex: 1, leftAngleDeg: 7, leftDx: 1.6, leftDy: 0.8, rightAngleDeg: -15, rightDx: -3.4, rightDy: -5.2, torsoDy: 2.2, torsoTiltDeg: 6.2, scaleX: 1.05, scaleY: 0.95, frontLeg: 'left' },
  { frameIndex: 2, leftAngleDeg: 0, leftDx: 0.0, leftDy: 0.0, rightAngleDeg: -2, rightDx: 0.0, rightDy: -6.5, torsoDy: -3.6, torsoTiltDeg: 2.0, scaleX: 0.96, scaleY: 1.045, frontLeg: 'right' },
  { frameIndex: 3, leftAngleDeg: -9, leftDx: -2.0, leftDy: -2.0, rightAngleDeg: 10, rightDx: 2.8, rightDy: -3.4, torsoDy: -5.2, torsoTiltDeg: -2.4, scaleX: 0.95, scaleY: 1.055, frontLeg: 'right' },
  { frameIndex: 4, leftAngleDeg: -12, leftDx: -2.6, leftDy: -4.0, rightAngleDeg: 14, rightDx: 3.6, rightDy: -1.2, torsoDy: -1.5, torsoTiltDeg: -4.5, scaleX: 0.98, scaleY: 1.02, frontLeg: 'right' },
  { frameIndex: 5, leftAngleDeg: -15, leftDx: -3.4, leftDy: -5.2, rightAngleDeg: 7, rightDx: 1.6, rightDy: 0.8, torsoDy: 2.2, torsoTiltDeg: -6.2, scaleX: 1.05, scaleY: 0.95, frontLeg: 'right' },
  { frameIndex: 6, leftAngleDeg: -2, leftDx: 0.0, leftDy: -6.5, rightAngleDeg: 0, rightDx: 0.0, rightDy: 0.0, torsoDy: -3.6, torsoTiltDeg: -2.0, scaleX: 0.96, scaleY: 1.045, frontLeg: 'left' },
  { frameIndex: 7, leftAngleDeg: 10, leftDx: 2.8, leftDy: -3.4, rightAngleDeg: -9, rightDx: -2.0, rightDy: -2.0, torsoDy: -5.2, torsoTiltDeg: 2.4, scaleX: 0.95, scaleY: 1.055, frontLeg: 'left' },
];

export function getWalkCycleStyleForCharacter(
  char: Pick<ChibiCharacter, 'id' | 'group' | 'quadrupedLegRig' | 'legRig'>,
  options?: { isDrunkWalking?: boolean; isWormCrawling?: boolean }
): WalkCycleStyle {
  if (options?.isDrunkWalking) return 'drunk';
  if (options?.isWormCrawling) return 'worm';
  if (char.quadrupedLegRig || char.id === 'owl_black_cat') return 'quadruped';
  if (char.id === 'usagi' || char.id === 'usagi_lady' || char.id === 'herstam') return 'waddle';
  if (char.id === 'v1_ultra_kill') return 'humanoid';
  if (char.group === 'Sinh vật nhỏ') return 'beanHop';
  return 'humanoid';
}

/**
 * Playback interval (ms per frame) for the 8-frame walk cycle:
 * - Humanoids stroll calmly & gracefully (~82ms/frame -> 12.2 FPS, 656ms per full 2-step cycle)
 * - Funny creatures waddle/trot briskly (~60ms/frame -> 16.7 FPS, 480ms per full cycle)
 */
export function getWalkFrameIntervalMs(style: WalkCycleStyle, characterId?: string): number {
  if (style === 'humanoid' && characterId && CHARACTER_WALK_PROFILES[characterId]) {
    return CHARACTER_WALK_PROFILES[characterId].frameIntervalMs;
  }
  if (style === 'waddle' && characterId && WADDLE_WALK_PROFILES[characterId]) {
    return WADDLE_WALK_PROFILES[characterId].frameIntervalMs;
  }
  switch (style) {
    case 'humanoid':
      return 82;
    case 'drunk':
      return 96;
    case 'worm':
      return 68;
    case 'quadruped':
      return 56;
    case 'waddle':
    case 'beanHop':
    default:
      return 60;
  }
}

const CHARACTER_WALK_PROFILES: Record<string, {
  frameIntervalMs: number;
  legSwing: number;
  stride: number;
  footLift: number;
  bodyBob: number;
  bodyLean: number;
  squash: number;
}> = {
  // Formal trousers read better with a quiet, grounded step.
  tieu_dat: { frameIntervalMs: 100, legSwing: 0.86, stride: 0.88, footLift: 0.82, bodyBob: 0.62, bodyLean: 0.65, squash: 0.4 },
  // Keep the high-heel, skirted walk compact and prevent the upper body from rocking.
  main_nu: { frameIntervalMs: 100, legSwing: 0.68, stride: 0.72, footLift: 0.68, bodyBob: 0.48, bodyLean: 0.5, squash: 0.3 },
  // A measured stride and restrained sway suit Femme Soule's dressed-up silhouette.
  femme_soul: { frameIntervalMs: 100, legSwing: 0.76, stride: 0.8, footLift: 0.74, bodyBob: 0.55, bodyLean: 0.55, squash: 0.32 },
};

const WADDLE_WALK_PROFILES: Record<string, {
  frameIntervalMs: number;
  legSwing: number;
  stride: number;
  footLift: number;
  bodyBob: number;
  bodyLean: number;
  squash: number;
}> = {
  // Usagi's old waddle was too springy. Keep both foot alternation and lower-body movement,
  // then restrain the bounce, lean and squash into a softer stroll.
  usagi: { frameIntervalMs: 88, legSwing: 0.76, stride: 0.78, footLift: 0.58, bodyBob: 0.48, bodyLean: 0.38, squash: 0.3 },
};

export function getKeyframesForCharacter(
  style: WalkCycleStyle,
  characterId: string
): ReadonlyArray<WalkCycleFramePose> {
  const base = getKeyframesForStyle(style);
  const profile = style === 'humanoid'
    ? CHARACTER_WALK_PROFILES[characterId]
    : style === 'waddle'
    ? WADDLE_WALK_PROFILES[characterId]
    : undefined;
  if (!profile) return base;
  return base.map((frame) => ({
    ...frame,
    leftAngleDeg: frame.leftAngleDeg * profile.legSwing,
    leftDx: frame.leftDx * profile.stride,
    leftDy: frame.leftDy * profile.footLift,
    rightAngleDeg: frame.rightAngleDeg * profile.legSwing,
    rightDx: frame.rightDx * profile.stride,
    rightDy: frame.rightDy * profile.footLift,
    torsoDy: frame.torsoDy * profile.bodyBob,
    torsoTiltDeg: frame.torsoTiltDeg * profile.bodyLean,
    scaleX: 1 + (frame.scaleX - 1) * profile.squash,
    scaleY: 1 + (frame.scaleY - 1) * profile.squash,
  }));
}

export function getKeyframesForStyle(style: WalkCycleStyle): ReadonlyArray<WalkCycleFramePose> {
  if (style === 'waddle') return WADDLE_WALK_KEYFRAMES;
  if (style === 'drunk') {
    return HUMANOID_WALK_KEYFRAMES.map((kf, idx) => ({
      ...kf,
      torsoTiltDeg: Math.sin((idx / WALK_CYCLE_FRAME_COUNT) * Math.PI * 2) * 7.5,
      torsoDy: kf.torsoDy * 1.15,
    }));
  }
  return HUMANOID_WALK_KEYFRAMES;
}

const FRAME_SIZE = 224; // 2x HiDPI crisp sprite frame for 112px display
const bakedCycleCache = new Map<string, string[]>();
const pendingBakeCache = new Map<string, Promise<string[]>>();

function makeCacheKey(
  spriteUrl: string,
  style: WalkCycleStyle,
  char: Pick<ChibiCharacter, 'id' | 'legRig' | 'quadrupedLegRig'>
): string {
  const rigPart = char.legRig
    ? `${char.legRig.hipY},${char.legRig.leftX},${char.legRig.splitX},${char.legRig.rightX}`
    : char.quadrupedLegRig
    ? `q${char.quadrupedLegRig.hipY}`
    : 'none';
  return `${char.id}|${style}|${rigPart}|${spriteUrl}`;
}

export function getCachedWalkCycleFrames(
  spriteUrl: string,
  style: WalkCycleStyle,
  char: Pick<ChibiCharacter, 'id' | 'legRig' | 'quadrupedLegRig'>
): string[] | null {
  return bakedCycleCache.get(makeCacheKey(spriteUrl, style, char)) ?? null;
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Walk-cycle image load failed: ${src}`));
    img.src = src;
  });
}

function computeContainBox(
  naturalW: number,
  naturalH: number,
  innerW: number,
  innerH: number,
  padX: number,
  padTop: number
): { drawX: number; drawY: number; drawW: number; drawH: number } {
  const scale = Math.min(innerW / Math.max(1, naturalW), innerH / Math.max(1, naturalH));
  const drawW = naturalW * scale;
  const drawH = naturalH * scale;
  const drawX = padX + (innerW - drawW) * 0.5;
  const drawY = padTop + (innerH - drawH);
  return { drawX, drawY, drawW, drawH };
}

/**
 * Draws a single articulated leg with a rounded-top hip cap overlapping ABOVE `hipY` so pivoting
 * never reveals a white gap at the pelvis/waist!
 */
function drawOverlappingLeg(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  box: { drawX: number; drawY: number; drawW: number; drawH: number },
  legLeftFrac: number,
  legRightFrac: number,
  hipFrac: number,
  angleDeg: number,
  dx: number,
  dy: number,
  overlapAboveHipFrac = 0.055,
  outerFlareSide: 'left' | 'right' | 'none' = 'none'
): void {
  const x0 = box.drawX + legLeftFrac * box.drawW;
  const x1 = box.drawX + legRightFrac * box.drawW;
  const legW = Math.max(2, x1 - x0);
  const hipY = box.drawY + hipFrac * box.drawH;
  const capTopY = box.drawY + Math.max(0, hipFrac - overlapAboveHipFrac) * box.drawH;
  const flareStartY = box.drawY + Math.min(0.95, hipFrac + 0.14) * box.drawH;
  const flarePx = box.drawW * 0.065;
  const botX0 = outerFlareSide === 'left' ? x0 - flarePx : x0;
  const botX1 = outerFlareSide === 'right' ? x1 + flarePx : x1;
  const botY = box.drawY + box.drawH + 6;
  const pivotX = (x0 + x1) * 0.5;
  const pivotY = hipY;
  const radius = Math.min(legW * 0.45, Math.max(3, hipY - capTopY));

  ctx.save();
  ctx.translate(pivotX + dx, pivotY + dy);
  ctx.rotate((angleDeg * Math.PI) / 180);
  ctx.translate(-pivotX, -pivotY);

  // Rounded-top hip capsule clip (with lower outer flare for wide boots/trousers)
  ctx.beginPath();
  ctx.moveTo(botX0, botY);
  if (outerFlareSide === 'left') {
    ctx.lineTo(botX0, flareStartY);
    ctx.lineTo(x0, flareStartY);
  }
  ctx.lineTo(x0, capTopY + radius);
  ctx.quadraticCurveTo(x0, capTopY, x0 + radius, capTopY);
  ctx.lineTo(x1 - radius, capTopY);
  ctx.quadraticCurveTo(x1, capTopY, x1, capTopY + radius);
  if (outerFlareSide === 'right') {
    ctx.lineTo(x1, flareStartY);
    ctx.lineTo(botX1, flareStartY);
  }
  ctx.lineTo(botX1, botY);
  ctx.closePath();
  ctx.clip();

  ctx.drawImage(img, box.drawX, box.drawY, box.drawW, box.drawH);
  ctx.restore();
}

/**
 * Bakes 8 crisp, seamless high-DPI PNG walk-cycle frames for any character sprite.
 * Uses overlapping hip-joint underlays, rounded hip-cap leg clips, and intact upper-torso+arms
 * masking so characters NEVER tear or slice arms apart while preserving crisp 2D sprite art.
 */
export function getOrGenerateWalkCycleFrames(
  spriteUrl: string,
  style: WalkCycleStyle,
  char: Pick<ChibiCharacter, 'id' | 'legRig' | 'quadrupedLegRig'>
): Promise<string[]> {
  if (!spriteUrl || typeof document === 'undefined') {
    return Promise.resolve([spriteUrl]);
  }

  const key = makeCacheKey(spriteUrl, style, char);
  const cached = bakedCycleCache.get(key);
  if (cached) return Promise.resolve(cached);

  const pending = pendingBakeCache.get(key);
  if (pending) return pending;

  const promise = (async (): Promise<string[]> => {
    try {
      const img = await loadImg(spriteUrl);
      const natW = img.naturalWidth || 256;
      const natH = img.naturalHeight || 256;

      const padX = 18;
      const padTop = 18;
      const innerW = FRAME_SIZE - padX * 2;
      const innerH = FRAME_SIZE - padTop - 10;
      const box = computeContainBox(natW, natH, innerW, innerH, padX, padTop);

      const canvas = document.createElement('canvas');
      canvas.width = FRAME_SIZE;
      canvas.height = FRAME_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) return [spriteUrl];

      const frames: string[] = [];

      if ((style === 'humanoid' || style === 'drunk' || style === 'waddle') && char.legRig) {
        const keyframes = getKeyframesForCharacter(style, char.id);
        const hipF = char.legRig.hipY / 100;
        const leftF = char.legRig.leftX / 100;
        const splitF = char.legRig.splitX / 100;
        const rightF = char.legRig.rightX / 100;
        const isChubbyWaddle = style === 'waddle';

        const cx = box.drawX + box.drawW * 0.5;
        const hipPxY = box.drawY + hipF * box.drawH;
        const leftPxX = box.drawX + leftF * box.drawW;
        const rightPxX = box.drawX + rightF * box.drawW;
        const botPxY = box.drawY + box.drawH + 8;

        for (let f = 0; f < WALK_CYCLE_FRAME_COUNT; f++) {
          const kf = keyframes[f];
          ctx.clearRect(0, 0, FRAME_SIZE, FRAME_SIZE);

          // Apply whole-frame subtle squash/stretch around bottom center for organic weight
          ctx.save();
          ctx.translate(cx, box.drawY + box.drawH);
          ctx.scale(kf.scaleX, kf.scaleY);
          ctx.translate(-cx, -(box.drawY + box.drawH));

          // LAYER 1: Pelvis / hip-joint bridge underlay (fills behind rotating leg tops -> ZERO white gaps!)
          if (!isChubbyWaddle) {
            ctx.save();
            ctx.translate(0, kf.torsoDy * 0.7);
            const bridgeTop = box.drawY + Math.max(0, hipF - 0.04) * box.drawH;
            const bridgeBot = box.drawY + Math.min(1, hipF + 0.09) * box.drawH;
            ctx.beginPath();
            ctx.rect(leftPxX + 2, bridgeTop, Math.max(4, rightPxX - leftPxX - 4), bridgeBot - bridgeTop);
            ctx.clip();
            // Slightly expand pelvis band vertically so thighs never expose a seam gap
            ctx.translate(cx, hipPxY);
            ctx.scale(1.0, 1.12);
            ctx.translate(-cx, -hipPxY);
            ctx.drawImage(img, box.drawX, box.drawY, box.drawW, box.drawH);
            ctx.restore();
          }

          // LAYER 2: Stepping legs (back leg first, front leg second, each with rounded upward hip overlap!)
          const leftPawRightF = isChubbyWaddle ? Math.max(leftF + 0.14, splitF - 0.07) : splitF;
          const rightPawLeftF = isChubbyWaddle ? Math.min(rightF - 0.14, splitF + 0.07) : splitF;

          const drawLeft = () =>
            drawOverlappingLeg(
              ctx,
              img,
              box,
              leftF,
              leftPawRightF,
              hipF,
              kf.leftAngleDeg,
              kf.leftDx,
              kf.leftDy,
              isChubbyWaddle ? 0.06 : 0.06,
              isChubbyWaddle ? 'none' : 'left'
            );
          const drawRight = () =>
            drawOverlappingLeg(
              ctx,
              img,
              box,
              rightPawLeftF,
              rightF,
              hipF,
              kf.rightAngleDeg,
              kf.rightDx,
              kf.rightDy,
              isChubbyWaddle ? 0.06 : 0.06,
              isChubbyWaddle ? 'none' : 'right'
            );

          if (kf.frontLeg === 'left') {
            drawRight();
            drawLeft();
          } else {
            drawLeft();
            drawRight();
          }

          // LAYER 3: Intact upper torso + full hanging arms/sleeves/coat/tail overlapping slightly over the hip!
          ctx.save();
          ctx.translate(cx, hipPxY + kf.torsoDy);
          ctx.rotate((kf.torsoTiltDeg * Math.PI) / 180);
          ctx.translate(-cx, -hipPxY);

          ctx.beginPath();
          if (isChubbyWaddle) {
            // Keep the ENTIRE round middle belly unbroken down to the floor while carving only the two outer stubby-paw pockets!
            const pawArchY = box.drawY + Math.min(0.96, hipF + 0.005) * box.drawH;
            const leftPocketInnerX = box.drawX + leftPawRightF * box.drawW;
            const rightPocketInnerX = box.drawX + rightPawLeftF * box.drawW;
            ctx.moveTo(0, 0);
            ctx.lineTo(FRAME_SIZE, 0);
            ctx.lineTo(FRAME_SIZE, botPxY);
            ctx.lineTo(rightPxX, botPxY);
            ctx.lineTo(rightPxX, pawArchY);
            ctx.quadraticCurveTo(
              (rightPxX + rightPocketInnerX) * 0.5,
              pawArchY - 3,
              rightPocketInnerX,
              pawArchY + 2
            );
            ctx.lineTo(rightPocketInnerX, botPxY);
            ctx.lineTo(leftPocketInnerX, botPxY);
            ctx.lineTo(leftPocketInnerX, pawArchY + 2);
            ctx.quadraticCurveTo(
              (leftPxX + leftPocketInnerX) * 0.5,
              pawArchY - 3,
              leftPxX,
              pawArchY
            );
            ctx.lineTo(leftPxX, botPxY);
            ctx.lineTo(0, botPxY);
            ctx.closePath();
          } else {
            // Keep left & right outer columns (hanging hands, sleeves, swords, tails) 100% intact down to armCutY,
            // then stop above the ankles/shoes so flared trousers/boots NEVER leave frozen slivers!
            const hemY = box.drawY + Math.min(0.94, hipF + 0.022) * box.drawH;
            const armCutY = box.drawY + Math.min(0.84, hipF + 0.14) * box.drawH;
            ctx.moveTo(0, 0);
            ctx.lineTo(FRAME_SIZE, 0);
            ctx.lineTo(FRAME_SIZE, armCutY);
            ctx.lineTo(rightPxX, armCutY);
            ctx.lineTo(rightPxX, hemY);
            ctx.quadraticCurveTo(cx, hemY + 3.5, leftPxX, hemY);
            ctx.lineTo(leftPxX, armCutY);
            ctx.lineTo(0, armCutY);
            ctx.closePath();
          }
          ctx.clip();
          ctx.drawImage(img, box.drawX, box.drawY, box.drawW, box.drawH);
          ctx.restore();

          ctx.restore();
          frames.push(canvas.toDataURL('image/png'));
        }
      } else if (style === 'quadruped' && char.quadrupedLegRig) {
        // 8-frame playful 4-paw cat trot with seamless belly bridge + intact body overlay
        const hipF = char.quadrupedLegRig.hipY / 100;
        const legs = char.quadrupedLegRig.legs;
        const cx = box.drawX + box.drawW * 0.5;
        const hipPxY = box.drawY + hipF * box.drawH;
        const minLegX = box.drawX + Math.min(...legs.map((l) => l.leftX)) / 100 * box.drawW;
        const maxLegX = box.drawX + Math.max(...legs.map((l) => l.rightX)) / 100 * box.drawW;

        for (let f = 0; f < WALK_CYCLE_FRAME_COUNT; f++) {
          const theta = (f / WALK_CYCLE_FRAME_COUNT) * Math.PI * 2;
          const bodyBob = -Math.abs(Math.sin(theta)) * 4.0;
          const bodyTilt = Math.cos(theta) * 2.8;
          ctx.clearRect(0, 0, FRAME_SIZE, FRAME_SIZE);

          // Subtle furry belly underlay bridging between the 4 trotting legs -> ZERO white notch on peak bounce
          ctx.save();
          ctx.translate(0, bodyBob * 0.5);
          ctx.beginPath();
          ctx.rect(minLegX, hipPxY - 6, Math.max(8, maxLegX - minLegX), 15);
          ctx.clip();
          ctx.translate(cx, hipPxY);
          ctx.scale(1.0, 1.18);
          ctx.translate(-cx, -hipPxY);
          ctx.drawImage(img, box.drawX, box.drawY, box.drawW, box.drawH);
          ctx.restore();

          // Draw 4 individual paws in diagonal alternating trot with upward fur overlap
          for (const leg of legs) {
            const legTheta = leg.phase === 'a' ? theta : theta + Math.PI;
            const swingAngle = Math.sin(legTheta) * 14;
            const liftY = -Math.max(0, Math.sin(legTheta)) * 5.0;
            const strideX = Math.sin(legTheta) * 2.8;
            drawOverlappingLeg(
              ctx,
              img,
              box,
              leg.leftX / 100,
              leg.rightX / 100,
              hipF,
              swingAngle,
              strideX,
              liftY,
              0.09
            );
          }

          // Intact upper cat body, hollow yellow eyes & curled tail overlapping slightly over leg tops
          ctx.save();
          ctx.translate(cx, hipPxY + bodyBob);
          ctx.rotate((bodyTilt * Math.PI) / 180);
          ctx.translate(-cx, -hipPxY);
          ctx.beginPath();
          ctx.rect(0, 0, FRAME_SIZE, hipPxY + 8);
          ctx.clip();
          ctx.drawImage(img, box.drawX, box.drawY, box.drawW, box.drawH);
          ctx.restore();

          frames.push(canvas.toDataURL('image/png'));
        }
      } else if (style === 'worm') {
        // 8-frame hilarious Larva inchworm crawl accordion frames
        const cx = box.drawX + box.drawW * 0.5;
        const botY = box.drawY + box.drawH;

        for (let f = 0; f < WALK_CYCLE_FRAME_COUNT; f++) {
          const theta = (f / WALK_CYCLE_FRAME_COUNT) * Math.PI * 2;
          const scrunch = (Math.sin(theta) + 1) * 0.5;
          const scaleX = 1.12 - scrunch * 0.24;
          const scaleY = 0.90 + scrunch * 0.18;
          const liftY = -scrunch * 6.0;
          const leanDeg = Math.cos(theta) * 4.2;

          ctx.clearRect(0, 0, FRAME_SIZE, FRAME_SIZE);
          ctx.save();
          ctx.translate(cx, botY + liftY);
          ctx.rotate((leanDeg * Math.PI) / 180);
          ctx.scale(scaleX, scaleY);
          ctx.translate(-cx, -botY);
          ctx.drawImage(img, box.drawX, box.drawY, box.drawW, box.drawH);
          ctx.restore();
          frames.push(canvas.toDataURL('image/png'));
        }
      } else {
        // 'beanHop': 8-frame bouncy squash-and-stretch mochi hop
        const cx = box.drawX + box.drawW * 0.5;
        const botY = box.drawY + box.drawH;

        for (let f = 0; f < WALK_CYCLE_FRAME_COUNT; f++) {
          const theta = (f / WALK_CYCLE_FRAME_COUNT) * Math.PI * 2;
          const absHop = Math.abs(Math.sin(theta));
          const scaleX = 1.09 - absHop * 0.16;
          const scaleY = 0.90 + absHop * 0.18;
          const hopY = -Math.pow(absHop, 0.78) * 12.0;
          const tiltDeg = Math.sin(theta * 0.5) * 4.8;

          ctx.clearRect(0, 0, FRAME_SIZE, FRAME_SIZE);
          ctx.save();
          ctx.translate(cx, botY + hopY);
          ctx.rotate((tiltDeg * Math.PI) / 180);
          ctx.scale(scaleX, scaleY);
          ctx.translate(-cx, -botY);
          ctx.drawImage(img, box.drawX, box.drawY, box.drawW, box.drawH);
          ctx.restore();
          frames.push(canvas.toDataURL('image/png'));
        }
      }

      bakedCycleCache.set(key, frames);
      return frames;
    } catch {
      pendingBakeCache.delete(key);
      return [spriteUrl];
    }
  })();

  pendingBakeCache.set(key, promise);
  return promise;
}
