import { ANVA_CONFIG, isPublicRoom, normalizeRoomCode } from '../config/anvaConfig';
import type { AuthorBoardSlice, BoardDocument, InfoCenterNotice } from '../types/board';
import { hasCustomInfoCenterContent } from '../utils/infoCenter';

export interface PrivateRoomDraftRecord {
  roomId: string;
  title: string;
  document: BoardDocument;
  savedAt: string;
}

const DB_NAME = 'anva_world_private_drafts_v1';
const STORE_NAME = 'drafts';
const DB_VERSION = 1;

// Graceful in-memory fallback when IndexedDB is unavailable (e.g., restricted environments/tests)
const memoryDraftFallback = new Map<string, PrivateRoomDraftRecord>();

export function hasMeaningfulBoardContent(
  slice: Partial<AuthorBoardSlice> & { infoCenter?: InfoCenterNotice | null }
): boolean {
  return (
    (slice.strokes?.length ?? 0) > 0 ||
    (slice.texts?.length ?? 0) > 0 ||
    (slice.images?.length ?? 0) > 0 ||
    (slice.shapes?.length ?? 0) > 0 ||
    (slice.barriers?.length ?? 0) > 0 ||
    hasCustomInfoCenterContent(slice.infoCenter)
  );
}

function estimateJsonBytes(value: unknown): number {
  try {
    const serialized = JSON.stringify(value);
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(serialized).length;
    }
    return serialized.length * 2;
  } catch {
    return Infinity;
  }
}

function openDraftDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'roomId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function savePrivateRoomDraft(
  roomId: string,
  draft: { title: string; document: BoardDocument; savedAt?: string }
): Promise<{ ok: boolean; reason?: 'public_room' | 'too_large' | 'storage_error' }> {
  const cleanRoomId = normalizeRoomCode(roomId);
  if (!cleanRoomId || isPublicRoom(cleanRoomId)) {
    return { ok: false, reason: 'public_room' };
  }

  const record: PrivateRoomDraftRecord = {
    roomId: cleanRoomId,
    title: draft.title || cleanRoomId,
    document: draft.document,
    savedAt: draft.savedAt || new Date().toISOString(),
  };

  if (estimateJsonBytes(record) > ANVA_CONFIG.persistence.privateDraftMaxBytes) {
    return { ok: false, reason: 'too_large' };
  }

  const db = await openDraftDb();
  if (!db) {
    memoryDraftFallback.set(cleanRoomId, record);
    return { ok: true };
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record);
      tx.oncomplete = () => {
        db.close();
        resolve({ ok: true });
      };
      tx.onerror = () => {
        db.close();
        resolve({ ok: false, reason: 'storage_error' });
      };
    } catch {
      db.close();
      resolve({ ok: false, reason: 'storage_error' });
    }
  });
}

export async function loadPrivateRoomDraft(roomId: string): Promise<PrivateRoomDraftRecord | null> {
  const cleanRoomId = normalizeRoomCode(roomId);
  if (!cleanRoomId || isPublicRoom(cleanRoomId)) return null;

  const db = await openDraftDb();
  if (!db) {
    return memoryDraftFallback.get(cleanRoomId) ?? null;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(cleanRoomId);
      req.onsuccess = () => {
        db.close();
        const result = req.result as PrivateRoomDraftRecord | undefined;
        resolve(result && result.document ? result : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function deletePrivateRoomDraft(roomId: string): Promise<void> {
  const cleanRoomId = normalizeRoomCode(roomId);
  if (!cleanRoomId) return;
  memoryDraftFallback.delete(cleanRoomId);

  const db = await openDraftDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(cleanRoomId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
