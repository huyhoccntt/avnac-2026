/**
 * Pure ownership & deletion permission rules for collaborative whiteboard elements.
 * - Deletion/Erasing: strictly restricted to the original creator (`authorId`), so strokes and
 *   elements from offline users can NEVER be deleted by others.
 * - Images (Layer & Move/Resize): when the original uploader leaves the room ("out"),
 *   remaining members can move, resize, and reorder the image's layer without deleting it.
 * - Strokes (Move when offline): when the original artist leaves the room ("out"),
 *   remaining members can reposition the stroke cleanly, but can NEVER erase/delete it.
 */
export function canUserDeleteElement(
  authorId: string | undefined | null,
  currentUserId: string
): boolean {
  if (!authorId) return true; // Legacy locally-imported document items with no author tag
  return authorId === currentUserId;
}

export function isAuthorOffline(
  authorId: string | undefined | null,
  onlineUserIds: readonly string[]
): boolean {
  if (!authorId) return true;
  return !onlineUserIds.includes(authorId);
}

export function canUserManageImageLayer(
  authorId: string | undefined | null,
  currentUserId: string,
  onlineUserIds: readonly string[]
): boolean {
  if (canUserDeleteElement(authorId, currentUserId)) return true;
  return isAuthorOffline(authorId, onlineUserIds);
}

export function canUserMoveStroke(
  authorId: string | undefined | null,
  currentUserId: string,
  onlineUserIds: readonly string[]
): boolean {
  if (canUserDeleteElement(authorId, currentUserId)) return true;
  return isAuthorOffline(authorId, onlineUserIds);
}

export function filterDeletableByAuthor<T extends { authorId?: string }>(
  items: T[],
  currentUserId: string
): T[] {
  return items.filter((item) => !canUserDeleteElement(item.authorId, currentUserId));
}
