import fs from 'node:fs';
import path from 'node:path';
import { Router, type Request, type Response } from 'express';

export interface AnvaFontCatalogEntry {
  id: `anva-font:${string}`;
  label: string;
  fileName: string;
  cssFamily: string;
  url: string;
}

const SUPPORTED_FONT_EXTS = new Set(['.ttf', '.otf', '.woff', '.woff2']);
const EXT_CONTENT_TYPE: Record<string, string> = {
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

export const SAFE_ANVA_CUSTOM_FONT_RE = /^anva-font:[a-z0-9][a-z0-9_-]{0,95}$/;

export function stripLegacySlidePrefix(name: string): string {
  return name.replace(/^#9slide\d*\s*/i, '').trim();
}

export function formatAnvaFontLabel(fileName: string): string {
  const ext = path.extname(fileName);
  const stem = ext ? fileName.slice(0, -ext.length) : fileName;
  const withoutPrefix = stripLegacySlidePrefix(stem);
  // Strip trailing copy suffixes like _0, _1, _2 unless that's the entire name.
  const cleaned = withoutPrefix
    .replace(/_[0-9]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || withoutPrefix || stem;
}

export function toAnvaFontId(baseSlugSource: string, usedIds: Set<string>): `anva-font:${string}` {
  const normalized = baseSlugSource
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const base = (normalized || 'font').slice(0, 76);
  let slug = base;
  let n = 2;
  while (usedIds.has(`anva-font:${slug}`)) {
    const suffix = `-${n}`;
    slug = `${base.slice(0, Math.max(1, 76 - suffix.length))}${suffix}`;
    n += 1;
  }
  const id = `anva-font:${slug}` as `anva-font:${string}`;
  usedIds.add(id);
  return id;
}

const SKIP_FONT_SCAN_DIRS = new Set([
  'node_modules',
  '.git',
  'models',
  'dist',
  'vps-database',
]);

const ARCHIVE_FONT_EXTS = new Set(['.zip', '.rar', '.7z']);
const FALLBACK_FONT_SUBDIRS = [
  'FontAnva',
  'font-anva',
  'Fonts',
  'Font',
  'Anva Font',
  'Anva Fonts',
];

export function resolveAnvaFontDirectoryCandidates(
  baseDir: string,
  env: NodeJS.ProcessEnv = process.env,
  actualDbPath?: string
): string[] {
  const rawCandidates: string[] = [];
  const dataRoots: string[] = [];

  if (env.ANVA_FONT_DIR?.trim()) {
    rawCandidates.push(path.resolve(env.ANVA_FONT_DIR.trim()));
  }
  if (env.ANVA_DATA_DIR?.trim()) {
    const dataDir = path.resolve(env.ANVA_DATA_DIR.trim());
    dataRoots.push(dataDir);
    rawCandidates.push(path.resolve(dataDir, 'Font Anva'));
  }
  const dbPath = (
    (actualDbPath && actualDbPath !== ':memory:' ? actualDbPath : '') ||
    env.APP_DB_PATH ||
    env.VPS_DB_PATH ||
    ''
  ).trim();
  if (dbPath) {
    const dbDir = path.resolve(path.dirname(dbPath));
    dataRoots.push(dbDir);
    rawCandidates.push(path.resolve(dbDir, 'Font Anva'));
  }

  const baseDataDirs = [
    path.resolve(baseDir, 'data'),
    path.resolve(baseDir, '..', 'data'),
    path.resolve(baseDir, '..', '..', 'data'),
    path.resolve(process.cwd(), 'data'),
    path.resolve(process.cwd(), '..', 'data'),
  ];
  for (const dataDir of baseDataDirs) {
    dataRoots.push(dataDir);
    rawCandidates.push(path.resolve(dataDir, 'Font Anva'));
  }

  // Fallback folder-name variants, sibling folders, and direct data roots
  for (const dataRoot of dataRoots) {
    for (const sub of FALLBACK_FONT_SUBDIRS) {
      rawCandidates.push(path.resolve(dataRoot, sub));
    }
    rawCandidates.push(
      path.resolve(dataRoot, '..', 'Font Anva'),
      path.resolve(dataRoot, '..', 'Fonts'),
      dataRoot
    );
  }
  rawCandidates.push(path.resolve(baseDir, 'public', 'fonts'));

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const candidate of rawCandidates) {
    const key = process.platform === 'win32' ? candidate.toLowerCase() : candidate;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(candidate);
    }
  }
  return unique;
}

function collectFontFiles(
  dir: string,
  depth: number,
  maxDepth: number,
  out: string[],
  visitedDirs: Set<string> = new Set()
): void {
  if (depth > maxDepth || !fs.existsSync(dir)) return;
  let realDir: string;
  try {
    realDir = fs.realpathSync(dir);
  } catch {
    return;
  }
  const visitKey = process.platform === 'win32' ? realDir.toLowerCase() : realDir;
  if (visitedDirs.has(visitKey)) return;
  visitedDirs.add(visitKey);

  let dirEntries: fs.Dirent[];
  try {
    dirEntries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of dirEntries) {
    const fullPath = path.join(dir, entry.name);
    let isFile = entry.isFile();
    let isDir = entry.isDirectory();
    if (entry.isSymbolicLink()) {
      try {
        const stat = fs.statSync(fullPath);
        isFile = stat.isFile();
        isDir = stat.isDirectory();
      } catch {
        continue;
      }
    }
    if (isFile && SUPPORTED_FONT_EXTS.has(path.extname(entry.name).toLowerCase())) {
      out.push(fullPath);
    } else if (isDir && depth < maxDepth && !SKIP_FONT_SCAN_DIRS.has(entry.name.toLowerCase())) {
      collectFontFiles(fullPath, depth + 1, maxDepth, out, visitedDirs);
    }
  }
}

function directoryHasFonts(dir: string): boolean {
  if (!dir || !fs.existsSync(dir)) return false;
  const probe: string[] = [];
  try {
    collectFontFiles(dir, 0, 4, probe);
  } catch {
    return false;
  }
  return probe.length > 0;
}

function findArchiveHint(candidates: readonly string[]): string | null {
  for (const candidate of candidates) {
    if (!candidate || !fs.existsSync(candidate)) continue;
    try {
      const entries = fs.readdirSync(candidate, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isFile() && ARCHIVE_FONT_EXTS.has(path.extname(entry.name).toLowerCase())) {
          return path.join(candidate, entry.name);
        }
      }
    } catch {
      // ignore unreadable dirs
    }
  }
  return null;
}

export function pickBestAnvaFontDirectory(candidates: readonly string[]): string {
  if (candidates.length === 0) return '';
  for (const candidate of candidates) {
    if (directoryHasFonts(candidate)) {
      return candidate;
    }
  }
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

export function scanAnvaFontDirectory(fontDir: string): {
  entries: AnvaFontCatalogEntry[];
  byId: Map<string, string>;
  byFileName: Map<string, string>;
} {
  const entries: AnvaFontCatalogEntry[] = [];
  const byId = new Map<string, string>();
  const byFileName = new Map<string, string>();
  if (!fontDir || !fs.existsSync(fontDir)) {
    return { entries, byId, byFileName };
  }

  const foundPaths: string[] = [];
  collectFontFiles(fontDir, 0, 4, foundPaths);
  foundPaths.sort((a, b) =>
    path.basename(a).localeCompare(path.basename(b), 'en', { sensitivity: 'base' })
  );

  const usedIds = new Set<string>();
  const resolvedBase = path.resolve(fontDir);
  const resolvedPrefix =
    process.platform === 'win32'
      ? (resolvedBase + path.sep).toLowerCase()
      : resolvedBase + path.sep;
  const resolvedBaseCmp = process.platform === 'win32' ? resolvedBase.toLowerCase() : resolvedBase;

  for (const rawPath of foundPaths) {
    const fullPath = path.resolve(rawPath);
    const fullPathCmp = process.platform === 'win32' ? fullPath.toLowerCase() : fullPath;
    if (!fullPathCmp.startsWith(resolvedPrefix) && fullPathCmp !== resolvedBaseCmp) {
      continue;
    }
    const fileName = path.basename(fullPath);
    const label = formatAnvaFontLabel(fileName);
    const id = toAnvaFontId(label, usedIds);
    const slug = id.slice('anva-font:'.length);
    const cssFamily = `AnvaFont_${slug.replace(/-/g, '_')}`;
    entries.push({
      id,
      label,
      fileName,
      cssFamily,
      url: `/api/fonts/id/${encodeURIComponent(slug)}`,
    });
    byId.set(slug, fullPath);
    if (!byFileName.has(fileName)) {
      byFileName.set(fileName, fullPath);
    }
  }

  return { entries, byId, byFileName };
}

function sendFontFile(res: Response, resolvedPath: string | undefined): void {
  if (!resolvedPath || !fs.existsSync(resolvedPath)) {
    res.status(404).json({ error: 'Font not found' });
    return;
  }
  const ext = path.extname(resolvedPath).toLowerCase();
  const contentType = EXT_CONTENT_TYPE[ext] ?? 'application/octet-stream';
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(resolvedPath);
}

export function createAnvaFontRouter(baseDirOrCandidates: string | readonly string[]): Router {
  const router = Router();
  const candidates =
    typeof baseDirOrCandidates === 'string'
      ? [baseDirOrCandidates]
      : [...baseDirOrCandidates];

  let activeDir = '';
  let lastMtimeMs = -1;
  let lastEmptyCheckAt = 0;
  let cachedEntries: AnvaFontCatalogEntry[] = [];
  let cachedById = new Map<string, string>();
  let cachedByFileName = new Map<string, string>();

  const performScan = (dir: string, logResult = false) => {
    const scanned = scanAnvaFontDirectory(dir);
    activeDir = dir;
    cachedEntries = scanned.entries;
    cachedById = scanned.byId;
    cachedByFileName = scanned.byFileName;
    try {
      lastMtimeMs = dir && fs.existsSync(dir) ? fs.statSync(dir).mtimeMs : 0;
    } catch {
      lastMtimeMs = 0;
    }
    if (logResult) {
      if (cachedEntries.length > 0) {
        console.log(`[fonts] Loaded ${cachedEntries.length} Anva fonts from ${activeDir}`);
      } else {
        const archiveHint = findArchiveHint(candidates);
        const archiveNote = archiveHint
          ? ` Found archive file (${archiveHint}) — extract archive first.`
          : '';
        console.warn(
          `[fonts] No Anva font files found. Checked: ${candidates.join(' | ')}.${archiveNote} Set ANVA_FONT_DIR in .env to override.`
        );
      }
    }
  };

  const ensureCatalogFresh = () => {
    const now = Date.now();
    if (cachedEntries.length === 0) {
      if (now - lastEmptyCheckAt < 3_000) return;
      lastEmptyCheckAt = now;
      const nextDir = pickBestAnvaFontDirectory(candidates);
      performScan(nextDir, directoryHasFonts(nextDir));
      return;
    }

    let mtimeMs = 0;
    try {
      if (activeDir && fs.existsSync(activeDir)) {
        mtimeMs = fs.statSync(activeDir).mtimeMs;
      }
    } catch {
      mtimeMs = 0;
    }
    if (mtimeMs !== lastMtimeMs) {
      performScan(activeDir, false);
    }
  };

  // Initial scan on router creation for instant startup logs.
  performScan(pickBestAnvaFontDirectory(candidates), true);
  lastEmptyCheckAt = Date.now();

  router.get('/anva', (req: Request, res: Response) => {
    ensureCatalogFresh();
    const urlBase = (req.baseUrl || '/api/fonts').replace(/\/+$/, '');
    const fonts = cachedEntries.map((entry) => {
      const slug = entry.id.slice('anva-font:'.length);
      return {
        ...entry,
        url: `${urlBase}/id/${encodeURIComponent(slug)}`,
      };
    });
    res.setHeader(
      'Cache-Control',
      fonts.length === 0 ? 'no-store' : 'public, max-age=60'
    );
    res.json({ fonts, total: fonts.length });
  });

  router.get('/id/:slug', (req: Request, res: Response) => {
    ensureCatalogFresh();
    const slug = typeof req.params.slug === 'string' ? req.params.slug.trim().toLowerCase() : '';
    sendFontFile(res, cachedById.get(slug));
  });

  router.get('/file/:fileName', (req: Request, res: Response) => {
    ensureCatalogFresh();
    const rawParam = typeof req.params.fileName === 'string' ? req.params.fileName : '';
    let resolvedPath = cachedByFileName.get(rawParam);
    if (!resolvedPath) {
      try {
        resolvedPath = cachedByFileName.get(decodeURIComponent(rawParam));
      } catch {
        res.status(400).json({ error: 'Invalid font filename' });
        return;
      }
    }
    sendFontFile(res, resolvedPath);
  });

  return router;
}
