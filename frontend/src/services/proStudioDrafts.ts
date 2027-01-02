import type { LiveFilterInstance } from '../studio/filterEngine';
import type { ProLayerMeta } from '../utils/proStudioLogic';

export interface ProStudioDraftLayer {
  meta: ProLayerMeta;
  dataUrl: string;
}

export interface ProStudioDraftRecord {
  id: string;
  version?: number;
  projectName?: string;
  width: number;
  height: number;
  activeLayerId: string;
  fgColor: string;
  bgColor: string;
  paperId?: string;
  layerFilters?: Record<string, LiveFilterInstance[]>;
  layers: ProStudioDraftLayer[];
  savedAt: string;
}

export function serializeStudioProjectFile(record: ProStudioDraftRecord): string {
  return JSON.stringify(
    {
      format: 'anva-studio-project',
      schemaVersion: 2,
      id: record.id || 'project',
      projectName: record.projectName || 'Anva Studio Project',
      width: record.width,
      height: record.height,
      activeLayerId: record.activeLayerId,
      fgColor: record.fgColor,
      bgColor: record.bgColor,
      paperId: record.paperId || 'none',
      layerFilters: record.layerFilters ?? {},
      layers: record.layers,
      savedAt: record.savedAt || new Date().toISOString(),
    },
    null,
    2
  );
}

export function parseStudioProjectFile(rawJson: string): ProStudioDraftRecord | null {
  if (!rawJson || typeof rawJson !== 'string') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.layers) || obj.layers.length === 0) return null;

  const validLayers: ProStudioDraftLayer[] = [];
  for (const item of obj.layers) {
    if (!item || typeof item !== 'object') continue;
    const layerObj = item as Record<string, unknown>;
    const meta = layerObj.meta as ProLayerMeta | undefined;
    const dataUrl = typeof layerObj.dataUrl === 'string' ? layerObj.dataUrl : '';
    if (!meta || typeof meta !== 'object' || typeof meta.id !== 'string' || !meta.id.trim()) {
      continue;
    }
    validLayers.push({
      meta: {
        id: meta.id,
        name: typeof meta.name === 'string' && meta.name.trim() ? meta.name.trim() : 'Layer',
        visible: meta.visible !== false,
        locked: Boolean(meta.locked),
        alphaLock: Boolean(meta.alphaLock),
        clipped: Boolean(meta.clipped),
        isReference: Boolean(meta.isReference),
        opacity: Number.isFinite(meta.opacity) ? Math.max(0, Math.min(1, meta.opacity)) : 1,
        blendMode: meta.blendMode || 'source-over',
      },
      dataUrl,
    });
  }
  if (validLayers.length === 0) return null;

  const width =
    typeof obj.width === 'number' && Number.isFinite(obj.width)
      ? Math.max(256, Math.min(4096, Math.round(obj.width)))
      : 1280;
  const height =
    typeof obj.height === 'number' && Number.isFinite(obj.height)
      ? Math.max(256, Math.min(4096, Math.round(obj.height)))
      : 800;

  const activeLayerId =
    typeof obj.activeLayerId === 'string' &&
    validLayers.some((l) => l.meta.id === obj.activeLayerId)
      ? obj.activeLayerId
      : validLayers[validLayers.length - 1].meta.id;

  const layerFilters =
    obj.layerFilters && typeof obj.layerFilters === 'object' && !Array.isArray(obj.layerFilters)
      ? (obj.layerFilters as Record<string, LiveFilterInstance[]>)
      : undefined;

  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : 'default',
    version: 2,
    projectName:
      typeof obj.projectName === 'string' && obj.projectName.trim()
        ? obj.projectName.trim()
        : undefined,
    width,
    height,
    activeLayerId,
    fgColor: typeof obj.fgColor === 'string' && obj.fgColor.trim() ? obj.fgColor : '#111827',
    bgColor: typeof obj.bgColor === 'string' && obj.bgColor.trim() ? obj.bgColor : '#FFFFFF',
    paperId: typeof obj.paperId === 'string' && obj.paperId.trim() ? obj.paperId : 'none',
    layerFilters,
    layers: validLayers,
    savedAt:
      typeof obj.savedAt === 'string' && obj.savedAt.trim()
        ? obj.savedAt
        : new Date().toISOString(),
  };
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
    version: 2,
    projectName: draft.projectName,
    width: draft.width,
    height: draft.height,
    activeLayerId: draft.activeLayerId,
    fgColor: draft.fgColor,
    bgColor: draft.bgColor,
    paperId: draft.paperId,
    layerFilters: draft.layerFilters,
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
