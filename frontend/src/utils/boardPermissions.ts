/**
 * Pure ownership & deletion permission rules for collaborative whiteboard elements.
 * Every element (stroke, text, image, shape, arrow, line, sticky, barrier) belongs to its creator (`authorId`).
 * Verified server admins have full edit and delete permissions across all elements.
 * Private room hosts may delete other members' elements in their private room.
 */
export function canUserDeleteElement(
  authorId: string | undefined | null,
  currentUserId: string,
  isAdmin = false
): boolean {
  if (isAdmin) return true;
  if (!authorId) return true; // Legacy locally-imported document items with no author tag
  return authorId === currentUserId;
}

export function canModerateElement(
  authorId: string | null | undefined,
  selfId: string,
  moderator: boolean,
  isAdmin = false
): boolean {
  return isAdmin || canUserDeleteElement(authorId, selfId) || moderator;
}

export function canModerateBoardImage(
  image: { authorId?: string | null; isProArtwork?: boolean },
  selfId: string,
  moderator: boolean,
  isAdmin = false,
  allowHostProArtwork = false
): boolean {
  if (isAdmin) return true;
  if (canUserDeleteElement(image.authorId, selfId)) return true;
  if (!moderator) return false;
  if (image.isProArtwork && !allowHostProArtwork) return false;
  return true;
}

export function canEditElement(
  authorId: string | null | undefined,
  selfId: string,
  id: string,
  grantedId: string | null,
  isAdmin = false
): boolean {
  if (isAdmin) return true;
  return canUserDeleteElement(authorId, selfId) || id === grantedId;
}

export function filterDeletableByAuthor<T extends { authorId?: string }>(
  items: T[],
  currentUserId: string
): T[] {
  return items.filter((item) => !canUserDeleteElement(item.authorId, currentUserId));
}
