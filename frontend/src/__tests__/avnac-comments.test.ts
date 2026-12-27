import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createComment,
  type DocumentComment,
  deleteComment,
  fetchComments,
  toggleCommentResolved,
} from '../lib/avnac-comments'

function createMemoryStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.get(key) ?? null
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem(key: string, value: string) {
      store.set(key, value)
    },
  }
}

describe('avnac-comments', () => {
  let memoryStorage: Storage

  beforeEach(() => {
    memoryStorage = createMemoryStorage()
    vi.stubGlobal('localStorage', memoryStorage)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('fetchComments returns API comments on 200 and caches them in localStorage', async () => {
    const serverComments: DocumentComment[] = [
      {
        id: 'c-1',
        documentId: 'doc-1',
        authorName: 'Aria',
        authorRole: 'npc',
        npcId: 'aria-director',
        targetObjectId: 'img-1',
        targetLabel: 'Image: frutiger-aero-orb',
        body: 'Nice spacing!',
        resolved: false,
        createdAt: '2026-12-27T08:00:00.000Z',
      },
    ]

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: serverComments }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await fetchComments('doc-1')
    expect(fetchMock).toHaveBeenCalledWith('/api/documents/doc-1/comments', {
      credentials: 'include',
    })
    expect(result).toEqual(serverComments)
    expect(JSON.parse(memoryStorage.getItem('avnac-comments-doc-1') ?? '[]')).toEqual(
      serverComments,
    )
  })

  it('fetchComments falls back to localStorage when backend is unreachable', async () => {
    const cached: DocumentComment[] = [
      {
        id: 'local-1',
        documentId: 'doc-offline',
        authorName: 'Designer',
        authorRole: 'user',
        npcId: null,
        targetObjectId: null,
        targetLabel: null,
        body: 'Offline note',
        resolved: false,
        createdAt: '2026-12-27T08:10:00.000Z',
      },
    ]
    memoryStorage.setItem('avnac-comments-doc-offline', JSON.stringify(cached))

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network error')))

    const result = await fetchComments('doc-offline')
    expect(result).toEqual(cached)
  })

  it('createComment posts to API on 201 and falls back to localStorage when offline', async () => {
    const apiCreated: DocumentComment = {
      id: 'c-2',
      documentId: 'doc-2',
      authorName: 'Kaito',
      authorRole: 'npc',
      npcId: 'kaito-noir',
      targetObjectId: 'txt-1',
      targetLabel: 'Text: Headline',
      body: 'Boost contrast.',
      resolved: false,
      createdAt: '2026-12-27T08:15:00.000Z',
    }

    const okFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: apiCreated }),
    })
    vi.stubGlobal('fetch', okFetch)

    const onlineResult = await createComment('doc-2', {
      authorName: 'Kaito',
      authorRole: 'npc',
      npcId: 'kaito-noir',
      targetObjectId: 'txt-1',
      targetLabel: 'Text: Headline',
      body: 'Boost contrast.',
    })
    expect(okFetch).toHaveBeenCalledWith(
      '/api/documents/doc-2/comments',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
      }),
    )
    expect(onlineResult).toEqual(apiCreated)

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    const offlineResult = await createComment('doc-2', {
      authorName: 'Designer',
      authorRole: 'user',
      body: 'Saved locally while offline',
    })
    expect(offlineResult.authorName).toBe('Designer')
    expect(offlineResult.authorRole).toBe('user')
    expect(offlineResult.body).toBe('Saved locally while offline')
    expect(offlineResult.resolved).toBe(false)

    const stored = await fetchComments('doc-2')
    expect(stored).toHaveLength(2)
    expect(stored.some(c => c.id === offlineResult.id)).toBe(true)
  })

  it('toggleCommentResolved and deleteComment work both online and offline', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))

    const created = await createComment('doc-3', {
      authorName: 'Designer',
      body: 'Check margins',
    })

    const resolvedOffline = await toggleCommentResolved('doc-3', created.id, true)
    expect(resolvedOffline?.resolved).toBe(true)

    const deletedOffline = await deleteComment('doc-3', created.id)
    expect(deletedOffline).toBe(true)
    expect(await fetchComments('doc-3')).toEqual([])

    const onlineUpdated: DocumentComment = {
      ...created,
      id: 'srv-1',
      resolved: true,
    }
    const patchFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: onlineUpdated }),
    })
    vi.stubGlobal('fetch', patchFetch)
    const resolvedOnline = await toggleCommentResolved('doc-3', 'srv-1', true)
    expect(patchFetch).toHaveBeenCalledWith(
      '/api/documents/doc-3/comments/srv-1',
      expect.objectContaining({ method: 'PATCH' }),
    )
    expect(resolvedOnline?.resolved).toBe(true)

    const deleteFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ deleted: true, id: 'srv-1' }),
    })
    vi.stubGlobal('fetch', deleteFetch)
    expect(await deleteComment('doc-3', 'srv-1')).toBe(true)
    expect(deleteFetch).toHaveBeenCalledWith(
      '/api/documents/doc-3/comments/srv-1',
      expect.objectContaining({ method: 'DELETE' }),
    )
  })
})
