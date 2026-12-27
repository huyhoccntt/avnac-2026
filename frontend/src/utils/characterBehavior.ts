import { IdleAnimationKind, WorldObstacle } from '../types/board';
import { findNearestWalkablePoint, INFO_CENTER_OBSTACLES } from './worldCollision';

export type DrunkLevel = 0 | 1 | 2 | 3;

export interface FemmeSoulDrunkState {
  idleSeconds: number;
  drunkLevel: DrunkLevel;
  isDrunk: boolean;
  recommendedIdle: IdleAnimationKind;
  autoWanderTimer: number;
  wanderStepIndex: number;
}

export const FEMME_SOUL_ID = 'femme_soul';

/** Idle-time escalation thresholds (seconds) before Femme Soul sips, gets tipsy, then gets drunk & staggers. */
export const FEMME_SOUL_SIP_THRESHOLD_S = 4.5;
export const FEMME_SOUL_TIPSY_THRESHOLD_S = 9.5;
export const FEMME_SOUL_DRUNK_THRESHOLD_S = 14.5;
export const FEMME_SOUL_WANDER_INTERVAL_S = 3.2;

export function isFemmeSoulCharacter(avatarId: string | undefined): boolean {
  return avatarId === FEMME_SOUL_ID;
}

export function createInitialFemmeSoulState(): FemmeSoulDrunkState {
  return {
    idleSeconds: 0,
    drunkLevel: 0,
    isDrunk: false,
    recommendedIdle: 'calmBreathe',
    autoWanderTimer: 0,
    wanderStepIndex: 0,
  };
}

export function getDrunkLevelForIdleVariant(variant: IdleAnimationKind): DrunkLevel {
  if (variant === 'drunkStagger') return 3;
  if (variant === 'tipsySway') return 2;
  if (variant === 'sipDrink') return 1;
  return 0;
}

/**
 * Pure state machine for Femme Soul's drinking-game idle behavior:
 * - Standing idle accumulates idleSeconds -> sips wine (4.5s) -> tipsy sway (9.5s) -> fully drunk (14.5s).
 * - Once drunk (drunkLevel === 3), she stays drunk while staggering and periodically triggers wobbly autonomous wanders.
 * - Walking manually while sober resets idle timer; walking while drunk keeps her dizzy until she sobers up or switches pose.
 */
export function advanceFemmeSoulDrunkState(
  prev: FemmeSoulDrunkState,
  dtSeconds: number,
  options: {
    isMovingManually: boolean;
    isAutoWandering: boolean;
    manualPoseLocked: boolean;
  }
): { next: FemmeSoulDrunkState; shouldStartWander: boolean } {
  const dt = Math.max(0, Math.min(dtSeconds, 0.25));

  // If moving manually while NOT yet drunk, reset idle accumulation cleanly
  if (options.isMovingManually && prev.drunkLevel < 3) {
    return {
      next: {
        ...prev,
        idleSeconds: 0,
        drunkLevel: 0,
        isDrunk: false,
        recommendedIdle: 'calmBreathe',
        autoWanderTimer: 0,
      },
      shouldStartWander: false,
    };
  }

  // If currently wandering drunkenly, hold drunk state and wait for arrival before queuing next stagger
  if (options.isAutoWandering) {
    return {
      next: {
        ...prev,
        drunkLevel: 3,
        isDrunk: true,
        recommendedIdle: 'drunkStagger',
        autoWanderTimer: 0,
      },
      shouldStartWander: false,
    };
  }

  // If moving manually while already drunk, stay drunk so she walks wobblily
  if (options.isMovingManually && prev.drunkLevel >= 3) {
    return {
      next: {
        ...prev,
        drunkLevel: 3,
        isDrunk: true,
        recommendedIdle: 'drunkStagger',
        autoWanderTimer: 0,
      },
      shouldStartWander: false,
    };
  }

  // Standing still: accumulate idle time (unless user locked a non-drinking manual pose)
  const idleSeconds = options.manualPoseLocked
    ? prev.idleSeconds
    : prev.idleSeconds + dt;

  let drunkLevel: DrunkLevel = prev.drunkLevel;
  let recommendedIdle: IdleAnimationKind = prev.recommendedIdle;

  if (!options.manualPoseLocked) {
    if (idleSeconds >= FEMME_SOUL_DRUNK_THRESHOLD_S || prev.drunkLevel === 3) {
      drunkLevel = 3;
      recommendedIdle = 'drunkStagger';
    } else if (idleSeconds >= FEMME_SOUL_TIPSY_THRESHOLD_S) {
      drunkLevel = 2;
      recommendedIdle = 'tipsySway';
    } else if (idleSeconds >= FEMME_SOUL_SIP_THRESHOLD_S) {
      drunkLevel = 1;
      recommendedIdle = 'sipDrink';
    } else {
      drunkLevel = 0;
      recommendedIdle = 'calmBreathe';
    }
  }

  const isDrunk = drunkLevel >= 3;
  let autoWanderTimer = prev.autoWanderTimer;
  let wanderStepIndex = prev.wanderStepIndex;
  let shouldStartWander = false;

  if (isDrunk) {
    autoWanderTimer += dt;
    if (autoWanderTimer >= FEMME_SOUL_WANDER_INTERVAL_S) {
      autoWanderTimer = 0;
      wanderStepIndex += 1;
      shouldStartWander = true;
    }
  } else {
    autoWanderTimer = 0;
  }

  return {
    next: {
      idleSeconds,
      drunkLevel,
      isDrunk,
      recommendedIdle,
      autoWanderTimer,
      wanderStepIndex,
    },
    shouldStartWander,
  };
}

/**
 * Picks a deterministic playful staggering wander destination near Femme Soul's current spot,
 * safely respecting Info Center obstacles and 5000x5000 world bounds.
 */
export function pickDrunkWanderTarget(
  currentX: number,
  currentY: number,
  stepIndex: number,
  obstacles: WorldObstacle[] = INFO_CENTER_OBSTACLES
): { x: number; y: number } {
  const angle = ((stepIndex * 137.5) % 360) * (Math.PI / 180);
  const distance = 95 + ((stepIndex * 31) % 65);
  const rawX = currentX + Math.cos(angle) * distance;
  const rawY = currentY + Math.sin(angle) * distance;
  return findNearestWalkablePoint(rawX, rawY, obstacles);
}

/**
 * Applies a sinusoidal perpendicular weave & staggered cadence to a velocity vector
 * when Femme Soul is drunk (drunkLevel >= 3), producing an authentic tipsy staggering walk.
 */
export function applyDrunkWalkWobble(
  vx: number,
  vy: number,
  elapsedSeconds: number,
  drunkLevel: number
): { vx: number; vy: number } {
  const speed = Math.hypot(vx, vy);
  if (drunkLevel < 3 || speed < 0.0001) {
    return { vx, vy };
  }

  const dirX = vx / speed;
  const dirY = vy / speed;
  // Perpendicular vector
  const perpX = -dirY;
  const perpY = dirX;

  const swayWave = Math.sin(elapsedSeconds * 5.4) * 0.44;
  const paceFactor = 0.78 + Math.sin(elapsedSeconds * 2.7) * 0.14;

  return {
    vx: (dirX + perpX * swayWave) * speed * paceFactor,
    vy: (dirY + perpY * swayWave) * speed * paceFactor,
  };
}
