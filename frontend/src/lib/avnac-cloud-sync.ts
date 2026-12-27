import { type AvnacDocument, parseAvnacDocument } from './avnac-document'
import {
  migrateVectorBoardDocument,
  type VectorBoardDocument,
} from './avnac-vector-board-document'
import type { AvnacVectorBoardMeta } from './avnac-vector-boards-storage'
import { getPublicApiBase } from './public-api-base'

export type VectorBoardMeta = AvnacVectorBoardMeta

export type CloudDocumentPayload = {
  document: AvnacDocument
  vectorBoards: VectorBoardMeta[]
  vectorBoardDocs: Record<string, VectorBoardDocument>
}

function normalizeVectorBoards(raw: unknown): VectorBoardMeta[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map(row => {
      if (!row || typeof row !== 'object') return null
      const o = row as Record<string, unknown>
      const id = typeof o.id === 'string' ? o.id : null
      const name = typeof o.name === 'string' ? o.name : null
      const createdAt = typeof o.createdAt === 'number' ? o.createdAt : null
      if (!id || !name || createdAt == null) return null
      return { id, name, createdAt } satisfies VectorBoardMeta
    })
    .filter((x): x is VectorBoardMeta => x != null)
}

function normalizeVectorBoardDocs(raw: unknown): Record<string, VectorBoardDocument> {
  if (!raw || typeof raw !== 'object') return {}
  const out: Record<string, VectorBoardDocument> = {}
  for (const [k, v] of Object.entries(raw)) {
    if (!v || typeof v !== 'object') continue
    out[k] = migrateVectorBoardDocument(v)
  }
  return out
}

export async function fetchCloudDocument(id: string): Promise<CloudDocumentPayload | null> {
  if (!id || typeof fetch !== 'function') return null
  try {
    const res = await fetch(`${getPublicApiBase()}/documents/${encodeURIComponent(id)}`, {
      credentials: 'include',
    })
    if (!res.ok) return null
    const json = (await res.json()) as {
      data?: {
        document?: unknown
        vectorBoards?: unknown
        vectorBoardDocs?: unknown
      }
    }
    const parsedDoc = parseAvnacDocument(json?.data?.document)
    if (!parsedDoc) return null
    return {
      document: parsedDoc,
      vectorBoards: normalizeVectorBoards(json.data?.vectorBoards),
      vectorBoardDocs: normalizeVectorBoardDocs(json.data?.vectorBoardDocs),
    }
  } catch {
    return null
  }
}

export async function saveCloudDocument(
  id: string,
  payload: CloudDocumentPayload,
): Promise<boolean> {
  if (!id || typeof fetch !== 'function') return false
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false
  try {
    const res = await fetch(`${getPublicApiBase()}/documents/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      credentials: 'include',
      body: JSON.stringify(payload),
    })
    return res.ok
  } catch {
    return false
  }
}
