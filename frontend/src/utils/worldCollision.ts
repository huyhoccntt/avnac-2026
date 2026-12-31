import {
  WORLD_CENTER_X,
  WORLD_CENTER_Y,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../types/board.ts';
import type { WorldObstacle } from '../types/board.ts';
import { clamp } from './cameraMath.ts';

/**
 * Character footprint collision radius in world pixels (sized cleanly for 2.5D plaza corridors).
 */
export const CHIBI_COLLISION_RADIUS = 24;

/**
 * Tile grid pitch in world pixels (matches the 64px architectural floor grid for TS Online-style X:Y tile mapping).
 */
export const WORLD_TILE_SIZE = 64;

/**
 * Boundary warning margin (world px from any edge of the 5000x5000 map)
 * where the Glitch Fog-of-War signal interference starts ramping up.
 */
export const GLITCH_BOUNDARY_MARGIN = 260;

/**
 * Computes deterministic 2.5D MMORPG Y-sorting z-index (Painter's Algorithm).
 * Entities with smaller ground-contact footY render behind entities with larger footY,
 * allowing characters to walk behind tall 2.5D billboards and stand in front of their plinths.
 */
export function computeDepthZIndex(footY: number): number {
  return 100 + Math.round(clamp(footY, 0, WORLD_HEIGHT) / 2);
}

/**
 * Converts continuous world coordinates into discrete grid tile coordinates.
 */
export function worldToTileCoord(x: number, y: number): { tx: number; ty: number } {
  return {
    tx: Math.floor(clamp(x, 0, WORLD_WIDTH - 1) / WORLD_TILE_SIZE),
    ty: Math.floor(clamp(y, 0, WORLD_HEIGHT - 1) / WORLD_TILE_SIZE),
  };
}

/**
 * Built-in solid 2.5D ground-contact footprints in the Info Center plaza.
 * Notice how each collider represents the physical ground plinth / pillar base (NOT the upper floating roof),
 * so players:
 *  - CANNOT walk into solid plinth/pillar coordinates (server + client blocked)
 *  - CAN walk in front of the plaza (rendered in front via Y-sorting)
 *  - CAN walk behind the 2.5D billboards (naturally occluded behind the elevated roof/panel via Y-sorting)
 *  - CAN walk cleanly through the open central passage between the Main Billboard and Today Tips Kiosk.
 */
export const INFO_CENTER_OBSTACLES: WorldObstacle[] = [
  {
    id: 'info-center-main-board',
    label: 'Info Center Billboard',
    kind: 'billboard',
    x: WORLD_CENTER_X - 450, // 2050..2590 (contains WORLD_CENTER_X = 2500)
    y: WORLD_CENTER_Y - 134, // 2366..2452 ground plinth footprint
    width: 540,
    height: 86,
    footY: WORLD_CENTER_Y - 48, // 2452
  },
  {
    id: 'info-center-tips-kiosk',
    label: 'Today Tips Kiosk',
    kind: 'kiosk',
    x: WORLD_CENTER_X + 174, // 2674..2950 (84px walkable central corridor at 2590..2674)
    y: WORLD_CENTER_Y - 134, // 2366..2452 ground plinth footprint
    width: 276,
    height: 86,
    footY: WORLD_CENTER_Y - 48, // 2452
  },
  {
    id: 'plaza-pylon-west',
    label: 'Trụ định vị Tây',
    kind: 'pylon',
    x: WORLD_CENTER_X - 548, // 1952..2000
    y: WORLD_CENTER_Y - 20, // 2480..2522
    width: 48,
    height: 42,
    footY: WORLD_CENTER_Y + 22, // 2522
  },
  {
    id: 'plaza-pylon-east',
    label: 'Trụ định vị Đông',
    kind: 'pylon',
    x: WORLD_CENTER_X + 500, // 3000..3048
    y: WORLD_CENTER_Y - 20, // 2480..2522
    width: 48,
    height: 42,
    footY: WORLD_CENTER_Y + 22, // 2522
  },
];

export const INFO_CENTER_AFK_ZONE = {
  x: WORLD_CENTER_X - 620,
  y: WORLD_CENTER_Y - 220,
  width: 1240,
  height: 460,
} as const;

export function isInsideInfoCenterAfkZone(x: number, y: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return true;
  return (
    x >= INFO_CENTER_AFK_ZONE.x &&
    x <= INFO_CENTER_AFK_ZONE.x + INFO_CENTER_AFK_ZONE.width &&
    y >= INFO_CENTER_AFK_ZONE.y &&
    y <= INFO_CENTER_AFK_ZONE.y + INFO_CENTER_AFK_ZONE.height
  );
}

/**
 * Checks whether a circular character footprint intersects an AABB obstacle.
 */
export function isPointInsideObstacle(
  x: number,
  y: number,
  obstacle: WorldObstacle,
  radius = CHIBI_COLLISION_RADIUS
): boolean {
  const nearestX = clamp(x, obstacle.x, obstacle.x + obstacle.width);
  const nearestY = clamp(y, obstacle.y, obstacle.y + obstacle.height);
  const dx = x - nearestX;
  const dy = y - nearestY;
  return dx * dx + dy * dy < radius * radius;
}

/**
 * Returns true if world coordinate (x, y) is inside the valid 5000x5000 playable area
 * and does NOT collide with any solid blocked obstacle footprint.
 */
export function isCoordinateWalkable(
  x: number,
  y: number,
  obstacles: readonly WorldObstacle[] = INFO_CENTER_OBSTACLES,
  radius = CHIBI_COLLISION_RADIUS
): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (x < 60 || x > WORLD_WIDTH - 60 || y < 60 || y > WORLD_HEIGHT - 60) return false;
  return !obstacles.some((obs) => isPointInsideObstacle(x, y, obs, radius));
}

/**
 * Pushes a point outside any overlapping solid obstacle to the nearest valid perimeter edge.
 */
export function findNearestWalkablePoint(
  x: number,
  y: number,
  obstacles: readonly WorldObstacle[] = INFO_CENTER_OBSTACLES,
  radius = CHIBI_COLLISION_RADIUS
): { x: number; y: number } {
  let px = clamp(x, 60, WORLD_WIDTH - 60);
  let py = clamp(y, 60, WORLD_HEIGHT - 60);

  // Two passes ensure corner-adjacent obstacles don't push into a neighbor
  for (let pass = 0; pass < 2; pass++) {
    let adjusted = false;
    for (const obs of obstacles) {
      if (!isPointInsideObstacle(px, py, obs, radius)) continue;

      const leftEdge = obs.x - radius - 2;
      const rightEdge = obs.x + obs.width + radius + 2;
      const topEdge = obs.y - radius - 2;
      const bottomEdge = obs.y + obs.height + radius + 2;

      const candidates = [
        { x: leftEdge, y: py, d: Math.abs(px - leftEdge) },
        { x: rightEdge, y: py, d: Math.abs(rightEdge - px) },
        { x: px, y: topEdge, d: Math.abs(py - topEdge) },
        { x: px, y: bottomEdge, d: Math.abs(bottomEdge - py) },
      ].sort((a, b) => a.d - b.d);

      px = clamp(candidates[0].x, 60, WORLD_WIDTH - 60);
      py = clamp(candidates[0].y, 60, WORLD_HEIGHT - 60);
      adjusted = true;
    }
    if (!adjusted) break;
  }

  return { x: px, y: py };
}

/**
 * Resolves movement from (prevX, prevY) -> (nextX, nextY) against solid world obstacles
 * using axis-separated sliding so characters glide smoothly along billboard/object edges
 * instead of entering them or getting snagged diagonally.
 */
export function resolveChibiCollision(
  prevX: number,
  prevY: number,
  nextX: number,
  nextY: number,
  obstacles: readonly WorldObstacle[] = INFO_CENTER_OBSTACLES,
  radius = CHIBI_COLLISION_RADIUS
): { x: number; y: number; collided: boolean } {
  const clampedNextX = clamp(nextX, 60, WORLD_WIDTH - 60);
  const clampedNextY = clamp(nextY, 60, WORLD_HEIGHT - 60);

  const hitsAny = (tx: number, ty: number) =>
    obstacles.some((obs) => isPointInsideObstacle(tx, ty, obs, radius));

  if (!hitsAny(clampedNextX, clampedNextY)) {
    return { x: clampedNextX, y: clampedNextY, collided: false };
  }

  // Try sliding along X only
  const xClear = !hitsAny(clampedNextX, prevY);
  // Try sliding along Y only
  const yClear = !hitsAny(prevX, clampedNextY);

  if (xClear && !yClear) {
    return { x: clampedNextX, y: prevY, collided: true };
  }
  if (yClear && !xClear) {
    return { x: prevX, y: clampedNextY, collided: true };
  }
  if (xClear && yClear) {
    // Pick the axis with greater intended travel
    if (Math.abs(clampedNextX - prevX) >= Math.abs(clampedNextY - prevY)) {
      return { x: clampedNextX, y: prevY, collided: true };
    }
    return { x: prevX, y: clampedNextY, collided: true };
  }

  // If prev position itself was somehow inside an obstacle, push cleanly out
  if (hitsAny(prevX, prevY)) {
    const escaped = findNearestWalkablePoint(prevX, prevY, obstacles, radius);
    return { x: escaped.x, y: escaped.y, collided: true };
  }

  return { x: prevX, y: prevY, collided: true };
}

/**
 * Computes Glitch Fog-of-War intensity (0..1) as a character or camera approaches
 * the 5000x5000 boundary limit. Returns 0 in safe central areas and ramps smoothly to 1 at the edge.
 */
export function computeBoundaryGlitchIntensity(
  x: number,
  y: number,
  worldWidth = WORLD_WIDTH,
  worldHeight = WORLD_HEIGHT,
  margin = GLITCH_BOUNDARY_MARGIN
): number {
  const distLeft = Math.max(0, x);
  const distRight = Math.max(0, worldWidth - x);
  const distTop = Math.max(0, y);
  const distBottom = Math.max(0, worldHeight - y);
  const minDist = Math.min(distLeft, distRight, distTop, distBottom);

  if (minDist >= margin) return 0;
  return clamp(1 - minDist / Math.max(1, margin), 0, 1);
}

/**
 * Resolves a character's displayed name: uses the user's custom name when provided,
 * otherwise cleanly falls back to the selected character's default name (e.g., Nian, Dusk, Đậu Nian).
 */
export function resolveCharacterDisplayName(
  customName: string | null | undefined,
  defaultCharacterName: string
): string {
  const trimmed = (customName ?? '').trim();
  if (trimmed.length > 0) {
    return trimmed.slice(0, 24);
  }
  return defaultCharacterName;
}
