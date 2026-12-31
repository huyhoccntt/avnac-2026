import type { ProLayerMeta } from '../utils/proStudioLogic';

export interface ProStudioDraftLayer {
  meta: ProLayerMeta;
  dataUrl: string;
}

export interface ProStudioDraftRecord {
  id: string;
  width: number;
  height: number;
  activeLayerId: string;
  fgColor: string;
  bgColor: string;
  layers: ProStudioDraftLayer[];
  savedAt: string;
}

const DB_NAME = 'anva_pro_studio_drafts_v1';
const STORE_NAME = 'studio_drafts';
const DB_VERSION = 1;
const DEFAULT_DRAFT_KEY = 'default';

const memoryDraftFallback = new Map<string, ProStudioDraftRecord>();

export function getProArtworkDraftKey(imageId: string): string {
  const clean = (imageId || '').trim();
  return clean ? `artwork:${clean}` : DEFAULT_DRAFT_KEY;
}

function openStudioDraftDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveProStudioDraft(
  draft: Omit<ProStudioDraftRecord, 'id' | 'savedAt'> & { savedAt?: string },
  draftKey: string = DEFAULT_DRAFT_KEY
): Promise<{ ok: boolean }> {
  const key = (draftKey || DEFAULT_DRAFT_KEY).trim() || DEFAULT_DRAFT_KEY;
  const record: ProStudioDraftRecord = {
    id: key,
    width: draft.width,
    height: draft.height,
    activeLayerId: draft.activeLayerId,
    fgColor: draft.fgColor,
    bgColor: draft.bgColor,
    layers: draft.layers,
    savedAt: draft.savedAt || new Date().toISOString(),
  };

  const db = await openStudioDraftDb();
  if (!db) {
    memoryDraftFallback.set(key, record);
    return { ok: true };
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => {
        db.close();
        resolve({ ok: true });
      };
      tx.onerror = () => {
        db.close();
        resolve({ ok: false });
      };
    } catch {
      db.close();
      resolve({ ok: false });
    }
  });
}

export async function loadProStudioDraft(
  draftKey: string = DEFAULT_DRAFT_KEY
): Promise<ProStudioDraftRecord | null> {
  const key = (draftKey || DEFAULT_DRAFT_KEY).trim() || DEFAULT_DRAFT_KEY;
  const db = await openStudioDraftDb();
  if (!db) {
    return memoryDraftFallback.get(key) ?? null;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        db.close();
        const res = req.result as ProStudioDraftRecord | undefined;
        resolve(res && Array.isArray(res.layers) && res.layers.length > 0 ? res : null);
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

export async function clearProStudioDraft(draftKey: string = DEFAULT_DRAFT_KEY): Promise<void> {
  const key = (draftKey || DEFAULT_DRAFT_KEY).trim() || DEFAULT_DRAFT_KEY;
  memoryDraftFallback.delete(key);
  const db = await openStudioDraftDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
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
