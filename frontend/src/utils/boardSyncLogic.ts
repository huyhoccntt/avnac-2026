import {
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../types/board.ts';
import type {
  AuthorBoardSlice,
  AuthorDrawingZone,
  BarrierZoneItem,
  BoardImageItem,
  CharacterLayerMode,
  ChibiUser,
  LayerAction,
  ObjectLayerBand,
  ShapeItem,
  StrokeItem,
  TextItem,
  UserRole,
} from '../types/board.ts';

/**
 * Extracts only the board elements owned by a specific authorId.
 * Used for per-author Undo/Redo so Ctrl+Z NEVER touches other users' creations.
 */
export function extractAuthorBoardSlice(
  board: AuthorBoardSlice,
  authorId: string
): AuthorBoardSlice {
  return {
    strokes: board.strokes.filter((s) => s.authorId === authorId),
    texts: board.texts.filter((t) => t.authorId === authorId),
    images: board.images.filter((im) => im.authorId === authorId),
    shapes: board.shapes.filter((sh) => sh.authorId === authorId),
    barriers: (board.barriers ?? []).filter((b) => b.authorId === authorId),
  };
}

/**
 * Replaces ONLY the elements owned by `authorId` in `board` with `slice`,
 * preserving every other user's strokes, texts, images, shapes, and barriers untouched.
 */
export function mergeAuthorBoardSlice(
  board: AuthorBoardSlice,
  authorId: string,
  slice: AuthorBoardSlice
): AuthorBoardSlice {
  const ensureOwner = <T extends { authorId: string }>(items: T[]): T[] =>
    items.map((item) => (item.authorId === authorId ? item : { ...item, authorId }));

  return {
    strokes: [
      ...board.strokes.filter((s) => s.authorId !== authorId),
      ...ensureOwner(slice.strokes),
    ],
    texts: [
      ...board.texts.filter((t) => t.authorId !== authorId),
      ...ensureOwner(slice.texts),
    ],
    images: [
      ...board.images.filter((im) => im.authorId !== authorId),
      ...ensureOwner(slice.images),
    ],
    shapes: [
      ...board.shapes.filter((sh) => sh.authorId !== authorId),
      ...ensureOwner(slice.shapes),
    ],
    barriers: [
      ...(board.barriers ?? []).filter((b) => b.authorId !== authorId),
      ...ensureOwner(slice.barriers ?? []),
    ],
  };
}

/**
 * Strictly clamps a rectangle (image, shape, text box) inside the 5000x5000 world boundary.
 */
export function clampRectToWorld(
  x: number,
  y: number,
  width: number,
  height: number,
  worldW = WORLD_WIDTH,
  worldH = WORLD_HEIGHT,
  minSize = 40
): { x: number; y: number; width: number; height: number } {
  const clampedW = Math.min(worldW, Math.max(minSize, Math.round(width)));
  const clampedH = Math.min(worldH, Math.max(minSize, Math.round(height)));
  const clampedX = Math.max(0, Math.min(worldW - clampedW, Math.round(x)));
  const clampedY = Math.max(0, Math.min(worldH - clampedH, Math.round(y)));
  return {
    x: clampedX,
    y: clampedY,
    width: clampedW,
    height: clampedH,
  };
}

/**
 * Enforces the room host rule:
 * - Users enter rooms as 'student' (Thành viên) by default.
 * - ONLY the first user in the room (when no other host exists) may select/hold 'teacher' (Chủ phòng).
 * - Any subsequent entrant is forced to 'student'.
 */
export function resolveRoomRole(params: {
  requestedRole: UserRole;
  userId: string;
  firstUserId: string | null;
  hostId: string | null;
}): { role: UserRole; canSelectHost: boolean } {
  const { requestedRole, userId, firstUserId, hostId } = params;
  const isFirstEntrant = !firstUserId || firstUserId === userId;
  const noOtherHost = !hostId || hostId === userId;
  const canSelectHost = isFirstEntrant && noOtherHost;

  if (requestedRole === 'teacher' && canSelectHost) {
    return { role: 'teacher', canSelectHost: true };
  }
  return { role: 'student', canSelectHost };
}

/**
 * Computes protected personal drawing zones for each author who has drawn strokes on the board.
 * Each zone mirrors the ANVA Info Center perimeter style, labeled with the creator's display name.
 */
export function computeAuthorDrawingZones(
  strokes: StrokeItem[],
  texts: TextItem[],
  images: BoardImageItem[],
  shapes: ShapeItem[],
  users: Pick<ChibiUser, 'id' | 'name'>[],
  padding = 34
): AuthorDrawingZone[] {
  const userNameMap = new Map<string, string>();
  for (const u of users) {
    userNameMap.set(u.id, u.name);
  }

  const boundsByAuthor = new Map<
    string,
    { minX: number; minY: number; maxX: number; maxY: number; name: string }
  >();

  const expand = (authorId: string, authorName: string | undefined, x1: number, y1: number, x2: number, y2: number) => {
    if (!authorId) return;
    const resolvedName = userNameMap.get(authorId) || authorName || 'Thành viên';
    const cur = boundsByAuthor.get(authorId);
    if (!cur) {
      boundsByAuthor.set(authorId, {
        minX: Math.min(x1, x2),
        minY: Math.min(y1, y2),
        maxX: Math.max(x1, x2),
        maxY: Math.max(y1, y2),
        name: resolvedName,
      });
    } else {
      cur.minX = Math.min(cur.minX, x1, x2);
      cur.minY = Math.min(cur.minY, y1, y2);
      cur.maxX = Math.max(cur.maxX, x1, x2);
      cur.maxY = Math.max(cur.maxY, y1, y2);
      if (userNameMap.has(authorId)) cur.name = userNameMap.get(authorId)!;
    }
  };

  for (const s of strokes) {
    for (const pt of s.points) {
      expand(s.authorId, s.authorName, pt.x - s.baseWidth, pt.y - s.baseWidth, pt.x + s.baseWidth, pt.y + s.baseWidth);
    }
  }

  for (const sh of shapes) {
    const x1 = Math.min(sh.x, sh.x + sh.width);
    const y1 = Math.min(sh.y, sh.y + sh.height);
    const x2 = Math.max(sh.x, sh.x + sh.width);
    const y2 = Math.max(sh.y, sh.y + sh.height);
    expand(sh.authorId, sh.authorName, x1, y1, x2, y2);
  }

  for (const t of texts) {
    expand(t.authorId, t.authorName, t.x, t.y, t.x + t.width, t.y + Math.max(48, t.fontSize * 2));
  }

  for (const im of images) {
    expand(im.authorId, im.authorName, im.x, im.y, im.x + im.width, im.y + im.height);
  }

  const zones: AuthorDrawingZone[] = [];
  for (const [authorId, b] of boundsByAuthor.entries()) {
    const x = Math.max(0, Math.round(b.minX - padding));
    const y = Math.max(0, Math.round(b.minY - padding));
    const maxX = Math.min(WORLD_WIDTH, Math.round(b.maxX + padding));
    const maxY = Math.min(WORLD_HEIGHT, Math.round(b.maxY + padding));
    zones.push({
      authorId,
      authorName: b.name,
      x,
      y,
      width: Math.max(96, maxX - x),
      height: Math.max(72, maxY - y),
    });
  }
  return zones;
}

/**
 * Checks whether a point or rectangle intrudes into another user's locked personal drawing zone.
 * Returns the blocking zone if overlapping someone else's zone, or null if permitted.
 */
export function findBlockingAuthorZone(
  x: number,
  y: number,
  width: number,
  height: number,
  selfId: string,
  zones: AuthorDrawingZone[]
): AuthorDrawingZone | null {
  const rx1 = Math.min(x, x + width);
  const ry1 = Math.min(y, y + height);
  const rx2 = Math.max(x, x + width);
  const ry2 = Math.max(y, y + height);

  for (const z of zones) {
    if (z.authorId === selfId) continue;
    const overlaps =
      rx1 <= z.x + z.width &&
      rx2 >= z.x &&
      ry1 <= z.y + z.height &&
      ry2 >= z.y;
    if (overlaps) {
      return z;
    }
  }
  return null;
}

export function computeBarrierProtectedZones(
  barriers: BarrierZoneItem[],
  users: Pick<ChibiUser, 'id' | 'name'>[]
): AuthorDrawingZone[] {
  const userNameMap = new Map<string, string>();
  for (const u of users) userNameMap.set(u.id, u.name);
  return barriers.map((b) => ({
    authorId: b.authorId,
    authorName: userNameMap.get(b.authorId) || b.authorName || 'Thành viên',
    x: b.x,
    y: b.y,
    width: b.width,
    height: b.height,
    barrierId: b.id,
    color: b.color,
  }));
}

/**
 * Computes the next zIndex for Canva-style layer reordering (Bring to Front, Forward, Backward, Send to Back).
 */
export function computeLayerZIndex(
  allZIndices: number[],
  currentZ: number,
  action: LayerAction
): number {
  const valid = allZIndices.filter((z) => Number.isFinite(z));
  const maxZ = valid.length > 0 ? Math.max(...valid) : currentZ;
  const minZ = valid.length > 0 ? Math.min(...valid) : currentZ;

  switch (action) {
    case 'front':
      return Math.min(80, Math.max(currentZ + 1, maxZ + 1));
    case 'forward':
      return Math.min(80, currentZ + 1);
    case 'backward':
      return Math.max(2, currentZ - 1);
    case 'back':
      return Math.max(2, Math.min(currentZ - 1, minZ - 1));
  }
}

/**
 * Resolves final CSS z-index for a board object considering its Global Layer band
 * ('below-characters' vs 'above-characters') relative to the Character Layer.
 */
export function resolveObjectZIndex(
  baseZ: number,
  layerBand: ObjectLayerBand = 'below-characters'
): number {
  const clamped = Math.max(2, Math.min(80, Math.round(baseZ)));
  return layerBand === 'above-characters' ? 2800 + clamped : clamped;
}

/**
 * Computes z-index offset for the Character Layer mode:
 * - 'normal': 2.5D Y-sorted plane (100..2600), sits between below-character objects (2..80) and above-character overlays (2802..2880)
 * - 'above-all': Characters always float above every board element (3100..5600)
 * - 'hidden-behind': Characters stay behind standard board layers (1..2 with slight Y tie-break)
 */
export function resolveCharacterLayerOffset(mode: CharacterLayerMode): number {
  if (mode === 'above-all') return 3000;
  if (mode === 'hidden-behind') return -95;
  return 0;
}
