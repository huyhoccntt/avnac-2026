import type {
  ClientMoveActionPacket,
  ServerMoveActionPacket,
  WorldObstacle,
} from '../types/board.ts';
import { decodeFacing } from './mmorpgNet.ts';
import {
  findNearestWalkablePoint,
  INFO_CENTER_OBSTACLES,
  isCoordinateWalkable,
  resolveChibiCollision,
} from './worldCollision.ts';

export const CHIBI_WALK_SPEED = 290; // Matches client chibiPhysics walk speed (world px/sec)

export interface ServerActorMotionState {
  id: string;
  x: number;
  y: number;
  facing: 'left' | 'right';
  isMoving: boolean;
  kind: 'idle' | 'walkTo' | 'steer';
  targetX: number | null;
  targetY: number | null;
  vx: number;
  vy: number;
  speed: number;
  lastSeq: number;
  updatedAt: number;
}

export interface ProcessMoveActionResult {
  actor: ServerActorMotionState;
  broadcast: ServerMoveActionPacket;
  correction: { x: number; y: number; seq: number; blocked: boolean } | null;
}

export function createServerActorMotionState(
  id: string,
  x: number,
  y: number,
  facing: 'left' | 'right' = 'right',
  nowMs = Date.now()
): ServerActorMotionState {
  return {
    id,
    x: Math.round(x),
    y: Math.round(y),
    facing,
    isMoving: false,
    kind: 'idle',
    targetX: null,
    targetY: null,
    vx: 0,
    vy: 0,
    speed: CHIBI_WALK_SPEED,
    lastSeq: 0,
    updatedAt: nowMs,
  };
}

function clampUnitAxis(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
  return Math.max(-1, Math.min(1, v));
}

function normalizeDirection(vx: number, vy: number): { vx: number; vy: number; active: boolean } {
  const mag = Math.hypot(vx, vy);
  if (mag < 0.05) return { vx: 0, vy: 0, active: false };
  return { vx: vx / mag, vy: vy / mag, active: true };
}

/**
 * Advances a single server-tracked actor along its active `walkTo` or `steer` movement intent
 * for `dtSeconds`, resolving collisions against the authoritative 2.5D obstacle map.
 */
export function advanceServerActorMotion(
  actor: ServerActorMotionState,
  dtSeconds: number,
  obstacles: readonly WorldObstacle[] = INFO_CENTER_OBSTACLES,
  nowMs = Date.now()
): boolean {
  if (actor.kind === 'idle') return false;
  const dt = Math.max(0.001, Math.min(dtSeconds, 0.25));
  const stepDist = actor.speed * dt;

  let desiredX = actor.x;
  let desiredY = actor.y;
  let arrived = false;

  if (actor.kind === 'walkTo' && actor.targetX !== null && actor.targetY !== null) {
    const dx = actor.targetX - actor.x;
    const dy = actor.targetY - actor.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= Math.max(4, stepDist)) {
      desiredX = actor.targetX;
      desiredY = actor.targetY;
      arrived = true;
    } else {
      desiredX = actor.x + (dx / dist) * stepDist;
      desiredY = actor.y + (dy / dist) * stepDist;
      if (Math.abs(dx) > 1.5) {
        actor.facing = dx < 0 ? 'left' : 'right';
      }
    }
  } else if (actor.kind === 'steer') {
    if (Math.hypot(actor.vx, actor.vy) < 0.05) {
      actor.kind = 'idle';
      actor.isMoving = false;
      actor.updatedAt = nowMs;
      return true;
    }
    desiredX = actor.x + actor.vx * stepDist;
    desiredY = actor.y + actor.vy * stepDist;
    if (Math.abs(actor.vx) > 0.05) {
      actor.facing = actor.vx < 0 ? 'left' : 'right';
    }
  }

  // Sub-step long server frames so characters never tunnel through thin 2.5D plinths
  const segLen = Math.hypot(desiredX - actor.x, desiredY - actor.y);
  const subSteps = Math.max(1, Math.ceil(segLen / 22));
  let curX = actor.x;
  let curY = actor.y;
  let collided = false;
  for (let i = 1; i <= subSteps; i++) {
    const t = i / subSteps;
    const res = resolveChibiCollision(
      curX,
      curY,
      actor.x + (desiredX - actor.x) * t,
      actor.y + (desiredY - actor.y) * t,
      obstacles
    );
    curX = res.x;
    curY = res.y;
    if (res.collided) collided = true;
  }

  const movedDist = Math.hypot(curX - actor.x, curY - actor.y);
  actor.x = curX;
  actor.y = curY;
  actor.updatedAt = nowMs;

  if (arrived || (actor.kind === 'walkTo' && collided && movedDist < 0.4)) {
    actor.kind = 'idle';
    actor.isMoving = false;
    actor.targetX = null;
    actor.targetY = null;
    actor.vx = 0;
    actor.vy = 0;
    return true;
  }

  actor.isMoving = movedDist > 0.1 || actor.kind === 'steer';
  return movedDist > 0.05;
}

/**
 * Authoritative Server Coordinate Processor:
 * Accepts a compact ClientMoveActionPacket (`walkTo`, `steer`, `stop`, `teleport`),
 * catches up the actor's server simulation to `nowMs`, validates walkability/bounds,
 * updates authoritative server coordinates, and produces a single compact broadcast action
 * for other clients to replay locally at 60fps with full walking animations.
 */
export function processClientMoveAction(
  prev: ServerActorMotionState,
  packet: Partial<ClientMoveActionPacket>,
  obstacles: readonly WorldObstacle[] = INFO_CENTER_OBSTACLES,
  nowMs = Date.now()
): ProcessMoveActionResult {
  const actor: ServerActorMotionState = { ...prev };
  const elapsedSec = Math.max(0, Math.min((nowMs - actor.updatedAt) / 1000, 0.5));
  if (elapsedSec > 0.005 && actor.kind !== 'idle') {
    advanceServerActorMotion(actor, elapsedSec, obstacles, nowMs);
  }

  const seq =
    typeof packet.seq === 'number' && Number.isFinite(packet.seq)
      ? Math.max(actor.lastSeq, Math.floor(packet.seq))
      : actor.lastSeq + 1;
  actor.lastSeq = seq;
  actor.updatedAt = nowMs;

  const rawX = typeof packet.x === 'number' && Number.isFinite(packet.x) ? packet.x : actor.x;
  const rawY = typeof packet.y === 'number' && Number.isFinite(packet.y) ? packet.y : actor.y;
  const kind = packet.kind;

  if (kind === 'teleport') {
    const safe = findNearestWalkablePoint(rawX, rawY, obstacles);
    const blocked = !isCoordinateWalkable(rawX, rawY, obstacles);
    actor.x = Math.round(safe.x);
    actor.y = Math.round(safe.y);
    actor.facing = decodeFacing(packet.f, actor.facing);
    actor.kind = 'idle';
    actor.isMoving = false;
    actor.targetX = null;
    actor.targetY = null;
    actor.vx = 0;
    actor.vy = 0;

    return {
      actor,
      broadcast: {
        id: actor.id,
        kind: 'teleport',
        x: actor.x,
        y: actor.y,
        f: actor.facing === 'left' ? 'L' : 'R',
        speed: actor.speed,
        seq,
        t: nowMs,
      },
      correction:
        Math.hypot(actor.x - rawX, actor.y - rawY) > 6
          ? { x: actor.x, y: actor.y, seq, blocked }
          : null,
    };
  }

  if (kind === 'walkTo') {
    const safeDest = findNearestWalkablePoint(rawX, rawY, obstacles);
    const blocked = !isCoordinateWalkable(rawX, rawY, obstacles);
    const tx = Math.round(safeDest.x);
    const ty = Math.round(safeDest.y);
    const dx = tx - actor.x;
    const dy = ty - actor.y;
    const dist = Math.hypot(dx, dy);

    if (Math.abs(dx) > 1.5) {
      actor.facing = dx < 0 ? 'left' : 'right';
    } else if (packet.f) {
      actor.facing = decodeFacing(packet.f, actor.facing);
    }

    if (dist <= 3) {
      actor.x = tx;
      actor.y = ty;
      actor.kind = 'idle';
      actor.isMoving = false;
      actor.targetX = null;
      actor.targetY = null;
      actor.vx = 0;
      actor.vy = 0;
      return {
        actor,
        broadcast: {
          id: actor.id,
          kind: 'stop',
          x: Math.round(actor.x),
          y: Math.round(actor.y),
          f: actor.facing === 'left' ? 'L' : 'R',
          speed: actor.speed,
          seq,
          t: nowMs,
        },
        correction: null,
      };
    }

    actor.kind = 'walkTo';
    actor.isMoving = true;
    actor.targetX = tx;
    actor.targetY = ty;
    actor.vx = 0;
    actor.vy = 0;

    return {
      actor,
      broadcast: {
        id: actor.id,
        kind: 'walkTo',
        x: Math.round(actor.x),
        y: Math.round(actor.y),
        tx,
        ty,
        f: actor.facing === 'left' ? 'L' : 'R',
        speed: actor.speed,
        seq,
        t: nowMs,
      },
      correction: blocked ? { x: tx, y: ty, seq, blocked: true } : null,
    };
  }

  if (kind === 'steer') {
    const dir = normalizeDirection(clampUnitAxis(packet.vx), clampUnitAxis(packet.vy));

    // Gently reconcile actor position toward client's reported X:Y if within anti-cheat tolerance
    const drift = Math.hypot(rawX - actor.x, rawY - actor.y);
    let correction: ProcessMoveActionResult['correction'] = null;
    if (drift > 2 && drift <= 240 && isCoordinateWalkable(rawX, rawY, obstacles)) {
      actor.x = rawX;
      actor.y = rawY;
    } else if (drift > 240) {
      correction = {
        x: Math.round(actor.x),
        y: Math.round(actor.y),
        seq,
        blocked: !isCoordinateWalkable(rawX, rawY, obstacles),
      };
    }

    if (!dir.active) {
      actor.kind = 'idle';
      actor.isMoving = false;
      actor.vx = 0;
      actor.vy = 0;
      actor.targetX = null;
      actor.targetY = null;
      actor.facing = decodeFacing(packet.f, actor.facing);
      return {
        actor,
        broadcast: {
          id: actor.id,
          kind: 'stop',
          x: Math.round(actor.x),
          y: Math.round(actor.y),
          f: actor.facing === 'left' ? 'L' : 'R',
          speed: actor.speed,
          seq,
          t: nowMs,
        },
        correction,
      };
    }

    actor.kind = 'steer';
    actor.isMoving = true;
    actor.vx = Math.round(dir.vx * 1000) / 1000;
    actor.vy = Math.round(dir.vy * 1000) / 1000;
    actor.targetX = null;
    actor.targetY = null;
    if (Math.abs(dir.vx) > 0.05) {
      actor.facing = dir.vx < 0 ? 'left' : 'right';
    } else {
      actor.facing = decodeFacing(packet.f, actor.facing);
    }

    return {
      actor,
      broadcast: {
        id: actor.id,
        kind: 'steer',
        x: Math.round(actor.x),
        y: Math.round(actor.y),
        vx: actor.vx,
        vy: actor.vy,
        f: actor.facing === 'left' ? 'L' : 'R',
        speed: actor.speed,
        seq,
        t: nowMs,
      },
      correction,
    };
  }

  // Default: 'stop'
  const drift = Math.hypot(rawX - actor.x, rawY - actor.y);
  let correction: ProcessMoveActionResult['correction'] = null;
  if (drift <= 260) {
    const safeStop = findNearestWalkablePoint(rawX, rawY, obstacles);
    actor.x = Math.round(safeStop.x);
    actor.y = Math.round(safeStop.y);
    if (!isCoordinateWalkable(rawX, rawY, obstacles)) {
      correction = { x: actor.x, y: actor.y, seq, blocked: true };
    }
  } else {
    correction = { x: Math.round(actor.x), y: Math.round(actor.y), seq, blocked: false };
  }

  actor.kind = 'idle';
  actor.isMoving = false;
  actor.targetX = null;
  actor.targetY = null;
  actor.vx = 0;
  actor.vy = 0;
  actor.facing = decodeFacing(packet.f, actor.facing);

  return {
    actor,
    broadcast: {
      id: actor.id,
      kind: 'stop',
      x: Math.round(actor.x),
      y: Math.round(actor.y),
      f: actor.facing === 'left' ? 'L' : 'R',
      speed: actor.speed,
      seq,
      t: nowMs,
    },
    correction,
  };
}

export interface ClientRemoteReplayState {
  x: number;
  y: number;
  facing: 'left' | 'right';
  isMoving: boolean;
  actionKind: 'idle' | 'walkTo' | 'steer';
  targetX: number;
  targetY: number;
  vx: number;
  vy: number;
  speed: number;
}

/**
 * Client-side 60fps walking action playback for remote players.
 * Reconstructs genuine walking motion (with obstacle sliding & walking animation)
 * directly from discrete server movement actions instead of teleporting between frames.
 */
export function stepRemoteActionPlayback(
  actor: ClientRemoteReplayState,
  dtSeconds: number,
  obstacles: readonly WorldObstacle[] = INFO_CENTER_OBSTACLES
): boolean {
  const dt = Math.max(0.001, Math.min(dtSeconds, 0.08));
  const speed = actor.speed > 20 ? actor.speed : CHIBI_WALK_SPEED;

  if (actor.actionKind === 'walkTo') {
    const dx = actor.targetX - actor.x;
    const dy = actor.targetY - actor.y;
    const dist = Math.hypot(dx, dy);

    if (dist <= 2.2) {
      const changed = actor.x !== actor.targetX || actor.y !== actor.targetY || actor.isMoving;
      actor.x = actor.targetX;
      actor.y = actor.targetY;
      actor.actionKind = 'idle';
      actor.isMoving = false;
      return changed;
    }

    const stepDist = Math.min(dist, speed * dt);
    const nextX = actor.x + (dx / dist) * stepDist;
    const nextY = actor.y + (dy / dist) * stepDist;
    const resolved = resolveChibiCollision(actor.x, actor.y, nextX, nextY, obstacles);

    const moved = Math.hypot(resolved.x - actor.x, resolved.y - actor.y);
    actor.x = resolved.x;
    actor.y = resolved.y;
    if (Math.abs(dx) > 1.5) {
      actor.facing = dx < 0 ? 'left' : 'right';
    }

    if (resolved.collided && moved < 0.25) {
      actor.actionKind = 'idle';
      actor.isMoving = false;
      return true;
    }

    actor.isMoving = true;
    return true;
  }

  if (actor.actionKind === 'steer') {
    const mag = Math.hypot(actor.vx, actor.vy);
    if (mag < 0.05) {
      const wasMoving = actor.isMoving;
      actor.actionKind = 'idle';
      actor.isMoving = false;
      return wasMoving;
    }

    // Walk along the active steer vector while gently correcting any residual drift toward anchor target
    const stepDist = speed * dt;
    const desiredX = actor.x + (actor.vx / mag) * stepDist;
    const desiredY = actor.y + (actor.vy / mag) * stepDist;
    const resolved = resolveChibiCollision(actor.x, actor.y, desiredX, desiredY, obstacles);
    actor.x = resolved.x;
    actor.y = resolved.y;
    if (Math.abs(actor.vx) > 0.05) {
      actor.facing = actor.vx < 0 ? 'left' : 'right';
    }
    actor.isMoving = true;
    return true;
  }

  // Idle action: if the final stop coordinate is slightly ahead of rendered position, walk smoothly to it!
  const dx = actor.targetX - actor.x;
  const dy = actor.targetY - actor.y;
  const dist = Math.hypot(dx, dy);

  if (dist > 450) {
    actor.x = actor.targetX;
    actor.y = actor.targetY;
    actor.isMoving = false;
    return true;
  }

  if (dist <= 1.2) {
    const changed = actor.x !== actor.targetX || actor.y !== actor.targetY || actor.isMoving;
    actor.x = actor.targetX;
    actor.y = actor.targetY;
    actor.isMoving = false;
    return changed;
  }

  // Smoothly walk the remaining few pixels to the exact authoritative stop coordinate
  const catchupSpeed = Math.min(speed * 1.35, Math.max(speed * 0.85, dist * 7));
  const stepDist = Math.min(dist, catchupSpeed * dt);
  const nextX = actor.x + (dx / dist) * stepDist;
  const nextY = actor.y + (dy / dist) * stepDist;
  const resolved = resolveChibiCollision(actor.x, actor.y, nextX, nextY, obstacles);
  actor.x = resolved.x;
  actor.y = resolved.y;
  if (Math.abs(dx) > 1.5) {
    actor.facing = dx < 0 ? 'left' : 'right';
  }
  actor.isMoving = true;
  return true;
}
