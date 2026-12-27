/**
 * Pure ownership & deletion permission rules for collaborative whiteboard elements.
 * Every element (stroke, text, image, shape, arrow, line, sticky) belongs to its creator (`authorId`),
 * and only that creator is allowed to erase or delete it.
 */
export function canUserDeleteElement(
  authorId: string | undefined | null,
  currentUserId: string
): boolean {
  if (!authorId) return true; // Legacy locally-imported document items with no author tag
  return authorId === currentUserId;
}

export function filterDeletableByAuthor<T extends { authorId?: string }>(
  items: T[],
  currentUserId: string
): T[] {
  return items.filter((item) => !canUserDeleteElement(item.authorId, currentUserId));
}
