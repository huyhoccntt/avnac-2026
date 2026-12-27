import { getPublicApiBase } from './public-api-base'

export type DocumentComment = {
  id: string
  documentId: string
  authorName: string
  authorRole: 'user' | 'npc'
  npcId?: string | null
  targetObjectId?: string | null
  targetLabel?: string | null
  body: string
  resolved: boolean
  createdAt: string
}

export type CreateCommentInput = {
  authorName: string
  authorRole?: 'user' | 'npc'
  npcId?: string | null
  targetObjectId?: string | null
  targetLabel?: string | null
  body: string
}

const LOCAL_KEY_PREFIX = 'avnac-comments-'

function getLocalStorageKey(documentId: string): string {
  return `${LOCAL_KEY_PREFIX}${documentId}`
}

function isOnline(): boolean {
  if (typeof navigator === 'undefined') return true
  return navigator.onLine !== false
}

function normalizeComment(raw: unknown): DocumentComment | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.id !== 'string' || typeof r.documentId !== 'string') return null
  if (typeof r.authorName !== 'string' || typeof r.body !== 'string') return null
  const authorRole = r.authorRole === 'npc' ? 'npc' : 'user'
  return {
    id: r.id,
    documentId: r.documentId,
    authorName: r.authorName,
    authorRole,
    npcId: typeof r.npcId === 'string' ? r.npcId : null,
    targetObjectId: typeof r.targetObjectId === 'string' ? r.targetObjectId : null,
    targetLabel: typeof r.targetLabel === 'string' ? r.targetLabel : null,
    body: r.body,
    resolved: Boolean(r.resolved),
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
  }
}

function sortCommentsDesc(comments: DocumentComment[]): DocumentComment[] {
  return [...comments].sort((a, b) => {
    const ta = Date.parse(a.createdAt)
    const tb = Date.parse(b.createdAt)
    if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) {
      return tb - ta
    }
    return b.createdAt.localeCompare(a.createdAt)
  })
}

function readLocalComments(documentId: string): DocumentComment[] {
  if (!documentId || typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(getLocalStorageKey(documentId))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return sortCommentsDesc(
      parsed.map(normalizeComment).filter((item): item is DocumentComment => item !== null),
    )
  } catch {
    return []
  }
}

function writeLocalComments(documentId: string, comments: DocumentComment[]): void {
  if (!documentId || typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(getLocalStorageKey(documentId), JSON.stringify(sortCommentsDesc(comments)))
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function generateLocalId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function commentsBaseUrl(documentId: string): string {
  return `${getPublicApiBase()}/documents/${encodeURIComponent(documentId)}/comments`
}

export async function fetchComments(documentId: string): Promise<DocumentComment[]> {
  if (!documentId) return []

  if (typeof fetch === 'function' && isOnline()) {
    try {
      const res = await fetch(commentsBaseUrl(documentId), {
        credentials: 'include',
      })
      if (res.ok) {
        const json = (await res.json()) as { data?: unknown }
        const list = Array.isArray(json?.data)
          ? sortCommentsDesc(
              json.data
                .map(normalizeComment)
                .filter((item): item is DocumentComment => item !== null),
            )
          : []
        writeLocalComments(documentId, list)
        return list
      }
    } catch {
      // Fallback to localStorage below
    }
  }

  return readLocalComments(documentId)
}

export async function createComment(
  documentId: string,
  input: CreateCommentInput,
): Promise<DocumentComment> {
  const authorName = input.authorName.trim() || 'Designer'
  const body = input.body.trim()
  if (!documentId) {
    throw new Error('Document ID is required')
  }
  if (!body) {
    throw new Error('Comment body must not be empty')
  }

  const payload = {
    authorName,
    authorRole: input.authorRole ?? 'user',
    npcId: input.npcId ?? null,
    targetObjectId: input.targetObjectId ?? null,
    targetLabel: input.targetLabel ?? null,
    body,
  }

  if (typeof fetch === 'function' && isOnline()) {
    try {
      const res = await fetch(commentsBaseUrl(documentId), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify(payload),
      })
      if (res.ok) {
        const json = (await res.json()) as { data?: unknown }
        const created = normalizeComment(json?.data)
        if (created) {
          const existing = readLocalComments(documentId).filter(c => c.id !== created.id)
          writeLocalComments(documentId, [created, ...existing])
          return created
        }
      }
    } catch {
      // Fallback to localStorage below
    }
  }

  const localComment: DocumentComment = {
    id: generateLocalId(),
    documentId,
    authorName: payload.authorName,
    authorRole: payload.authorRole,
    npcId: payload.npcId,
    targetObjectId: payload.targetObjectId,
    targetLabel: payload.targetLabel,
    body: payload.body,
    resolved: false,
    createdAt: new Date().toISOString(),
  }
  const existing = readLocalComments(documentId)
  writeLocalComments(documentId, [localComment, ...existing])
  return localComment
}

export async function toggleCommentResolved(
  documentId: string,
  commentId: string,
  resolved: boolean,
): Promise<DocumentComment | null> {
  if (!documentId || !commentId) return null

  if (typeof fetch === 'function' && isOnline()) {
    try {
      const res = await fetch(`${commentsBaseUrl(documentId)}/${encodeURIComponent(commentId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({ resolved }),
      })
      if (res.ok) {
        const json = (await res.json()) as { data?: unknown }
        const updated = normalizeComment(json?.data)
        if (updated) {
          const list = readLocalComments(documentId)
          const idx = list.findIndex(c => c.id === commentId)
          if (idx >= 0) {
            list[idx] = updated
            writeLocalComments(documentId, list)
          }
          return updated
        }
      }
    } catch {
      // Fallback to localStorage below
    }
  }

  const list = readLocalComments(documentId)
  const idx = list.findIndex(c => c.id === commentId)
  if (idx < 0) return null
  const updated: DocumentComment = {
    ...list[idx],
    resolved,
  }
  list[idx] = updated
  writeLocalComments(documentId, list)
  return updated
}

export async function deleteComment(documentId: string, commentId: string): Promise<boolean> {
  if (!documentId || !commentId) return false

  if (typeof fetch === 'function' && isOnline()) {
    try {
      const res = await fetch(`${commentsBaseUrl(documentId)}/${encodeURIComponent(commentId)}`, {
        method: 'DELETE',
        credentials: 'include',
      })
      if (res.ok) {
        const remaining = readLocalComments(documentId).filter(c => c.id !== commentId)
        writeLocalComments(documentId, remaining)
        return true
      }
    } catch {
      // Fallback to localStorage below
    }
  }

  const list = readLocalComments(documentId)
  const remaining = list.filter(c => c.id !== commentId)
  if (remaining.length === list.length) {
    return false
  }
  writeLocalComments(documentId, remaining)
  return true
}
