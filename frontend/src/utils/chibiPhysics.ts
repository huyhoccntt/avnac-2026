import { WORLD_HEIGHT, WORLD_WIDTH, WorldObstacle } from '../types/board';
import { clamp } from './cameraMath';
import { applyDrunkWalkWobble } from './characterBehavior';
import {
  findNearestWalkablePoint,
  INFO_CENTER_OBSTACLES,
  resolveChibiCollision,
} from './worldCollision';

export interface ChibiMotionState {
  x: number;
  y: number;
  facing: 'left' | 'right';
  isMoving: boolean;
}

export interface KeyInputState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}

export const CHIBI_WALK_SPEED = 290; // legacy baseline constant (px/sec)
export const HUMANOID_WALK_SPEED = 175; // Calm, graceful stroll for humanoid characters (world px/sec)
export const CREATURE_WALK_SPEED = 225; // Playful, lively pace for funny small creatures (world px/sec)

const HUMANOID_AVATAR_IDS = new Set([
  'nian',
  'dusk',
  'femme_soul',
  'min',
  'rukia',
  'tieu_dat',
  'main_nu',
  'miku',
]);

export function getCharacterWalkSpeed(avatarId?: string): number {
  if (!avatarId) return HUMANOID_WALK_SPEED;
  return HUMANOID_AVATAR_IDS.has(avatarId) ? HUMANOID_WALK_SPEED : CREATURE_WALK_SPEED;
}

/**
 * Computes a clean semi-circular formation slot behind/beside the teacher so students
 * following the teacher walk naturally like RPG party companions without overlapping
 * or spawning inside solid world objects.
 */
export function computeFollowTarget(
  teacherX: number,
  teacherY: number,
  teacherFacing: 'left' | 'right',
  followerIndex: number,
  totalFollowers: number,
  obstacles: readonly WorldObstacle[] = INFO_CENTER_OBSTACLES
): { x: number; y: number } {
  const safeTotal = Math.max(1, totalFollowers);
  const spreadAngle = Math.min(Math.PI * 0.85, safeTotal * 0.42);
  const baseAngle = teacherFacing === 'right' ? Math.PI : 0; // Stand slightly behind the teacher's back
  const offset =
    safeTotal === 1
      ? 0
      : -spreadAngle / 2 + (spreadAngle * followerIndex) / (safeTotal - 1);
  const angle = baseAngle + offset;
  const radius = 118 + Math.floor(followerIndex / 5) * 64;

  const rawX = clamp(teacherX + Math.cos(angle) * radius, 80, WORLD_WIDTH - 80);
  const rawY = clamp(teacherY + Math.sin(angle) * radius * 0.82 + 24, 80, WORLD_HEIGHT - 80);
  return findNearestWalkablePoint(rawX, rawY, obstacles);
}

/**
 * Steps a chibi avatar using either manual keyboard (WASD/Arrows) or target-seeking walk
 * (click-to-walk, follow-teacher, or drunk staggering wander) while respecting solid world object collisions.
 */
export function stepChibiMotion(
  current: ChibiMotionState,
  keys: KeyInputState,
  walkTarget: { x: number; y: number } | null,
  dtSeconds: number,
  speed = CHIBI_WALK_SPEED,
  obstacles: readonly WorldObstacle[] = INFO_CENTER_OBSTACLES,
  drunkWobble?: { level: number; elapsedSeconds: number }
): { next: ChibiMotionState; arrivedAtTarget: boolean; collided?: boolean } {
  const dt = Math.max(0.001, Math.min(dtSeconds, 0.08));

  const kx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const ky = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);

  if (kx !== 0 || ky !== 0) {
    const mag = Math.hypot(kx, ky);
    let nx = (kx / mag) * speed * dt;
    let ny = (ky / mag) * speed * dt;
    if (drunkWobble && drunkWobble.level >= 3) {
      const wobbled = applyDrunkWalkWobble(nx, ny, drunkWobble.elapsedSeconds, drunkWobble.level);
      nx = wobbled.vx;
      ny = wobbled.vy;
    }
    const resolved = resolveChibiCollision(
      current.x,
      current.y,
      current.x + nx,
      current.y + ny,
      obstacles
    );
    const actuallyMoved = Math.hypot(resolved.x - current.x, resolved.y - current.y) > 0.05;
    return {
      next: {
        x: resolved.x,
        y: resolved.y,
        facing: kx < 0 ? 'left' : kx > 0 ? 'right' : current.facing,
        isMoving: actuallyMoved,
      },
      arrivedAtTarget: true, // Manual input cancels automatic walk target
      collided: resolved.collided,
    };
  }

  if (walkTarget) {
    const safeTarget = findNearestWalkablePoint(walkTarget.x, walkTarget.y, obstacles);
    const dx = safeTarget.x - current.x;
    const dy = safeTarget.y - current.y;
    const dist = Math.hypot(dx, dy);

    if (dist <= 10) {
      const resolved = resolveChibiCollision(
        current.x,
        current.y,
        safeTarget.x,
        safeTarget.y,
        obstacles
      );
      return {
        next: {
          ...current,
          x: resolved.x,
          y: resolved.y,
          isMoving: false,
        },
        arrivedAtTarget: true,
        collided: resolved.collided,
      };
    }

    // Smooth deceleration on final approach
    const approachSpeed = dist < 70 ? speed * (0.45 + (dist / 70) * 0.55) : speed;
    const stepDist = Math.min(dist, approachSpeed * dt);
    let vx = (dx / dist) * stepDist;
    let vy = (dy / dist) * stepDist;
    if (drunkWobble && drunkWobble.level >= 3) {
      const wobbled = applyDrunkWalkWobble(vx, vy, drunkWobble.elapsedSeconds, drunkWobble.level);
      vx = wobbled.vx;
      vy = wobbled.vy;
    }

    const resolved = resolveChibiCollision(
      current.x,
      current.y,
      current.x + vx,
      current.y + vy,
      obstacles
    );
    const movedDist = Math.hypot(resolved.x - current.x, resolved.y - current.y);
    const stuckAgainstObstacle = resolved.collided && movedDist < 0.25;

    return {
      next: {
        x: resolved.x,
        y: resolved.y,
        facing: Math.abs(dx) > 2 ? (dx < 0 ? 'left' : 'right') : current.facing,
        isMoving: !stuckAgainstObstacle,
      },
      arrivedAtTarget: stuckAgainstObstacle,
      collided: resolved.collided,
    };
  }

  return {
    next: {
      ...current,
      isMoving: false,
    },
    arrivedAtTarget: false,
    collided: false,
  };
}
