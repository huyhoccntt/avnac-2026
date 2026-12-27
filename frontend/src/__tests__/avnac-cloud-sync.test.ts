import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  type CloudSyncStatus,
  fetchCloudDocument,
  getCloudSyncStatus,
  saveCloudDocument,
  subscribeCloudSyncStatus,
} from '../lib/avnac-cloud-sync'
import { createEmptyAvnacDocument } from '../lib/avnac-scene'

describe('avnac-cloud-sync', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('fetchCloudDocument returns parsed payload on 200', async () => {
    const doc = createEmptyAvnacDocument(800, 600)
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          document: doc,
          vectorBoards: [{ id: 'b1', name: 'Vector 1', createdAt: 123 }],
          vectorBoardDocs: {},
        },
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await fetchCloudDocument('doc-123')
    expect(fetchMock).toHaveBeenCalledWith('/api/documents/doc-123', {
      credentials: 'include',
    })
    expect(result).not.toBeNull()
    expect(result?.document.artboard).toEqual({ width: 800, height: 600 })
    expect(result?.vectorBoards).toEqual([{ id: 'b1', name: 'Vector 1', createdAt: 123 }])
    expect(result?.vectorBoardDocs).toEqual({})
  })

  it('fetchCloudDocument returns null on 404 or network error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
      }),
    )
    expect(await fetchCloudDocument('missing')).toBeNull()

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    expect(await fetchCloudDocument('offline-id')).toBeNull()
  })

  it('saveCloudDocument returns true on 200 and false silently on error/network failure', async () => {
    const doc = createEmptyAvnacDocument(800, 600)
    const payload = { document: doc, vectorBoards: [], vectorBoardDocs: {} }

    const okFetch = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', okFetch)
    expect(await saveCloudDocument('doc-123', payload)).toBe(true)
    expect(okFetch).toHaveBeenCalledWith(
      '/api/documents/doc-123',
      expect.objectContaining({
        method: 'PUT',
        credentials: 'include',
      }),
    )

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }))
    expect(await saveCloudDocument('doc-123', payload)).toBe(false)

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')))
    expect(await saveCloudDocument('doc-123', payload)).toBe(false)
  })

  it('getCloudSyncStatus transitions to synced on saveCloudDocument success and offline on network error', async () => {
    const doc = createEmptyAvnacDocument(800, 600)
    const payload = { document: doc, vectorBoards: [], vectorBoardDocs: {} }
    const observed: CloudSyncStatus[] = []
    const unsubscribe = subscribeCloudSyncStatus(status => {
      observed.push(status)
    })

    try {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
      expect(await saveCloudDocument('doc-sync', payload)).toBe(true)
      expect(getCloudSyncStatus()).toBe('synced')

      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')))
      expect(await saveCloudDocument('doc-sync', payload)).toBe(false)
      expect(getCloudSyncStatus()).toBe('offline')

      expect(observed).toEqual(['syncing', 'synced', 'syncing', 'offline'])
    } finally {
      unsubscribe()
    }
  })
})
