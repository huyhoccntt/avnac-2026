import type {
  PositionPacket,
  WorldObstacle,
  WorldPositionEntry,
  WorldPositionsPacket,
} from '../types/board.ts';
import {
  findNearestWalkablePoint,
  INFO_CENTER_OBSTACLES,
  isCoordinateWalkable,
  resolveChibiCollision,
} from './worldCollision.ts';

/**
 * Server broadcast cadence (20Hz = 50ms per tick) for batched MMORPG X:Y position packets.
 */
export const SERVER_POSITION_TICK_MS = 50;

/**
 * Client X:Y packet emit interval (20Hz = 50ms) when moving.
 */
export const CLIENT_POSITION_EMIT_MS = 50;

/**
 * Maximum single-packet displacement allowed for normal walking before server clamps it
 * (generous enough for transient packet coalescing / jitter while preventing wall-tunneling).
 */
export const MAX_WALK_STEP_PER_PACKET = 180;

export function encodePositionPacket(
  x: number,
  y: number,
  facing: 'left' | 'right',
  isMoving: boolean,
  seq: number,
  teleport = false
): PositionPacket {
  const pkt: PositionPacket = {
    x: Math.round(x),
    y: Math.round(y),
    f: facing === 'left' ? 'L' : 'R',
    m: isMoving ? 1 : 0,
    seq,
  };
  if (teleport) {
    pkt.tp = 1;
  }
  return pkt;
}

export function decodeFacing(f: 'L' | 'R' | undefined, fallback: 'left' | 'right' = 'right'): 'left' | 'right' {
  if (f === 'L') return 'left';
  if (f === 'R') return 'right';
  return fallback;
}

export interface ServerPositionValidationResult {
  x: number;
  y: number;
  facing: 'left' | 'right';
  isMoving: boolean;
  seq: number;
  corrected: boolean;
  blocked: boolean;
}

/**
 * Server-authoritative coordinate validation for incoming X:Y PositionPacket.
 * - Rejects NaN / out-of-bounds values
 * - Subdivides movement segment to prevent tunneling through thin 2.5D colliders
 * - Resolves collisions against the shared 2.5D obstacle map (INFO_CENTER_OBSTACLES)
 * - Returns whether the client needs a `pos:correct` reconciliation packet.
 */
export function validateServerPositionPacket(
  prev: { x: number; y: number; facing: 'left' | 'right' },
  packet: Partial<PositionPacket>,
  obstacles: readonly WorldObstacle[] = INFO_CENTER_OBSTACLES
): ServerPositionValidationResult {
  const rawX = typeof packet.x === 'number' && Number.isFinite(packet.x) ? packet.x : prev.x;
  const rawY = typeof packet.y === 'number' && Number.isFinite(packet.y) ? packet.y : prev.y;
  const facing = decodeFacing(packet.f, prev.facing);
  const seq = typeof packet.seq === 'number' && Number.isFinite(packet.seq) ? Math.floor(packet.seq) : 0;
  const isTeleport = packet.tp === 1;

  if (isTeleport) {
    const safe = findNearestWalkablePoint(rawX, rawY, obstacles);
    const blocked = !isCoordinateWalkable(rawX, rawY, obstacles);
    const rx = Math.round(safe.x);
    const ry = Math.round(safe.y);
    return {
      x: rx,
      y: ry,
      facing,
      isMoving: false,
      seq,
      corrected: Math.hypot(rx - rawX, ry - rawY) > 4,
      blocked,
    };
  }

  // Anti-tunneling / speed sanity clamp
  let targetX = rawX;
  let targetY = rawY;
  const dx = targetX - prev.x;
  const dy = targetY - prev.y;
  const dist = Math.hypot(dx, dy);

  if (dist > MAX_WALK_STEP_PER_PACKET) {
    const scale = MAX_WALK_STEP_PER_PACKET / dist;
    targetX = prev.x + dx * scale;
    targetY = prev.y + dy * scale;
  }

  // Swept sub-stepping along the segment so a single packet cannot jump across a solid plinth
  const steps = Math.max(1, Math.ceil(Math.hypot(targetX - prev.x, targetY - prev.y) / 22));
  let curX = prev.x;
  let curY = prev.y;
  let anyBlocked = false;

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const stepX = prev.x + (targetX - prev.x) * t;
    const stepY = prev.y + (targetY - prev.y) * t;
    const resolved = resolveChibiCollision(curX, curY, stepX, stepY, obstacles);
    curX = resolved.x;
    curY = resolved.y;
    if (resolved.collided) {
      anyBlocked = true;
    }
  }

  const finalX = Math.round(curX);
  const finalY = Math.round(curY);
  const discrepancy = Math.hypot(finalX - rawX, finalY - rawY);
  const movedFromPrev = Math.hypot(finalX - prev.x, finalY - prev.y) > 0.5;
  const requestedMoving = packet.m === 1;

  return {
    x: finalX,
    y: finalY,
    facing,
    isMoving: requestedMoving && (movedFromPrev || !anyBlocked),
    seq,
    corrected: discrepancy > 6,
    blocked: anyBlocked || !isCoordinateWalkable(rawX, rawY, obstacles),
  };
}

/**
 * Builds a compact room-wide position tick packet containing ONLY players who moved.
 */
export function buildWorldPositionsPacket(
  entries: WorldPositionEntry[],
  nowMs = Date.now()
): WorldPositionsPacket {
  return {
    t: nowMs,
    p: entries,
  };
}

export interface RemoteActorInterpolationState {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  facing: 'left' | 'right';
  isMoving: boolean;
  serverMoving: boolean;
}

/**
 * Smooth 60fps exponential interpolation for remote MMORPG characters toward their latest
 * server-authoritative X:Y coordinate packet. Eliminates 20Hz stutter without overshoot.
 */
export function stepRemoteActorInterpolation(
  actor: RemoteActorInterpolationState,
  dtSeconds: number,
  responsiveness = 15
): boolean {
  const dt = Math.max(0.001, Math.min(dtSeconds, 0.08));
  const dx = actor.targetX - actor.x;
  const dy = actor.targetY - actor.y;
  const dist = Math.hypot(dx, dy);

  // Snap immediately on large teleports (e.g., Teacher summon)
  if (dist > 420) {
    actor.x = actor.targetX;
    actor.y = actor.targetY;
    actor.isMoving = false;
    return true;
  }

  if (dist <= 0.65) {
    const changed = actor.x !== actor.targetX || actor.y !== actor.targetY || actor.isMoving !== actor.serverMoving;
    actor.x = actor.targetX;
    actor.y = actor.targetY;
    actor.isMoving = actor.serverMoving && dist > 0.15;
    return changed;
  }

  const alpha = 1 - Math.exp(-responsiveness * dt);
  actor.x += dx * alpha;
  actor.y += dy * alpha;
  if (Math.abs(dx) > 1.2) {
    actor.facing = dx < 0 ? 'left' : 'right';
  }
  actor.isMoving = true;
  return true;
}
