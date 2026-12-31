import { ANVA_CONFIG } from '../config/anvaConfig.ts';
import type {
  BarrierZoneItem,
  CursorVisibilityMode,
  StrokeItem,
  StrokePoint,
  TextItem,
  ToolMode,
} from '../types/board.ts';

export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

/**
 * Shortest distance squared from point (px, py) to line segment AB.
 */
export function pointToSegmentDistSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.0001) {
    const ox = px - ax;
    const oy = py - ay;
    return ox * ox + oy * oy;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  const ox = px - projX;
  const oy = py - projY;
  return ox * ox + oy * oy;
}

/**
 * Checks if a stroke's polyline intersects a circular eraser brush at (cx, cy) with `radius`.
 * Accounts for segment interpolation (not just vertices) and the stroke's visual half-width.
 */
export function doesStrokeIntersectCircle(
  stroke: Pick<StrokeItem, 'points' | 'baseWidth' | 'tool'>,
  cx: number,
  cy: number,
  radius: number
): boolean {
  const pts = stroke.points;
  if (!pts || pts.length === 0) return false;
  const strokeHalfW =
    stroke.tool === 'highlighter' ? stroke.baseWidth * 1.3 : Math.max(1.5, stroke.baseWidth * 0.55);
  const hitRadius = Math.max(2, radius) + strokeHalfW;
  const hitRadiusSq = hitRadius * hitRadius;

  if (pts.length === 1) {
    const dx = pts[0].x - cx;
    const dy = pts[0].y - cy;
    return dx * dx + dy * dy <= hitRadiusSq;
  }

  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (pointToSegmentDistSq(cx, cy, a.x, a.y, b.x, b.y) <= hitRadiusSq) {
      return true;
    }
  }
  return false;
}

/**
 * Collects all stroke IDs intersecting the eraser brush at (cx, cy, radius)
 * that pass `canErase` permission check and aren't already in `alreadyCollected`.
 */
export function collectErasableStrokeIds(
  strokes: readonly StrokeItem[],
  cx: number,
  cy: number,
  radius: number,
  canErase: (stroke: StrokeItem) => boolean,
  alreadyCollected?: ReadonlySet<string>
): string[] {
  const matched: string[] = [];
  for (const s of strokes) {
    if (alreadyCollected?.has(s.id)) continue;
    if (!canErase(s)) continue;
    if (doesStrokeIntersectCircle(s, cx, cy, radius)) {
      matched.push(s.id);
    }
  }
  return matched;
}

/**
 * Finds all subsequent same-author pixel-eraser strokes whose bounding boxes overlap `targetStroke`.
 * Chronological ordering guarantees that newly drawn strokes over an erased region are never masked
 * by earlier eraser passes, while per-author matching enforces strict author isolation.
 */
export function findOverlappingEraserStrokes(
  targetStroke: StrokeItem,
  targetIndex: number,
  allStrokes: readonly StrokeItem[],
  activeEraserStroke?: StrokeItem | null
): StrokeItem[] {
  if (targetStroke.tool === 'eraser') return [];
  const targetBounds = getStrokeBounds(targetStroke);
  if (!targetBounds) return [];

  const matches: StrokeItem[] = [];
  for (let i = targetIndex + 1; i < allStrokes.length; i++) {
    const candidate = allStrokes[i];
    if (candidate.tool !== 'eraser' || candidate.points.length === 0) continue;
    if (candidate.authorId !== targetStroke.authorId) continue;
    const candidateBounds = getStrokeBounds(candidate);
    if (!candidateBounds) continue;
    if (computeBoundingBoxGap(targetBounds, candidateBounds) === 0) {
      matches.push(candidate);
    }
  }

  if (
    activeEraserStroke &&
    activeEraserStroke.tool === 'eraser' &&
    activeEraserStroke.points.length > 0 &&
    activeEraserStroke.authorId === targetStroke.authorId
  ) {
    const activeBounds = getStrokeBounds(activeEraserStroke);
    if (activeBounds && computeBoundingBoxGap(targetBounds, activeBounds) === 0) {
      matches.push(activeEraserStroke);
    }
  }

  return matches;
}

/**
 * Returns true if a completed pixel-eraser stroke overlaps at least one editable draw stroke,
 * preventing empty background swipes from creating unnecessary strokes.
 */
export function doesEraserOverlapAnyDrawStroke(
  eraserStroke: Pick<StrokeItem, 'points' | 'baseWidth' | 'tool' | 'authorId'>,
  existingStrokes: readonly StrokeItem[],
  canErase: (stroke: StrokeItem) => boolean
): boolean {
  if (eraserStroke.tool !== 'eraser' || eraserStroke.points.length === 0) return false;
  const eraserBounds = getStrokeBounds(eraserStroke);
  if (!eraserBounds) return false;
  const radius = Math.max(1, eraserStroke.baseWidth / 2);

  for (const stroke of existingStrokes) {
    if (stroke.tool === 'eraser' || stroke.points.length === 0) continue;
    if (!canErase(stroke)) continue;
    const strokeBounds = getStrokeBounds(stroke);
    if (!strokeBounds) continue;
    if (computeBoundingBoxGap(eraserBounds, strokeBounds) > 0) continue;
    for (const pt of eraserStroke.points) {
      if (doesStrokeIntersectCircle(stroke, pt.x, pt.y, radius)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Computes the bounding box of a single stroke's points (expanded by half stroke width).
 * Cached in a WeakMap keyed by points reference + length + endpoint coordinates + width/tool
 * so repeated eraser hit-testing and render passes avoid O(N) rescans.
 */
const strokeBoundsCache = new WeakMap<object, { key: string; value: BoundingBox | null }>();

export function getStrokeBounds(stroke: Pick<StrokeItem, 'points' | 'baseWidth' | 'tool'>): BoundingBox | null {
  const pts = stroke.points;
  if (!pts || pts.length === 0) return null;
  const first = pts[0];
  const last = pts[pts.length - 1];
  const key = `${pts.length}|${first.x},${first.y}|${last.x},${last.y}|${stroke.baseWidth}|${stroke.tool}`;
  const hit = strokeBoundsCache.get(pts);
  if (hit && hit.key === key) return hit.value;
  const value = computeStrokeBounds(stroke);
  strokeBoundsCache.set(pts, { key, value });
  return value;
}

function computeStrokeBounds(stroke: Pick<StrokeItem, 'points' | 'baseWidth' | 'tool'>): BoundingBox | null {
  if (!stroke.points || stroke.points.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of stroke.points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const pad = stroke.tool === 'highlighter' ? stroke.baseWidth * 1.3 : Math.max(2, stroke.baseWidth * 0.6);
  const bMinX = minX - pad;
  const bMinY = minY - pad;
  const bMaxX = maxX + pad;
  const bMaxY = maxY + pad;
  return {
    minX: bMinX,
    minY: bMinY,
    maxX: bMaxX,
    maxY: bMaxY,
    width: Math.max(1, bMaxX - bMinX),
    height: Math.max(1, bMaxY - bMinY),
  };
}

/**
 * Shortest Euclidean gap between two axis-aligned bounding boxes (0 if overlapping/touching).
 */
export function computeBoundingBoxGap(a: BoundingBox, b: BoundingBox): number {
  const dx = Math.max(0, a.minX - b.maxX, b.minX - a.maxX);
  const dy = Math.max(0, a.minY - b.maxY, b.minY - a.maxY);
  return Math.hypot(dx, dy);
}

/**
 * Resolves the `groupId` for a newly finished stroke.
 * Consecutive strokes by the same author created within `timeWindowMs` (default 2000ms)
 * and within `distancePx` (default 120px) of a recent stroke automatically share the same `groupId`.
 */
export function resolveStrokeGroupId(
  newStroke: Pick<StrokeItem, 'authorId' | 'points' | 'baseWidth' | 'tool' | 'createdAt' | 'id'>,
  existingStrokes: readonly StrokeItem[],
  options?: {
    timeWindowMs?: number;
    distancePx?: number;
    nowMs?: number;
  }
): string {
  if (newStroke.tool === 'eraser') {
    return `grp_${newStroke.id}`;
  }
  const timeWindowMs = options?.timeWindowMs ?? ANVA_CONFIG.roomTools.strokeGroupTimeWindowMs;
  const distancePx = options?.distancePx ?? ANVA_CONFIG.roomTools.strokeGroupDistancePx;
  const nowMs = options?.nowMs ?? newStroke.createdAt ?? Date.now();
  const newBounds = getStrokeBounds(newStroke);

  if (newBounds && newStroke.authorId) {
    // Search backwards (most recent first) for a matching stroke from the same author
    for (let i = existingStrokes.length - 1; i >= 0; i--) {
      const prev = existingStrokes[i];
      if (prev.tool === 'eraser') continue;
      if (prev.authorId !== newStroke.authorId) continue;
      const prevTime = prev.createdAt ?? 0;
      if (prevTime <= 0) continue;
      const dt = nowMs - prevTime;
      if (dt < 0) continue;
      if (dt > timeWindowMs) {
        // Older strokes from this author will also exceed the time window
        break;
      }
      const prevBounds = getStrokeBounds(prev);
      if (!prevBounds) continue;
      if (computeBoundingBoxGap(newBounds, prevBounds) <= distancePx) {
        return prev.groupId || `grp_${prev.id}`;
      }
    }
  }

  return `grp_${newStroke.id}`;
}

/**
 * Returns all strokes belonging to the same auto-group as `targetStrokeId`.
 * Falls back to `[target]` if the stroke has no `groupId`.
 */
export function getStrokeGroupMembers(
  strokes: readonly StrokeItem[],
  targetStrokeId: string
): StrokeItem[] {
  const target = strokes.find((s) => s.id === targetStrokeId && s.tool !== 'eraser');
  if (!target) return [];
  if (!target.groupId) return [target];
  return strokes.filter(
    (s) => s.tool !== 'eraser' && s.groupId === target.groupId && s.authorId === target.authorId
  );
}

/**
 * Computes the combined bounding box across a list of strokes.
 */
export function getCombinedStrokesBounds(strokes: readonly StrokeItem[]): BoundingBox | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let found = false;
  for (const s of strokes) {
    const b = getStrokeBounds(s);
    if (!b) continue;
    found = true;
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  if (!found) return null;
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(8, maxX - minX),
    height: Math.max(8, maxY - minY),
  };
}

/**
 * Translates a stroke's points by (dx, dy) cleanly.
 */
export function translateStrokePoints(points: readonly StrokePoint[], dx: number, dy: number): StrokePoint[] {
  return points.map((p) => ({
    ...p,
    x: p.x + dx,
    y: p.y + dy,
  }));
}

/**
 * Updates `emptySince` metadata on a TextItem whenever its content changes.
 */
export function syncTextEmptyTimestamp(
  text: string,
  prevEmptySince: number | null | undefined,
  nowMs = Date.now()
): number | null {
  if (text.trim().length > 0) {
    return null;
  }
  if (typeof prevEmptySince === 'number' && Number.isFinite(prevEmptySince) && prevEmptySince > 0) {
    return prevEmptySince;
  }
  return nowMs;
}

/**
 * Determines whether an empty text box should be automatically deleted.
 * Never deletes non-empty text boxes or the box currently being edited on the client.
 */
export function shouldAutoDeleteEmptyText(
  item: Pick<TextItem, 'id' | 'text' | 'emptySince'>,
  nowMs: number,
  activeEditingId: string | null = null,
  timeoutMs: number = ANVA_CONFIG.roomTools.emptyTextAutoDeleteMs
): boolean {
  if (item.text.trim().length > 0) return false;
  if (activeEditingId && item.id === activeEditingId) return false;
  if (typeof item.emptySince !== 'number' || !Number.isFinite(item.emptySince)) return false;
  return nowMs - item.emptySince >= timeoutMs;
}

/**
 * Server-authoritative mutual cursor visibility rule.
 * - `'off'`: user never shares and never receives remote cursors.
 * - `'mutual'`: user shares their cursor and sees cursors of peers who are also `'mutual'`.
 * - `'peek_only'`: extensible future paid-tier mode that can see `'mutual'` cursors without broadcasting own cursor.
 */
export function shouldEmitOwnCursor(senderMode: CursorVisibilityMode): boolean {
  return senderMode === 'mutual';
}

export function shouldForwardCursorToRecipient(
  senderMode: CursorVisibilityMode,
  recipientMode: CursorVisibilityMode
): boolean {
  if (senderMode !== 'mutual') return false;
  return recipientMode === 'mutual' || recipientMode === 'peek_only';
}

export function normalizeClientCursorVisibility(
  raw: unknown,
  allowPeekOnly = false
): CursorVisibilityMode {
  if (raw === 'mutual') return 'mutual';
  if (allowPeekOnly && raw === 'peek_only') return 'peek_only';
  return 'off';
}

/**
 * Checks whether a user can create a new barrier in a room (strictly enforces max barriers per user).
 * Updating an existing barrier owned by the same user (matching `barrierId`) is always allowed.
 */
export function canUserCreateBarrier(
  existingBarriers: readonly Pick<BarrierZoneItem, 'id' | 'authorId'>[],
  userId: string,
  barrierId: string,
  maxPerUser: number = ANVA_CONFIG.roomTools.maxBarriersPerUser
): boolean {
  if (existingBarriers.some((b) => b.id === barrierId)) {
    return true;
  }
  const ownedCount = existingBarriers.filter((b) => b.authorId === userId).length;
  return ownedCount < maxPerUser;
}

/**
 * Shortest distance from a point (px, py) to a barrier rectangle (0 if inside).
 */
export function distancePointToBarrier(
  px: number,
  py: number,
  barrier: Pick<BarrierZoneItem, 'x' | 'y' | 'width' | 'height'>
): number {
  const x1 = Math.min(barrier.x, barrier.x + barrier.width);
  const y1 = Math.min(barrier.y, barrier.y + barrier.height);
  const x2 = Math.max(barrier.x, barrier.x + barrier.width);
  const y2 = Math.max(barrier.y, barrier.y + barrier.height);
  const dx = px < x1 ? x1 - px : px > x2 ? px - x2 : 0;
  const dy = py < y1 ? y1 - py : py > y2 ? py - y2 : 0;
  return Math.hypot(dx, dy);
}

/**
 * Smart Barrier Reveal with per-(barrierId, strangerId) cooldown (>= 60s default).
 * Returns true if the barrier should visually appear/pulse for this stranger right now,
 * and records the timestamp in `cooldownMap`.
 * Never triggers for the barrier's own author.
 */
export function checkAndTriggerBarrierReveal(
  barrier: Pick<BarrierZoneItem, 'id' | 'authorId' | 'x' | 'y' | 'width' | 'height'>,
  strangerId: string,
  px: number,
  py: number,
  nowMs: number,
  cooldownMap: Map<string, number>,
  options?: {
    triggerDistancePx?: number;
    cooldownMs?: number;
  }
): boolean {
  if (!strangerId || barrier.authorId === strangerId) return false;
  const triggerDistancePx =
    options?.triggerDistancePx ?? ANVA_CONFIG.roomTools.barrierProximityTriggerPx;
  const cooldownMs = options?.cooldownMs ?? ANVA_CONFIG.roomTools.barrierRevealCooldownMs;

  const dist = distancePointToBarrier(px, py, barrier);
  if (dist > triggerDistancePx) return false;

  const key = `${barrier.id}:${strangerId}`;
  const lastTriggered = cooldownMap.get(key);
  if (typeof lastTriggered === 'number' && nowMs - lastTriggered < cooldownMs) {
    return false;
  }

  cooldownMap.set(key, nowMs);
  return true;
}

/**
 * Normal-mode keyboard shortcut mapper (`E`, `T`, `B`, `V`).
 * Returns null if the key is not a normal-mode tool shortcut or if modifier keys are pressed.
 */
export function resolveNormalModeToolShortcut(
  key: string,
  modifiers?: { ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }
): ToolMode | null {
  if (modifiers?.ctrlKey || modifiers?.metaKey || modifiers?.altKey) {
    return null;
  }
  switch (key.toLowerCase()) {
    case 'e':
      return 'eraser';
    case 't':
      return 'text';
    case 'b':
      return 'pen';
    case 'v':
      return 'select';
    default:
      return null;
  }
}

/**
 * Guard preventing board shortcuts from firing while typing in form controls or rich text editors.
 */
export function isShortcutTargetEditable(
  target: { tagName?: string; isContentEditable?: boolean; closest?: (sel: string) => unknown } | null
): boolean {
  if (!target) return false;
  const tag = (target.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  if (typeof target.closest === 'function') {
    if (target.closest('[contenteditable="true"], [role="textbox"]')) return true;
  }
  return false;
}
