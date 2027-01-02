import { registerDynamicAnvaFonts, type BoardTextFontOption } from '../data/boardFonts';
import { getApiBaseUrl } from './accountAuth';

export interface AnvaFontEntry {
  id: `anva-font:${string}`;
  label: string;
  fileName: string;
  cssFamily: string;
  url: string;
}

const listeners = new Set<() => void>();
let catalogList: AnvaFontEntry[] = [];
const byId = new Map<string, AnvaFontEntry>();
const byCssFamily = new Map<string, AnvaFontEntry>();
const loadedFonts = new Set<string>();
const loadPromises = new Map<string, Promise<boolean>>();
let catalogPromise: Promise<AnvaFontEntry[]> | null = null;
let catalogFetched = false;
let lastCatalogAttemptAt = 0;

function notifyListeners(): void {
  for (const cb of listeners) {
    try {
      cb();
    } catch {
      // ignore listener errors
    }
  }
}

export function isAnvaFontCatalogLoaded(): boolean {
  return catalogFetched;
}

export function subscribeAnvaFonts(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getAnvaFontEntries(): AnvaFontEntry[] {
  return catalogList;
}

export function isAnvaCustomFontId(value: string | undefined): value is `anva-font:${string}` {
  return typeof value === 'string' && value.startsWith('anva-font:');
}

export async function loadAnvaFontCatalog(force = false): Promise<AnvaFontEntry[]> {
  if (catalogList.length > 0) return catalogList;
  if (catalogPromise) return catalogPromise;
  const minRetryIntervalMs = force ? 1_500 : 10_000;
  if (catalogFetched && Date.now() - lastCatalogAttemptAt < minRetryIntervalMs) {
    return catalogList;
  }

  lastCatalogAttemptAt = Date.now();
  catalogPromise = (async () => {
    try {
      const apiBase = getApiBaseUrl();
      const endpoints = [`${apiBase}/anva-fonts/anva`, `${apiBase}/api/fonts/anva`];
      let fonts: AnvaFontEntry[] = [];
      for (const endpoint of endpoints) {
        try {
          const res = await fetch(endpoint, {
            method: 'GET',
            credentials: 'same-origin',
          });
          if (!res.ok) continue;
          const payload = (await res.json()) as { fonts?: AnvaFontEntry[] };
          const list = Array.isArray(payload?.fonts) ? payload.fonts : [];
          if (list.length > 0) {
            fonts = list;
            break;
          }
        } catch {
          // Try next fallback endpoint
        }
      }
      catalogList = fonts;
      byId.clear();
      byCssFamily.clear();
      const boardOptions: BoardTextFontOption[] = [];
      for (const entry of fonts) {
        if (!entry?.id || !entry?.url || !entry?.cssFamily) continue;
        byId.set(entry.id, entry);
        byCssFamily.set(entry.cssFamily, entry);
        boardOptions.push({
          id: entry.id,
          label: entry.label,
          description: 'Bộ sưu tập Font Anva',
          descriptionEn: 'Anva Font Collection',
          category: 'anva',
          isWebStyle: false,
          cssFamily: `'${entry.cssFamily}', sans-serif`,
          className: '',
        });
      }
      registerDynamicAnvaFonts(boardOptions);
      return catalogList;
    } catch {
      return [];
    } finally {
      catalogFetched = true;
      catalogPromise = null;
      notifyListeners();
    }
  })();

  return catalogPromise;
}

function resolveEntry(idOrCssFamily: string): AnvaFontEntry | undefined {
  const direct = byId.get(idOrCssFamily) ?? byCssFamily.get(idOrCssFamily);
  if (direct) return direct;
  // Support matching CSS font-family strings like `'AnvaFont_foo', sans-serif`.
  const match = idOrCssFamily.match(/AnvaFont_[a-z0-9_]+/i);
  if (match) {
    return byCssFamily.get(match[0]);
  }
  return undefined;
}

export async function ensureAnvaFontLoaded(idOrCssFamily: string): Promise<boolean> {
  if (typeof document === 'undefined' || typeof FontFace === 'undefined') return false;
  if (!idOrCssFamily) return false;
  if (catalogList.length === 0) {
    await loadAnvaFontCatalog();
  }
  const entry = resolveEntry(idOrCssFamily);
  if (!entry) return false;
  if (loadedFonts.has(entry.id)) return true;

  const existing = loadPromises.get(entry.id);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const apiBase = getApiBaseUrl();
      const face = new FontFace(entry.cssFamily, `url("${apiBase}${entry.url}")`);
      const loaded = await face.load();
      document.fonts.add(loaded);
      loadedFonts.add(entry.id);
      notifyListeners();
      return true;
    } catch {
      return false;
    } finally {
      loadPromises.delete(entry.id);
    }
  })();

  loadPromises.set(entry.id, promise);
  return promise;
}
