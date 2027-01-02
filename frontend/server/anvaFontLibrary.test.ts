import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import express from 'express';
import {
  createAnvaFontRouter,
  formatAnvaFontLabel,
  resolveAnvaFontDirectoryCandidates,
  SAFE_ANVA_CUSTOM_FONT_RE,
  scanAnvaFontDirectory,
  stripLegacySlidePrefix,
  toAnvaFontId,
} from './anvaFontLibrary.ts';
import { sanitizeTextItemPayload } from './inputSanitizer.ts';

describe('anvaFontLibrary', () => {
  it('stripLegacySlidePrefix removes #9Slide prefixes with or without trailing space', () => {
    assert.equal(stripLegacySlidePrefix('#9Slide03 Arima Madurai Bold.ttf'), 'Arima Madurai Bold.ttf');
    assert.equal(stripLegacySlidePrefix('#9Slide05PLATINUS SCRIPT PRO_1.ttf'), 'PLATINUS SCRIPT PRO_1.ttf');
    assert.equal(stripLegacySlidePrefix('#9slide07  SVN-Appleberry_0.ttf'), 'SVN-Appleberry_0.ttf');
    assert.equal(stripLegacySlidePrefix('Montserrat.ttf'), 'Montserrat.ttf');
  });

  it('formatAnvaFontLabel cleans extensions, legacy prefix, and numeric copy suffixes', () => {
    assert.equal(formatAnvaFontLabel('SVN-Appleberry_0.ttf'), 'SVN-Appleberry');
    assert.equal(formatAnvaFontLabel('#9Slide03 BEBAS NEUE BOLD_1.ttf'), 'BEBAS NEUE BOLD');
    assert.equal(formatAnvaFontLabel('Nokia (2).ttf'), 'Nokia (2)');
  });

  it('toAnvaFontId creates unique, safe ASCII slugs matching SAFE_ANVA_CUSTOM_FONT_RE', () => {
    const used = new Set<string>();
    const id1 = toAnvaFontId('Arima Madurai Bold', used);
    const id2 = toAnvaFontId('Arima Madurai Bold', used);
    assert.equal(id1, 'anva-font:arima-madurai-bold');
    assert.equal(id2, 'anva-font:arima-madurai-bold-2');
    assert.ok(SAFE_ANVA_CUSTOM_FONT_RE.test(id1));
    assert.ok(SAFE_ANVA_CUSTOM_FONT_RE.test(id2));
  });

  it('resolveAnvaFontDirectoryCandidates orders ANVA_FONT_DIR, ANVA_DATA_DIR, APP_DB_PATH, baseDir, and sibling data', () => {
    const baseDir = path.resolve('/srv/anva-app');
    const customDir = path.resolve('/opt/fonts');
    const dataDir = path.resolve('/mnt/anva-data');
    const dbPath = path.resolve('/mnt/vps/data/anva-world.db');

    const candidates = resolveAnvaFontDirectoryCandidates(baseDir, {
      ANVA_FONT_DIR: customDir,
      ANVA_DATA_DIR: dataDir,
      APP_DB_PATH: dbPath,
    });
    assert.equal(candidates[0], customDir);
    assert.equal(candidates[1], path.join(dataDir, 'Font Anva'));
    assert.equal(candidates[2], path.join(path.dirname(dbPath), 'Font Anva'));
    assert.ok(candidates.includes(path.resolve(baseDir, 'data', 'Font Anva')));
    assert.ok(candidates.includes(path.resolve(baseDir, '..', 'data', 'Font Anva')));
  });

  it('scanAnvaFontDirectory finds nested fonts and serves pure ASCII /api/fonts/id/:slug URLs', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-font-test-'));
    try {
      const nested = path.join(tmpRoot, 'Font Anva');
      fs.mkdirSync(nested, { recursive: true });
      fs.writeFileSync(path.join(tmpRoot, 'Bebas Neue Bold_1.ttf'), 'fake');
      fs.writeFileSync(path.join(nested, 'A&S Heartbeat (2).ttf'), 'fake');

      const { entries, byId, byFileName } = scanAnvaFontDirectory(tmpRoot);
      assert.equal(entries.length, 2);
      assert.equal(byId.size, 2);
      assert.equal(byFileName.size, 2);
      for (const entry of entries) {
        assert.match(entry.url, /^\/api\/fonts\/id\/[a-z0-9-]+$/);
        const slug = entry.id.slice('anva-font:'.length);
        assert.ok(byId.has(slug));
      }
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('scanAnvaFontDirectory reads local data/Font Anva without #9Slide leftovers', () => {
    const fontDir = path.resolve(process.cwd(), 'data', 'Font Anva');
    if (!fs.existsSync(fontDir)) return;
    const { entries, byId, byFileName } = scanAnvaFontDirectory(fontDir);
    assert.ok(entries.length >= 800);
    assert.equal(entries.length, byId.size);
    assert.equal(entries.length, byFileName.size);
    for (const entry of entries) {
      assert.ok(SAFE_ANVA_CUSTOM_FONT_RE.test(entry.id), `Invalid font id: ${entry.id}`);
      assert.match(entry.url, /^\/api\/fonts\/id\/[a-z0-9-]+$/);
      assert.equal(/#9slide/i.test(entry.label), false, `Legacy prefix left in label: ${entry.label}`);
      assert.equal(/#9slide/i.test(entry.fileName), false, `Legacy prefix left in filename: ${entry.fileName}`);
    }
  });

  it('sanitizeTextItemPayload accepts valid anva-font IDs and rejects unsafe strings', () => {
    const valid = sanitizeTextItemPayload(
      {
        id: 'txt-1',
        x: 100,
        y: 100,
        width: 240,
        text: 'Hello',
        fontSize: 24,
        fontFamily: 'anva-font:arima-madurai-bold',
      },
      'u1',
      'Tester'
    );
    assert.ok(valid);
    assert.equal(valid.fontFamily, 'anva-font:arima-madurai-bold');

    const unsafe = sanitizeTextItemPayload(
      {
        id: 'txt-2',
        x: 100,
        y: 100,
        width: 240,
        text: 'Hello',
        fontSize: 24,
        fontFamily: 'anva-font:../etc/passwd',
      },
      'u1',
      'Tester'
    );
    assert.ok(unsafe);
    assert.equal(unsafe.fontFamily, 'sans');
  });

  it('resolveAnvaFontDirectoryCandidates supports actualDbPath, fallback folder names, sibling Font Anva, and direct data root', () => {
    const baseDir = path.resolve('/srv/anva-app');
    const actualDbPath = path.resolve('/opt/vps/data/anva-world.db');
    const dataRoot = path.dirname(actualDbPath);

    const candidates = resolveAnvaFontDirectoryCandidates(baseDir, {}, actualDbPath);
    assert.equal(candidates[0], path.join(dataRoot, 'Font Anva'));
    assert.ok(candidates.includes(path.join(dataRoot, 'Fonts')));
    assert.ok(candidates.includes(path.resolve(dataRoot, '..', 'Font Anva')));
    assert.ok(candidates.includes(dataRoot));
    assert.ok(candidates.includes(path.resolve(baseDir, 'public', 'fonts')));
  });

  it('scanAnvaFontDirectory discovers fonts nested up to depth 4 and skips ignored folders', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-font-depth-'));
    try {
      const deepDir = path.join(tmpRoot, 'pack', 'vietnamese', 'display', 'bold');
      const ignoredDir = path.join(tmpRoot, 'models', 'nsfw');
      fs.mkdirSync(deepDir, { recursive: true });
      fs.mkdirSync(ignoredDir, { recursive: true });
      fs.writeFileSync(path.join(deepDir, 'Anva Display.ttf'), 'fake');
      fs.writeFileSync(path.join(ignoredDir, 'Ignored.ttf'), 'fake');

      const { entries } = scanAnvaFontDirectory(tmpRoot);
      assert.equal(entries.length, 1);
      assert.equal(entries[0].label, 'Anva Display');
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('createAnvaFontRouter emits mount-relative URLs and sets no-store when empty', async () => {
    const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-font-empty-'));
    const filledDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-font-filled-'));
    fs.writeFileSync(path.join(filledDir, 'TestSans.ttf'), 'fake');

    const app = express();
    app.use('/anva-fonts-empty', createAnvaFontRouter([emptyDir]));
    app.use('/anva-fonts', createAnvaFontRouter([filledDir]));

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      const base = `http://127.0.0.1:${addr.port}`;

      const emptyRes = await fetch(`${base}/anva-fonts-empty/anva`);
      assert.equal(emptyRes.status, 200);
      assert.equal(emptyRes.headers.get('cache-control'), 'no-store');
      const emptyBody = (await emptyRes.json()) as { fonts: unknown[]; total: number };
      assert.equal(emptyBody.total, 0);

      const filledRes = await fetch(`${base}/anva-fonts/anva`);
      assert.equal(filledRes.status, 200);
      assert.equal(filledRes.headers.get('cache-control'), 'public, max-age=60');
      const filledBody = (await filledRes.json()) as {
        fonts: Array<{ url: string; label: string }>;
        total: number;
      };
      assert.equal(filledBody.total, 1);
      assert.equal(filledBody.fonts[0].label, 'TestSans');
      assert.equal(filledBody.fonts[0].url, '/anva-fonts/id/testsans');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(emptyDir, { recursive: true, force: true });
      fs.rmSync(filledDir, { recursive: true, force: true });
    }
  });
});
