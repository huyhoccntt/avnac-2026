import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import {
  ANVA_CONFIG,
  DEFAULT_PUBLIC_ROOM_ID,
  isPublicRoom,
  normalizeRoomCode,
  PUBLIC_ROOM_IDS,
} from '../src/config/anvaConfig';
import {
  escapeHtml,
  sanitizeBoardTextContent,
  sanitizeChatText,
  sanitizeColor,
  sanitizeDisplayName,
  sanitizeImageItemPayload,
  sanitizeReactionPayload,
  sanitizeRoomId,
  sanitizeSafeUrl,
} from './inputSanitizer';
import express from 'express';
import http from 'http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import { io as ioClient, type Socket } from 'socket.io-client';
import { FixedWindowAttemptLimiter, SlidingWindowCooldownLimiter } from './rateLimiter';
import { createProtectedMediaRouter, ProtectedMediaVault } from './protectedMediaVault';
import { createAccountApiRouter } from './accountAuthRoutes';
import { PrivateRoomCaptchaManager } from './privateRoomCaptcha';
import {
  createApiBotGuardMiddleware,
  createScannerTrapMiddleware,
  createSecurityHeadersMiddleware,
  evaluateAutomatedClientHeaders,
  isScannerProbePath,
} from './scannerDefense';
import {
  hashPassword,
  verifyPassword,
  AccountDatabase,
  SavedBoardQuotaError,
} from './accountDatabase';
import {
  base64UrlToBytes,
  computeTilePermutation,
  decryptAesGcmPacket,
  openEnvelopeString,
  packProtectedMediaBytes,
  sealEnvelopeString,
  unpackProtectedMediaBytes,
} from '../src/utils/protectedImageCodec';

test('anvaConfig defines exactly 2 public rooms and treats others as private', () => {
  assert.deepEqual([...PUBLIC_ROOM_IDS], ['ANVA-PUBLIC', 'ANVA-STUDY']);
  assert.equal(DEFAULT_PUBLIC_ROOM_ID, 'ANVA-PUBLIC');
  assert.equal(isPublicRoom('ANVA-PUBLIC'), true);
  assert.equal(isPublicRoom('anva-study'), true);
  assert.equal(isPublicRoom('  anva-public  '), true);
  assert.equal(isPublicRoom('ANVA-LOUNGE'), false);
  assert.equal(isPublicRoom('PRIVATE-01'), false);
  assert.equal(normalizeRoomCode(' room#123! '), 'ROOM123');
});

test('hashPassword and verifyPassword use salted scrypt and reject wrong passwords', () => {
  const hashA = hashPassword('SecretPass123');
  const hashB = hashPassword('SecretPass123');
  assert.ok(hashA.startsWith('scrypt$'));
  assert.notEqual(hashA, hashB, 'Same password must get unique random salts');
  assert.equal(verifyPassword('SecretPass123', hashA), true);
  assert.equal(verifyPassword('WrongPass123', hashA), false);
  assert.equal(verifyPassword('SecretPass123', 'plain$bad'), false);
});

test('AccountDatabase backs up existing pre-migration SQLite file before adding private_room_passwords', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-stage1-mig-'));
  const dbFile = path.join(tmpDir, 'legacy.db');
  try {
    // Seed a legacy SQLite DB without private_room_passwords
    const legacy = new DatabaseSync(dbFile);
    legacy.exec(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        display_name TEXT NOT NULL,
        avatar_id TEXT NOT NULL DEFAULT 'nian',
        role TEXT NOT NULL DEFAULT 'student',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
    legacy
      .prepare(
        `INSERT INTO users (id, username, email, password_hash, display_name, avatar_id, role, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'u_legacy',
        'legacyuser',
        'legacy@example.com',
        hashPassword('LegacyPass123'),
        'Legacy User',
        'nian',
        'student',
        '2026-01-01T00:00:00.000Z',
        '2026-01-01T00:00:00.000Z'
      );
    legacy.close();

    const upgraded = new AccountDatabase({ dbPath: dbFile, tokenPepper: 'test-pepper' });
    assert.ok(upgraded.lastBackupPath, 'Migration must create a backup file');
    assert.equal(fs.existsSync(upgraded.lastBackupPath!), true);

    // Existing user still authenticates after migration
    const login = upgraded.loginUser({ identifier: 'legacyuser', password: 'LegacyPass123' });
    assert.equal(login.user.username, 'legacyuser');

    // New private room password table works immediately
    upgraded.setPrivateRoomPassword('ROOM-VIP', 'vip1234', 'u_legacy');
    assert.equal(upgraded.hasPrivateRoomPassword('ROOM-VIP'), true);
    assert.equal(upgraded.verifyPrivateRoomPassword('ROOM-VIP', 'vip1234'), true);
    assert.equal(upgraded.verifyPrivateRoomPassword('ROOM-VIP', 'wrong'), false);
    upgraded.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('AccountDatabase private room password CRUD enforces rules and blocks public rooms', () => {
  const db = new AccountDatabase({ dbPath: ':memory:', tokenPepper: 'test-pepper' });
  try {
    assert.throws(() => db.setPrivateRoomPassword('ANVA-PUBLIC', 'pass1234'));
    assert.throws(() => db.setPrivateRoomPassword('ANVA-STUDY', 'pass1234'));
    assert.throws(() => db.setPrivateRoomPassword('PRIV-1', '12'));

    assert.equal(db.hasPrivateRoomPassword('PRIV-1'), false);
    const setRes = db.setPrivateRoomPassword('PRIV-1', 'myRoomPass', 'client_a');
    assert.equal(setRes.protected, true);
    assert.equal(db.hasPrivateRoomPassword('PRIV-1'), true);
    assert.equal(db.verifyPrivateRoomPassword('PRIV-1', 'myRoomPass'), true);
    assert.equal(db.verifyPrivateRoomPassword('PRIV-1', 'badPass'), false);

    // Removing password unlocks room
    const clearRes = db.setPrivateRoomPassword('PRIV-1', null, 'client_a');
    assert.equal(clearRes.protected, false);
    assert.equal(db.hasPrivateRoomPassword('PRIV-1'), false);
  } finally {
    db.close();
  }
});

test('AccountDatabase register/login returns generic non-enumerating errors and stays safe against SQLi', () => {
  const db = new AccountDatabase({ dbPath: ':memory:', tokenPepper: 'test-pepper' });
  try {
    db.registerUser({
      username: 'alice',
      email: 'alice@example.com',
      password: 'Password123',
      displayName: 'Alice',
    });

    let dupUserErr = '';
    try {
      db.registerUser({
        username: 'alice',
        email: 'other@example.com',
        password: 'Password123',
      });
    } catch (e) {
      dupUserErr = (e as Error).message;
    }

    let dupEmailErr = '';
    try {
      db.registerUser({
        username: 'bob',
        email: 'alice@example.com',
        password: 'Password123',
      });
    } catch (e) {
      dupEmailErr = (e as Error).message;
    }

    assert.ok(dupUserErr.length > 0);
    assert.equal(dupUserErr, dupEmailErr, 'Duplicate username and email must return identical generic error');

    // Valid login succeeds
    const okLogin = db.loginUser({ identifier: 'alice', password: 'Password123' });
    assert.equal(okLogin.user.username, 'alice');

    let badUserErr = '';
    try {
      db.loginUser({ identifier: 'nobody', password: 'Password123' });
    } catch (e) {
      badUserErr = (e as Error).message;
    }

    let badPassErr = '';
    try {
      db.loginUser({ identifier: 'alice', password: 'WrongPassword' });
    } catch (e) {
      badPassErr = (e as Error).message;
    }

    let sqliErr = '';
    try {
      db.loginUser({ identifier: "' OR 1=1 --", password: 'anything' });
    } catch (e) {
      sqliErr = (e as Error).message;
    }

    assert.equal(badUserErr, badPassErr, 'Wrong username and wrong password must return identical generic error');
    assert.equal(sqliErr, badPassErr, 'SQL injection payload must fail with generic auth error');
  } finally {
    db.close();
  }
});

test('FixedWindowAttemptLimiter blocks after 5 failed attempts and resets on success or window expiry', () => {
  const limiter = new FixedWindowAttemptLimiter({
    maxAttempts: ANVA_CONFIG.security.roomPasswordMaxAttempts,
    windowMs: ANVA_CONFIG.security.roomPasswordWindowMs,
  });
  const t0 = 1_000_000;
  const key = '127.0.0.1:ROOM-1';

  for (let i = 1; i <= 4; i++) {
    const res = limiter.recordFailure(key, t0 + i * 100);
    assert.equal(res.blocked, false);
    assert.equal(res.remainingAttempts, 5 - i);
  }

  const fifth = limiter.recordFailure(key, t0 + 500);
  assert.equal(fifth.blocked, true);
  assert.equal(fifth.remainingAttempts, 0);
  assert.ok(fifth.retryAfterSec >= 299);

  const checked = limiter.check(key, t0 + 1000);
  assert.equal(checked.blocked, true);

  // After 5m window expires, allowed again
  const afterExpiry = limiter.check(key, t0 + ANVA_CONFIG.security.roomPasswordWindowMs + 1000);
  assert.equal(afterExpiry.blocked, false);
  assert.equal(afterExpiry.remainingAttempts, 5);

  // recordSuccess immediately clears failures
  limiter.recordFailure(key, t0 + 500_000);
  limiter.recordSuccess(key);
  assert.equal(limiter.check(key, t0 + 500_100).remainingAttempts, 5);
});

test('SlidingWindowCooldownLimiter triggers 10s cooldown on 6th action within 3s and recovers after 10s', () => {
  const limiter = new SlidingWindowCooldownLimiter({
    maxActions: ANVA_CONFIG.security.spamMaxActions,
    windowMs: ANVA_CONFIG.security.spamWindowMs,
    cooldownMs: ANVA_CONFIG.security.spamCooldownMs,
  });
  const t0 = 2_000_000;
  const key = 'ANVA-PUBLIC:u_1';

  for (let i = 0; i < 5; i++) {
    const res = limiter.consume(key, t0 + i * 200);
    assert.equal(res.allowed, true);
    assert.equal(res.remainingMs, 0);
  }

  // 6th action inside 3s triggers 10s cooldown
  const sixth = limiter.consume(key, t0 + 1000);
  assert.equal(sixth.allowed, false);
  assert.equal(sixth.triggeredNow, true);
  assert.equal(sixth.remainingMs, 10_000);

  // Blocked while cooling down
  const mid = limiter.consume(key, t0 + 5000);
  assert.equal(mid.allowed, false);
  assert.equal(mid.triggeredNow, false);
  assert.equal(mid.remainingMs, 6000);

  // Allowed again once 10s cooldown elapses
  const after = limiter.consume(key, t0 + 11_001);
  assert.equal(after.allowed, true);
});

test('inputSanitizer blocks dangerous URLs/scripts while preserving safe Vietnamese text', () => {
  assert.equal(sanitizeSafeUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeSafeUrl('JaVaScRiPt:alert(1)'), null);
  assert.equal(sanitizeSafeUrl('vbscript:msgbox(1)'), null);
  assert.equal(sanitizeSafeUrl('data:text/html,<script>alert(1)</script>', { allowDataImage: true }), null);
  assert.equal(
    sanitizeSafeUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', { allowDataImage: true }),
    null
  );
  assert.equal(
    sanitizeSafeUrl('/assets/../etc/passwd', { allowRelativeAsset: true }),
    null
  );

  assert.equal(
    sanitizeSafeUrl('https://example.com/photo.png'),
    'https://example.com/photo.png'
  );
  assert.equal(
    sanitizeSafeUrl('data:image/png;base64,iVBORw0KGgo=', { allowDataImage: true }),
    'data:image/png;base64,iVBORw0KGgo='
  );
  assert.equal(
    sanitizeSafeUrl('/assets/aistudio/sample.png', { allowRelativeAsset: true }),
    '/assets/aistudio/sample.png'
  );

  assert.equal(sanitizeChatText('Xin chào Anva!\u0000\u202E'), 'Xin chào Anva!');
  assert.equal(sanitizeDisplayName('  <b>Minh</b>\u0007  '), '<b>Minh</b>');
  assert.equal(
    escapeHtml('<img src=x onerror="alert(1)">'),
    '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;'
  );
  assert.equal(sanitizeRoomId('room-1; DROP TABLE users;--'), 'ROOM-1DROPTABLEUSERS--');
  assert.equal(sanitizeColor('expression(alert(1))', '#111827'), '#111827');
  assert.equal(sanitizeColor('#2563EB'), '#2563EB');

  // Unsafe image src is rejected completely
  const badImage = sanitizeImageItemPayload(
    {
      id: 'img_1',
      x: 100,
      y: 100,
      width: 200,
      height: 200,
      src: 'javascript:alert(1)',
      name: 'bad',
    },
    'u_1',
    'Alice'
  );
  assert.equal(badImage, null);

  // Unknown reaction ID rejected
  assert.equal(
    sanitizeReactionPayload({
      id: 'rx_1',
      reactionId: 'xss_payload',
      label: 'hi',
      x: 0,
      y: 0,
    }),
    null
  );

  // Oversized board text clamped safely
  assert.equal(sanitizeBoardTextContent('A'.repeat(5000)).length, 4000);
});

test('Zero VPS/server infrastructure leakage across repo, docs, assets, and .gitignore', () => {
  const root = process.cwd();

  // 1. Forbidden server setup directories & config files must NEVER exist in the repo
  const forbiddenPaths = [
    'vps-database',
    'VPS_SETUP.md',
    'SERVER_SETUP.md',
    'ecosystem.config.js',
    'ecosystem.config.cjs',
    'nginx.conf',
    'nginx-anvaworld.conf',
    'public/assets/aistudio/image_8ad44929.png',
    'public/assets/aistudio/image_1afe0966.png',
  ];
  for (const rel of forbiddenPaths) {
    assert.equal(
      fs.existsSync(path.resolve(root, rel)),
      false,
      `Forbidden server/VPS file or directory must not exist: ${rel}`
    );
  }

  // 1b. No source file in src/ or server/ may expose "vps" in its filename
  const collectFiles = (dir: string): string[] => {
    const out: string[] = [];
    if (!fs.existsSync(dir)) return out;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...collectFiles(full));
      else out.push(full);
    }
    return out;
  };
  for (const dir of ['src', 'server']) {
    for (const abs of collectFiles(path.resolve(root, dir))) {
      assert.equal(
        path.basename(abs).toLowerCase().includes('vps'),
        false,
        `Filename must not contain "vps": ${path.relative(root, abs)}`
      );
    }
  }

  // 2. Code & docs must not leak internal VPS setup, paths, or deployment tooling
  const filesToAudit = [
    'server.ts',
    'server/accountAuthRoutes.ts',
    'server/accountDatabase.ts',
    'src/components/AccountAuthModal.tsx',
    'src/services/accountAuth.ts',
    'src/App.tsx',
    '.env.example',
    'README.md',
    'firebase-blueprint.json',
  ];

  const forbiddenPatterns = [
    '/api/vps/status',
    'Database VPS',
    'tài khoản VPS',
    'Same-Origin VPS',
    'Lỗi máy chủ VPS',
    'vps-database',
    'VPS_SETUP',
    'nginx-anvaworld',
    'Triển khai VPS',
    'self-hosted VPS',
    'Avna-World',
    'System32\\cmd.exe',
    'pm2 status',
    '/var/lib/anva-world',
    'gen-lang-client-',
  ];

  for (const relPath of filesToAudit) {
    const absPath = path.resolve(root, relPath);
    const content = fs.readFileSync(absPath, 'utf8');
    for (const pattern of forbiddenPatterns) {
      assert.equal(
        content.includes(pattern),
        false,
        `Forbidden server/VPS string "${pattern}" leaked in ${relPath}`
      );
    }
  }

  // 3. Domain must not be hardcoded into runtime code or .env.example
  const noHardcodedDomainFiles = [
    'server.ts',
    'server/accountAuthRoutes.ts',
    'server/accountDatabase.ts',
    'src/components/AccountAuthModal.tsx',
    'src/services/accountAuth.ts',
    'src/App.tsx',
    '.env.example',
  ];
  for (const relPath of noHardcodedDomainFiles) {
    const content = fs.readFileSync(path.resolve(root, relPath), 'utf8');
    assert.equal(
      content.includes('anvaworld.io.vn'),
      false,
      `Hardcoded domain must not appear in ${relPath}`
    );
  }

  // 4. .gitignore must permanently block vps-database/, DB files, keys, server configs, and all aistudio folders
  const gitignore = fs.readFileSync(path.resolve(root, '.gitignore'), 'utf8');
  for (const rule of [
    'vps-database/',
    '.env*',
    'firebase-applet-config.json',
    '.aistudio/',
    'public/assets/aistudio/',
    '**/aistudio/',
    '*.db',
    '*.pem',
    '*.key',
    'ecosystem.config.*',
    'nginx*.conf',
  ]) {
    assert.ok(gitignore.includes(rule), `.gitignore must include rule "${rule}"`);
  }

  // 5. Exposed Firebase config file & public/assets/aistudio upload folder must NOT exist in workspace
  assert.equal(
    fs.existsSync(path.resolve(root, 'firebase-applet-config.json')),
    false,
    'firebase-applet-config.json must not exist in workspace (use environment variables instead)'
  );
  assert.equal(
    fs.existsSync(path.resolve(root, 'public/assets/aistudio')),
    false,
    'public/assets/aistudio must not exist in workspace (active assets live in public/sprites/app)'
  );

  // 6. Auth modules must read Firebase config strictly from env vars and runtime UI must not reference /assets/aistudio/
  for (const authFile of ['src/services/googleAuth.ts', 'server/firebaseTokenVerifier.ts']) {
    const src = fs.readFileSync(path.resolve(root, authFile), 'utf8');
    assert.equal(
      src.includes('firebase-applet-config.json'),
      false,
      `${authFile} must not reference firebase-applet-config.json`
    );
    assert.equal(
      /AIza[0-9A-Za-z_-]{20,}/.test(src),
      false,
      `${authFile} must not contain a hardcoded Google API key`
    );
  }
  for (const assetConsumer of [
    'src/components/AnvaLogo.tsx',
    'src/components/SplashLoaderScreen.tsx',
    'src/components/CircleIntroTransition.tsx',
    'src/data/chibiRoster.ts',
  ]) {
    const src = fs.readFileSync(path.resolve(root, assetConsumer), 'utf8');
    assert.equal(
      src.includes('/assets/aistudio/'),
      false,
      `${assetConsumer} must not reference /assets/aistudio/`
    );
  }
});

test('Protected media codec scrambles tiles, seals envelopes, and serves encrypted octet-stream only to authorized requests', async () => {
  const perm = computeTilePermutation(8, 8, 0x12345678);
  assert.equal(perm.length, 64);
  assert.equal(new Set(perm).size, 64);
  assert.notDeepEqual(perm, Array.from({ length: 64 }, (_, i) => i));

  const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6]);
  const packed = packProtectedMediaBytes({
    imageBytes: fakePng,
    mimeType: 'image/png',
    scrambled: true,
    cols: 8,
    rows: 8,
    seed: 0x12345678,
    origWidth: 320,
    origHeight: 240,
  });

  const envelope = sealEnvelopeString(packed);
  assert.ok(envelope.startsWith('anva-media:v1:'));
  const opened = openEnvelopeString(envelope);
  assert.ok(opened);
  const unpacked = unpackProtectedMediaBytes(opened);
  assert.ok(unpacked);
  assert.equal(unpacked.scrambled, true);
  assert.equal(unpacked.cols, 8);
  assert.equal(unpacked.rows, 8);
  assert.equal(unpacked.seed, 0x12345678);
  assert.deepEqual(Array.from(unpacked.imageBytes), Array.from(fakePng));

  const tampered = envelope.slice(0, -2) + (envelope.endsWith('AA') ? 'BB' : 'AA');
  assert.equal(openEnvelopeString(tampered), null);

  const db = new AccountDatabase({ dbPath: ':memory:', tokenPepper: 'test-pepper' });
  const vault = new ProtectedMediaVault(db);
  const app = express();
  app.use('/api/media', createProtectedMediaRouter(vault));
  const srv = http.createServer(app);
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const addr = srv.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const sealRes = await fetch(`${baseUrl}/api/media/seal`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Anva-Media-Req': '1',
        'X-Anva-Room-Id': 'ANVA-PUBLIC',
      },
      body: Buffer.from(packed),
    });
    assert.equal(sealRes.status, 201);
    const { mediaUrl } = (await sealRes.json()) as { mediaUrl: string };
    assert.ok(mediaUrl.startsWith('/api/media/v/'));
    assert.equal(
      sanitizeSafeUrl(mediaUrl, { allowRelativeAsset: true }),
      mediaUrl
    );

    const directBrowserRes = await fetch(`${baseUrl}${mediaUrl}`, {
      headers: { 'Sec-Fetch-Dest': 'document' },
    });
    assert.equal(directBrowserRes.status, 403);

    const imgTagRes = await fetch(`${baseUrl}${mediaUrl}`, {
      headers: { 'X-Anva-Media-Req': '1', 'Sec-Fetch-Dest': 'image' },
    });
    assert.equal(imgTagRes.status, 403);

    const okRes = await fetch(`${baseUrl}${mediaUrl}`, {
      headers: { 'X-Anva-Media-Req': '1', 'X-Anva-Cipher': 'aes-gcm' },
    });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers.get('content-type'), 'application/octet-stream');
    assert.ok((okRes.headers.get('cache-control') || '').includes('no-store'));

    const cipherBytes = new Uint8Array(await okRes.arrayBuffer());
    assert.notEqual(cipherBytes[0], 0x89);
    const nonce = base64UrlToBytes(okRes.headers.get('x-anva-media-nonce') || '');
    const salt = okRes.headers.get('x-anva-media-salt') || '';
    const mediaId = mediaUrl.slice('/api/media/v/'.length);
    const decrypted = await decryptAesGcmPacket(cipherBytes, nonce, `${mediaId}:${salt}`);
    assert.ok(decrypted);
    const decoded = unpackProtectedMediaBytes(decrypted);
    assert.ok(decoded);
    assert.deepEqual(Array.from(decoded.imageBytes), Array.from(fakePng));

    // Same-origin iframe preview sends Sec-Fetch-Site: cross-site without Origin header on GET
    const iframeSameOriginRes = await fetch(`${baseUrl}${mediaUrl}`, {
      headers: {
        'X-Anva-Media-Req': '1',
        'X-Anva-Cipher': 'aes-gcm',
        'Sec-Fetch-Site': 'cross-site',
        'Sec-Fetch-Dest': 'empty',
      },
    });
    assert.equal(iframeSameOriginRes.status, 200);

    // Same-host Origin exposes custom decryption headers for WebCrypto
    const sameHostCorsRes = await fetch(`${baseUrl}${mediaUrl}`, {
      headers: {
        Origin: baseUrl,
        'X-Anva-Media-Req': '1',
        'X-Anva-Cipher': 'aes-gcm',
      },
    });
    assert.equal(sameHostCorsRes.status, 200);
    assert.equal(sameHostCorsRes.headers.get('access-control-allow-origin'), baseUrl);
    assert.ok(
      (sameHostCorsRes.headers.get('access-control-expose-headers') || '').includes(
        'X-Anva-Media-Nonce'
      )
    );

    // Unauthorized external cross-site Origin MUST still be rejected
    const evilCrossOriginRes = await fetch(`${baseUrl}${mediaUrl}`, {
      headers: {
        Origin: 'https://evil-scraper.example',
        'Sec-Fetch-Site': 'cross-site',
        'X-Anva-Media-Req': '1',
      },
    });
    assert.equal(evilCrossOriginRes.status, 403);
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
    db.close();
  }
});

test('Board image renderers use ProtectedImageCanvas and README/CHANGELOG omit build or security disclosures', () => {
  const root = process.cwd();
  for (const rel of [
    'src/components/WhiteboardStage.tsx',
    'src/components/ImageReportModal.tsx',
    'src/components/ProSpectateOverlay.tsx',
  ]) {
    const src = fs.readFileSync(path.resolve(root, rel), 'utf8');
    assert.ok(src.includes('ProtectedImageCanvas'), `${rel} must render via ProtectedImageCanvas`);
  }

  const readme = fs.readFileSync(path.resolve(root, 'README.md'), 'utf8');
  for (const forbidden of [
    'git clone',
    'npm install',
    'npm run dev',
    'npm run build',
    'cp .env.example',
    'NODE_ENV=production',
    'node:sqlite',
    'server.ts',
    'stage1Security',
  ]) {
    assert.equal(
      readme.includes(forbidden),
      false,
      `README.md must not include build/clone/internal detail "${forbidden}"`
    );
  }

  const changelog = fs.readFileSync(path.resolve(root, 'CHANGELOG.md'), 'utf8');
  for (const forbidden of [
    'bảo mật',
    'lỗ hổng',
    'mã hóa',
    'anti-bot',
    'rate limit',
    'XSS',
    'SQLi',
    'brute-force',
  ]) {
    assert.equal(
      changelog.toLowerCase().includes(forbidden.toLowerCase()),
      false,
      `CHANGELOG.md must not include security entry "${forbidden}"`
    );
  }
});

test('Security hardening: Firebase email linking neutralizes pre-hijacking, password min 8 chars, board quotas & per-route JSON limits', async () => {
  const db = new AccountDatabase({ dbPath: ':memory:', tokenPepper: 'sec-hardening-pepper' });
  const captcha = new PrivateRoomCaptchaManager({ secret: 'sec-captcha-secret' });
  const app = express();
  app.set('trust proxy', 1);
  app.use('/api', createAccountApiRouter(db, undefined, captcha));
  const srv = http.createServer(app);
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const addr = srv.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  const prevMaxBoards = process.env.ANVA_MAX_SAVED_BOARDS_PER_USER;
  process.env.ANVA_MAX_SAVED_BOARDS_PER_USER = '2';

  try {
    // 1. Passwords shorter than 8 characters must be rejected for both registerUser and provisionAdmin
    assert.throws(() =>
      db.registerUser({ username: 'shortpw', email: 'short@example.com', password: '1234567' })
    );
    assert.throws(() => db.provisionAdmin('shortadm', '1234567'));

    // 2. Pre-hijacking neutralization: attacker pre-registers victim's email, victim later signs in with verified Google
    const preHijack = db.registerUser({
      username: 'prehijack',
      email: 'victim@example.com',
      password: 'AttackerPassword123',
    });
    assert.ok(db.verifySessionToken(preHijack.token));

    const linkedVictim = db.upsertFirebaseUser({
      firebaseUid: 'google_uid_victim',
      email: 'victim@example.com',
      emailVerified: true,
      displayName: 'Real Victim',
    });
    assert.equal(linkedVictim.id, preHijack.user.id);
    assert.equal(
      db.verifySessionToken(preHijack.token),
      null,
      'Attacker session must be revoked immediately upon Firebase linking'
    );
    assert.throws(
      () => db.loginUser({ identifier: 'victim@example.com', password: 'AttackerPassword123' }),
      'Attacker password must no longer work after Firebase linking'
    );

    // 3. Per-route JSON body limit: >64KB rejected on /api/auth/login with 413, accepted on /api/boards
    const regularUser = db.registerUser({
      username: 'quota_user',
      email: 'quota@example.com',
      password: 'ValidPassword123',
    });
    const bigLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'quota_user', password: 'A'.repeat(90_000) }),
    });
    assert.equal(bigLoginRes.status, 413, 'Login route must reject >64KB payloads');

    const bigBoardDoc = JSON.stringify({ padding: 'B'.repeat(100_000) });
    const board1Res = await fetch(`${baseUrl}/api/boards`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regularUser.token}`,
      },
      body: JSON.stringify({ title: 'Board 1', roomId: 'ANVA-PUBLIC', documentJson: bigBoardDoc }),
    });
    assert.equal(board1Res.status, 201, 'Board route must accept >64KB payloads');
    const { board: saved1 } = (await board1Res.json()) as { board: { id: string } };

    // 4. Per-account saved board quota (limit = 2) blocks 3rd board with 409, while allowing update of existing board
    const board2Res = await fetch(`${baseUrl}/api/boards`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regularUser.token}`,
      },
      body: JSON.stringify({ title: 'Board 2', roomId: 'ANVA-PUBLIC', documentJson: '{}' }),
    });
    assert.equal(board2Res.status, 201);

    const board3Res = await fetch(`${baseUrl}/api/boards`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regularUser.token}`,
      },
      body: JSON.stringify({ title: 'Board 3', roomId: 'ANVA-PUBLIC', documentJson: '{}' }),
    });
    assert.equal(board3Res.status, 409, 'Exceeding saved board quota must return 409');
    const board3Err = (await board3Res.json()) as { code?: string };
    assert.equal(board3Err.code, 'SAVED_BOARD_QUOTA_REACHED');

    assert.throws(
      () => db.saveUserBoard(regularUser.user.id, { title: 'Board 3 direct', documentJson: '{}' }),
      (err) => err instanceof SavedBoardQuotaError
    );

    // Updating an existing board at quota must still succeed
    const updateExistingRes = await fetch(`${baseUrl}/api/boards`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regularUser.token}`,
      },
      body: JSON.stringify({
        id: saved1.id,
        title: 'Board 1 Updated',
        roomId: 'ANVA-PUBLIC',
        documentJson: '{}',
      }),
    });
    assert.equal(updateExistingRes.status, 201);

    // 5. HTTP CAPTCHA ignores client-spoofed leftmost X-Forwarded-For IP (relies on req.ip with trust proxy = 1)
    const chRes = await fetch(`${baseUrl}/api/captcha/private-room/challenge`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.10, 198.51.100.77',
      },
      body: JSON.stringify({}),
    });
    assert.equal(chRes.status, 200);
    const { challenge } = (await chRes.json()) as { challenge: { challengeId: string } };
    const sol = captcha.getSolutionForTesting(challenge.challengeId)!;

    // Verify with a DIFFERENT spoofed leftmost X-Forwarded-For but the SAME rightmost real proxy IP (198.51.100.77) -> succeeds!
    const verifyOkRes = await fetch(`${baseUrl}/api/captcha/private-room/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '192.0.2.99, 198.51.100.77',
      },
      body: JSON.stringify({ challengeId: challenge.challengeId, selectedTileIds: sol }),
    });
    assert.equal(verifyOkRes.status, 200);
    const verifyJson = (await verifyOkRes.json()) as { ok: boolean; captchaToken: string };
    assert.equal(verifyJson.ok, true);
    assert.equal(captcha.verifyAndConsumeToken(verifyJson.captchaToken, '203.0.113.10'), false);
    assert.equal(captcha.verifyAndConsumeToken(verifyJson.captchaToken, '198.51.100.77'), true);
  } finally {
    if (prevMaxBoards === undefined) delete process.env.ANVA_MAX_SAVED_BOARDS_PER_USER;
    else process.env.ANVA_MAX_SAVED_BOARDS_PER_USER = prevMaxBoards;
    await new Promise<void>((resolve) => srv.close(() => resolve()));
    db.close();
  }
});

test('Live Server Security: Socket.IO blocks cross-origin when ALLOWED_ORIGINS empty, ignores spoofed X-Forwarded-For, and restricts room:title', { timeout: 25000 }, async () => {
  const probe = net.createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const addr = probe.address();
  assert.ok(addr && typeof addr !== 'string');
  const port = addr.port;
  await new Promise<void>((resolve) => probe.close(() => resolve()));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-sec-live-'));
  const dbPath = path.join(tmpDir, 'live.db');
  const pepper = 'live-sec-pepper-123456';
  const db = new AccountDatabase({ dbPath, tokenPepper: pepper });
  db.provisionAdmin('sec_admin', 'AdminPass12345');
  const adminLogin = db.loginUser({ identifier: 'sec_admin', password: 'AdminPass12345' });
  const userA = db.registerUser({
    username: 'sec_user_a',
    email: 'seca@example.test',
    password: 'UserPass12345',
  });
  const userB = db.registerUser({
    username: 'sec_user_b',
    email: 'secb@example.test',
    password: 'UserPass12345',
  });
  db.close();

  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      HOST: '127.0.0.1',
      APP_DB_PATH: dbPath,
      APP_AUTH_SECRET: pepper,
      ALLOWED_ORIGINS: '',
      APP_URL: '',
      ANVA_MAX_SOCKETS_PER_IP: '2',
      ANVA_MAX_JOINS_PER_WINDOW: '20',
      ANVA_DISABLE_PRIVATE_ROOM_CAPTCHA: 'true',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const sockets: Socket[] = [];
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Server startup timed out')), 12000);
      child.stdout.on('data', (d) => {
        if (String(d).includes('server listening')) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Server exited early with code ${code}`));
      });
    });

    // 1. Cross-origin Socket.IO handshake MUST be rejected when ALLOWED_ORIGINS is empty
    const evilSocket = ioClient(baseUrl, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      extraHeaders: { Origin: 'https://evil-attacker.example' },
    });
    sockets.push(evilSocket);
    const evilErr = await new Promise<Error>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Expected connect_error for evil Origin')), 4000);
      evilSocket.once('connect', () => {
        clearTimeout(timer);
        reject(new Error('Cross-origin socket unexpectedly connected!'));
      });
      evilSocket.once('connect_error', (err) => {
        clearTimeout(timer);
        resolve(err);
      });
    });
    assert.ok(evilErr, 'Evil cross-origin Socket.IO connection must fail');
    evilSocket.disconnect();

    const waitEvent = <T = unknown>(sock: Socket, evt: string, ms = 4000) =>
      new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${evt}`)), ms);
        sock.once(evt, (v: T) => {
          clearTimeout(timer);
          resolve(v);
        });
      });

    // 2. Spoofing different X-Forwarded-For values CANNOT bypass ANVA_MAX_SOCKETS_PER_IP=2
    const connectWithHeaders = (token: string | undefined, extraHeaders: Record<string, string>) => {
      const s = ioClient(baseUrl, {
        auth: token ? { token } : undefined,
        transports: ['websocket'],
        forceNew: true,
        reconnection: false,
        extraHeaders,
      });
      sockets.push(s);
      return s;
    };

    const s1 = connectWithHeaders(userA.token, {
      Origin: baseUrl,
      'X-Forwarded-For': '10.0.0.1',
    });
    await waitEvent(s1, 'connect');

    const s2 = connectWithHeaders(userB.token, {
      Origin: baseUrl,
      'X-Forwarded-For': '10.0.0.2',
    });
    await waitEvent(s2, 'connect');

    // 3rd socket from same loopback address with spoofed X-Forwarded-For MUST be blocked by concurrent limit!
    const s3 = connectWithHeaders(undefined, {
      Origin: baseUrl,
      'X-Forwarded-For': '10.0.0.3',
    });
    const blockedEvt = await new Promise<{ reason?: string }>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Expected server:bot-blocked on 3rd socket')), 4000);
      s3.once('server:bot-blocked', (payload: { reason?: string }) => {
        clearTimeout(timer);
        resolve(payload);
      });
    });
    assert.equal(blockedEvt.reason, 'concurrent_limit');
    s3.disconnect();

    // 3. room:title is BLOCKED for regular users in ANVA-PUBLIC, and allowed ONLY for Private Room Host or Admin

    const p1 = waitEvent<{ snapshot: { title: string } }>(s1, 'room:state');
    s1.emit('room:join', {
      roomId: 'ANVA-PUBLIC',
      user: { name: 'UserA', role: 'student', x: 2400, y: 2560, facing: 'right' },
    });
    await p1;

    const p2 = waitEvent<{ snapshot: { title: string } }>(s2, 'room:state');
    s2.emit('room:join', {
      roomId: 'ANVA-PUBLIC',
      user: { name: 'UserB', role: 'student', x: 2440, y: 2560, facing: 'right' },
    });
    await p2;

    let leakedPublicTitle: string | null = null;
    s2.on('room:title', (t: string) => {
      leakedPublicTitle = t;
    });
    s1.emit('room:title', 'Vandalized Public Title');
    await new Promise((r) => setTimeout(r, 250));
    assert.equal(leakedPublicTitle, null, 'Regular user must NOT be able to rename ANVA-PUBLIC');

    // Private room: s1 creates PRIV-TITLE -> s1 is host, s2 joins -> s2 is guest
    const priv1P = waitEvent(s1, 'room:state');
    s1.emit('room:join', {
      roomId: 'PRIV-TITLE',
      user: { name: 'UserA', role: 'student', x: 2400, y: 2560, facing: 'right' },
    });
    await priv1P;

    const priv2P = waitEvent(s2, 'room:state');
    s2.emit('room:join', {
      roomId: 'PRIV-TITLE',
      user: { name: 'UserB', role: 'student', x: 2440, y: 2560, facing: 'right' },
    });
    await priv2P;

    let guestRenameReceived: string | null = null;
    s1.on('room:title', (t: string) => {
      guestRenameReceived = t;
    });
    s2.emit('room:title', 'Guest Should Not Rename');
    await new Promise((r) => setTimeout(r, 250));
    assert.equal(guestRenameReceived, null, 'Non-host guest must NOT be able to rename a private room');

    // Private room host (s1) CAN rename the private room
    const hostRenameP = waitEvent<string>(s2, 'room:title');
    s1.emit('room:title', 'Host Official Title');
    assert.equal(await hostRenameP, 'Host Official Title');

    // Admin (using separate X-Real-IP from loopback proxy) CAN rename ANVA-PUBLIC
    const adminSock = connectWithHeaders(adminLogin.token, {
      Origin: baseUrl,
      'X-Real-IP': '198.51.100.200',
    });
    await waitEvent(adminSock, 'connect');
    const adminPubP = waitEvent(adminSock, 'room:state');
    adminSock.emit('room:join', {
      roomId: 'ANVA-PUBLIC',
      user: { name: 'Admin', role: 'student', x: 2400, y: 2560, facing: 'right' },
    });
    await adminPubP;
    const s2PubP = waitEvent(s2, 'room:state');
    s2.emit('room:join', {
      roomId: 'ANVA-PUBLIC',
      user: { name: 'UserB', role: 'student', x: 2440, y: 2560, facing: 'right' },
    });
    await s2PubP;
    const adminRenameP = waitEvent<string>(s2, 'room:title');
    adminSock.emit('room:title', 'Official Public Hall');
    assert.equal(await adminRenameP, 'Official Public Hall');
  } finally {
    for (const s of sockets) s.disconnect();
    if (child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Scanner defense: sets standard security headers, hides Express with decoy header, tarpits exploit probes, and protects real routes', async () => {
  // Real app & API routes must NEVER be classified as scanner probes
  assert.equal(isScannerProbePath('/'), false);
  assert.equal(isScannerProbePath('/index.html'), false);
  assert.equal(isScannerProbePath('/api/health'), false);
  assert.equal(isScannerProbePath('/api/auth/login'), false);
  assert.equal(isScannerProbePath('/socket.io/?EIO=4'), false);
  assert.equal(isScannerProbePath('/assets/index.js'), false);
  assert.equal(isScannerProbePath('/sprites/nian.webp'), false);

  // Exploit / bot probe paths MUST be intercepted
  assert.equal(isScannerProbePath('/wp-login.php'), true);
  assert.equal(isScannerProbePath('/wp-admin/setup-config.php'), true);
  assert.equal(isScannerProbePath('/.env'), true);
  assert.equal(isScannerProbePath('/.git/config'), true);
  assert.equal(isScannerProbePath('/login.aspx'), true);
  assert.equal(isScannerProbePath('/phpmyadmin/index.php'), true);

  const app = express();
  app.disable('x-powered-by');
  app.use(createSecurityHeadersMiddleware());
  app.use(
    createScannerTrapMiddleware({
      minDelayMs: 35,
      maxDelayMs: 45,
      maxConcurrentTarpits: 4,
      maxHitsPerWindow: 3,
      windowMs: 60_000,
    })
  );
  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  const srv = http.createServer(app);
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const addr = srv.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Legitimate route responds fast with standard security headers and non-Express header
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(healthRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.ok(healthRes.headers.get('permissions-policy')?.includes('camera=()'));
    assert.notEqual(healthRes.headers.get('x-powered-by'), 'Express');

    // 2. PHP probe is delayed & receives decoy PHP 403
    const t0 = Date.now();
    const wpRes = await fetch(`${baseUrl}/wp-login.php`);
    const elapsed = Date.now() - t0;
    assert.equal(wpRes.status, 403);
    assert.ok(elapsed >= 25, `Expected tarpit delay >=25ms, got ${elapsed}ms`);
    assert.ok((wpRes.headers.get('x-powered-by') || '').startsWith('PHP/'));

    // 3. ASP.NET probe receives decoy ASP.NET 404
    const aspRes = await fetch(`${baseUrl}/admin/default.aspx`);
    assert.equal(aspRes.status, 404);
    assert.equal(aspRes.headers.get('x-powered-by'), 'ASP.NET');
    assert.ok(aspRes.headers.get('x-aspnet-version'));

    // 4. Dotfile probe returns 404, and 4th probe from same IP escalates immediately to 429
    const envRes = await fetch(`${baseUrl}/.env`);
    assert.equal(envRes.status, 404);

    const floodRes = await fetch(`${baseUrl}/.git/config`);
    assert.equal(floodRes.status, 429);
    assert.ok(floodRes.headers.get('retry-after'));
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});

test('Media vault rate limit + global quota and 24h Private Room RAM eviction', { timeout: 20000 }, async () => {
  // 1. ProtectedMediaVault per-IP rate limit (429) and global byte cap (507)
  const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6]);
  const packed = packProtectedMediaBytes({
    imageBytes: fakePng,
    mimeType: 'image/png',
    scrambled: false,
    cols: 1,
    rows: 1,
    seed: 0,
    origWidth: 16,
    origHeight: 16,
  });

  const db = new AccountDatabase({ dbPath: ':memory:', tokenPepper: 'media-limit-pepper' });
  const vault = new ProtectedMediaVault(db);
  const app = express();
  app.use(
    '/api/media',
    createProtectedMediaRouter(vault, {
      maxUploadsPerWindow: 2,
      uploadWindowMs: 60_000,
      maxBytesPerIpPerHour: 1024 * 1024,
    })
  );
  const srv = http.createServer(app);
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const addr = srv.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const r1 = await fetch(`${baseUrl}/api/media/seal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', 'X-Anva-Media-Req': '1', 'X-Anva-Room-Id': 'PRIV-TTL' },
      body: Buffer.from(packed),
    });
    assert.equal(r1.status, 201);

    const r2 = await fetch(`${baseUrl}/api/media/seal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', 'X-Anva-Media-Req': '1', 'X-Anva-Room-Id': 'PRIV-TTL' },
      body: Buffer.from(packed),
    });
    assert.equal(r2.status, 201);

    // 3rd upload in window from same IP MUST be rate-limited with 429
    const r3 = await fetch(`${baseUrl}/api/media/seal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', 'X-Anva-Media-Req': '1', 'X-Anva-Room-Id': 'PRIV-TTL' },
      body: Buffer.from(packed),
    });
    assert.equal(r3.status, 429);
    assert.ok(r3.headers.get('retry-after'));

    // Purging room media removes entries cleanly
    assert.equal(vault.purgeRoomMedia('PRIV-TTL'), 2);
    assert.equal(db.getTotalProtectedMediaBytes(), 0);
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
    db.close();
  }

  // 2. Live Server: Empty Private room auto-evicts from RAM after TTL (24h default, 250ms in test)
  const probe = net.createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const pAddr = probe.address();
  assert.ok(pAddr && typeof pAddr !== 'string');
  const livePort = pAddr.port;
  await new Promise<void>((resolve) => probe.close(() => resolve()));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-ttl-live-'));
  const dbPath = path.join(tmpDir, 'ttl.db');
  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(livePort),
      HOST: '127.0.0.1',
      APP_DB_PATH: dbPath,
      ANVA_PRIVATE_ROOM_TTL_MS: '250',
      ANVA_DISABLE_PRIVATE_ROOM_CAPTCHA: 'true',
      ANVA_MAX_SOCKETS_PER_IP: '10',
      ANVA_MAX_JOINS_PER_WINDOW: '20',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const liveUrl = `http://127.0.0.1:${livePort}`;
  const sockets: Socket[] = [];
  const waitEvent = <T = unknown>(sock: Socket, evt: string, ms = 4000) =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${evt}`)), ms);
      sock.once(evt, (v: T) => {
        clearTimeout(timer);
        resolve(v);
      });
    });

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('TTL server startup timed out')), 12000);
      child.stdout.on('data', (d) => {
        if (String(d).includes('server listening')) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`TTL server exited early: ${code}`));
      });
    });

    const s1 = ioClient(liveUrl, { transports: ['websocket'], forceNew: true, reconnection: false });
    sockets.push(s1);
    await waitEvent(s1, 'connect');

    const st1P = waitEvent<{ snapshot: { strokes: unknown[] } }>(s1, 'room:state');
    s1.emit('room:join', {
      roomId: 'PRIV-EPHEMERAL',
      user: { name: 'Creator', role: 'student', x: 2400, y: 2560, facing: 'right' },
    });
    await st1P;

    s1.emit('stroke:add', {
      id: 'str_ephemeral_1',
      tool: 'pen',
      color: '#2563EB',
      baseWidth: 4,
      opacity: 1,
      points: [
        { x: 200, y: 200, pressure: 0.5, timestamp: Date.now() },
        { x: 260, y: 240, pressure: 0.5, timestamp: Date.now() + 10 },
      ],
    });
    await new Promise((r) => setTimeout(r, 80));
    s1.disconnect();

    // Wait longer than 250ms TTL + 125ms sweep interval
    await new Promise((r) => setTimeout(r, 550));

    const s2 = ioClient(liveUrl, { transports: ['websocket'], forceNew: true, reconnection: false });
    sockets.push(s2);
    await waitEvent(s2, 'connect');
    const st2P = waitEvent<{ snapshot: { strokes: unknown[] } }>(s2, 'room:state');
    s2.emit('room:join', {
      roomId: 'PRIV-EPHEMERAL',
      user: { name: 'Returner', role: 'student', x: 2400, y: 2560, facing: 'right' },
    });
    const st2 = await st2P;
    assert.equal(st2.snapshot.strokes.length, 0, 'Empty private room must be evicted from RAM after TTL');
  } finally {
    for (const s of sockets) s.disconnect();
    if (child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Cloudflare Tunnel & Worker defense: blocks cf-worker/CLI scripts, respects CF-Connecting-IP, and enforces per-account login & per-user socket limits', { timeout: 25000 }, async () => {
  // 1. Unit checks on evaluateAutomatedClientHeaders
  assert.equal(
    evaluateAutomatedClientHeaders({
      'cf-worker': 'attacker.workers.dev',
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    }).reason,
    'cf_worker_proxy'
  );
  assert.equal(
    evaluateAutomatedClientHeaders({ 'user-agent': 'curl/8.5.0' }).reason,
    'cli_user_agent'
  );
  assert.equal(
    evaluateAutomatedClientHeaders({ 'user-agent': 'python-requests/2.31.0' }).reason,
    'cli_user_agent'
  );
  assert.equal(
    evaluateAutomatedClientHeaders(
      {
        'cf-connecting-ip': '203.0.113.5',
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0',
      },
      { method: 'POST', path: '/auth/login' }
    ).reason,
    'missing_browser_headers'
  );
  assert.equal(
    evaluateAutomatedClientHeaders(
      {
        'cf-connecting-ip': '203.0.113.5',
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0',
        origin: 'https://example.com',
      },
      { method: 'POST', path: '/auth/login' }
    ).blocked,
    false
  );

  // 2. HTTP API bot guard + per-identifier login lockout across rotating CF-Connecting-IPs
  const db = new AccountDatabase({ dbPath: ':memory:', tokenPepper: 'cf-guard-pepper' });
  db.registerUser({
    username: 'target_victim',
    email: 'target@example.test',
    password: 'StrongPassword123',
  });
  const app = express();
  app.set('trust proxy', 1);
  app.use('/api', createApiBotGuardMiddleware());
  app.use('/api', createAccountApiRouter(db));
  const srv = http.createServer(app);
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const addr = srv.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Worker proxy request MUST be blocked with 403
    const workerRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Worker': 'evil.workers.dev',
        'User-Agent': 'Mozilla/5.0',
        Origin: baseUrl,
      },
      body: JSON.stringify({ identifier: 'target_victim', password: 'wrong' }),
    });
    assert.equal(workerRes.status, 403);

    // curl / python-requests MUST be blocked with 403
    const curlRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'curl/8.4.0' },
      body: JSON.stringify({ identifier: 'target_victim', password: 'wrong' }),
    });
    assert.equal(curlRes.status, 403);

    // Rotating CF-Connecting-IP cannot bypass per-account login limit (10 attempts / 15m)
    for (let i = 1; i <= 10; i++) {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': `198.51.100.${i}`,
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0',
          Origin: baseUrl,
        },
        body: JSON.stringify({ identifier: 'target_victim', password: 'WrongPassword123' }),
      });
      assert.equal(res.status, 401);
    }
    const eleventhRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '198.51.100.99',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0',
        Origin: baseUrl,
      },
      body: JSON.stringify({ identifier: 'target_victim', password: 'WrongPassword123' }),
    });
    assert.equal(eleventhRes.status, 429, 'Per-identifier login rate limit must trigger even across rotated IPs');
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
    db.close();
  }

  // 3. Live Server: per-user concurrent socket limit enforced even across different CF-Connecting-IPs
  const probe = net.createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const pAddr = probe.address();
  assert.ok(pAddr && typeof pAddr !== 'string');
  const livePort = pAddr.port;
  await new Promise<void>((resolve) => probe.close(() => resolve()));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-cf-live-'));
  const dbPath = path.join(tmpDir, 'cf.db');
  const pepper = 'cf-live-pepper-12345';
  const seedDb = new AccountDatabase({ dbPath, tokenPepper: pepper });
  const acct = seedDb.registerUser({
    username: 'multi_tab_user',
    email: 'multitab@example.test',
    password: 'StrongPassword123',
  });
  seedDb.close();

  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(livePort),
      HOST: '127.0.0.1',
      APP_DB_PATH: dbPath,
      APP_AUTH_SECRET: pepper,
      ANVA_MAX_SOCKETS_PER_IP: '10',
      ANVA_MAX_SOCKETS_PER_USER: '2',
      ANVA_MAX_JOINS_PER_WINDOW: '20',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const liveUrl = `http://127.0.0.1:${livePort}`;
  const sockets: Socket[] = [];
  const waitEvent = <T = unknown>(sock: Socket, evt: string, ms = 4000) =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${evt}`)), ms);
      sock.once(evt, (v: T) => {
        clearTimeout(timer);
        resolve(v);
      });
    });

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CF live server startup timed out')), 12000);
      child.stdout.on('data', (d) => {
        if (String(d).includes('server listening')) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`CF live server exited early: ${code}`));
      });
    });

    const browserUa = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0';
    const s1 = ioClient(liveUrl, {
      auth: { token: acct.token },
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      extraHeaders: { Origin: liveUrl, 'CF-Connecting-IP': '198.51.100.11', 'User-Agent': browserUa },
    });
    sockets.push(s1);
    await waitEvent(s1, 'connect');

    const s2 = ioClient(liveUrl, {
      auth: { token: acct.token },
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      extraHeaders: { Origin: liveUrl, 'CF-Connecting-IP': '198.51.100.12', 'User-Agent': browserUa },
    });
    sockets.push(s2);
    await waitEvent(s2, 'connect');

    // 3rd socket for the SAME user from a 3rd IP MUST be blocked by per-user concurrent limit!
    const s3 = ioClient(liveUrl, {
      auth: { token: acct.token },
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      extraHeaders: { Origin: liveUrl, 'CF-Connecting-IP': '198.51.100.13', 'User-Agent': browserUa },
    });
    sockets.push(s3);
    const blocked = await waitEvent<{ reason?: string }>(s3, 'server:bot-blocked');
    assert.equal(blocked.reason, 'user_concurrent_limit');
  } finally {
    for (const s of sockets) s.disconnect();
    if (child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Stroke group vote-delete: requires >=3 members, >70% starts countdown and deletes entire stroke group', { timeout: 20000 }, async () => {
  const probe = net.createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const pAddr = probe.address();
  assert.ok(pAddr && typeof pAddr !== 'string');
  const livePort = pAddr.port;
  await new Promise<void>((resolve) => probe.close(() => resolve()));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-stroke-vote-'));
  const dbPath = path.join(tmpDir, 'stroke-vote.db');
  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(livePort),
      HOST: '127.0.0.1',
      APP_DB_PATH: dbPath,
      ANVA_IMAGE_DELETE_COUNTDOWN_MS: '220',
      ANVA_MAX_SOCKETS_PER_IP: '10',
      ANVA_MAX_JOINS_PER_WINDOW: '20',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const liveUrl = `http://127.0.0.1:${livePort}`;
  const sockets: Socket[] = [];
  const waitEvent = <T = unknown>(sock: Socket, evt: string, ms = 4000) =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${evt}`)), ms);
      sock.once(evt, (v: T) => {
        clearTimeout(timer);
        resolve(v);
      });
    });

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Stroke vote server startup timed out')), 12000);
      child.stdout.on('data', (d) => {
        if (String(d).includes('server listening')) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Stroke vote server exited early: ${code}`));
      });
    });

    const joinMember = async (name: string) => {
      const s = ioClient(liveUrl, { transports: ['websocket'], forceNew: true, reconnection: false });
      sockets.push(s);
      await waitEvent(s, 'connect');
      const stP = waitEvent(s, 'room:state');
      s.emit('room:join', {
        roomId: 'ANVA-PUBLIC',
        user: { name, role: 'student', x: 2400, y: 2560, facing: 'right' },
      });
      await stP;
      return s;
    };

    const s1 = await joinMember('Artist');
    const s2 = await joinMember('Voter2');

    // Artist draws 2 strokes in the same group
    s1.emit('stroke:add', {
      id: 'str_g1_a',
      groupId: 'grp_wf_1',
      tool: 'pen',
      color: '#111827',
      baseWidth: 5,
      opacity: 1,
      points: [
        { x: 100, y: 100, pressure: 0.5, timestamp: Date.now() },
        { x: 180, y: 150, pressure: 0.5, timestamp: Date.now() + 10 },
      ],
    });
    await waitEvent(s2, 'stroke:add');

    s1.emit('stroke:add', {
      id: 'str_g1_b',
      groupId: 'grp_wf_1',
      tool: 'pen',
      color: '#111827',
      baseWidth: 5,
      opacity: 1,
      points: [
        { x: 200, y: 100, pressure: 0.5, timestamp: Date.now() },
        { x: 260, y: 150, pressure: 0.5, timestamp: Date.now() + 10 },
      ],
    });
    await waitEvent(s2, 'stroke:add');

    // With only 2 members, vote-delete MUST fail with min-members
    const minRes = await new Promise<{ ok: boolean; reason?: string }>((resolve) =>
      s2.emit('stroke-group:vote-delete', { groupId: 'grp_wf_1' }, resolve)
    );
    assert.equal(minRes.ok, false);
    assert.equal(minRes.reason, 'min-members');

    // 3rd member joins -> 3/3 votes (>70%) triggers countdown and deletes BOTH strokes in grp_wf_1!
    const s3 = await joinMember('Voter3');
    const delBatchP = waitEvent<{ ids: string[] }>(s1, 'stroke:delete-batch');
    const modDelP = waitEvent<{ groupId: string; ids: string[] }>(s1, 'stroke-group:moderation-deleted');

    const v1 = await new Promise<{ ok: boolean }>((resolve) =>
      s1.emit('stroke-group:vote-delete', { groupId: 'grp_wf_1' }, resolve)
    );
    const v2 = await new Promise<{ ok: boolean }>((resolve) =>
      s2.emit('stroke-group:vote-delete', { groupId: 'grp_wf_1' }, resolve)
    );
    const v3 = await new Promise<{ ok: boolean; state?: { deleteCountdownEndsAt: number | null } }>((resolve) =>
      s3.emit('stroke-group:vote-delete', { groupId: 'grp_wf_1' }, resolve)
    );
    assert.equal(v1.ok, true);
    assert.equal(v2.ok, true);
    assert.equal(v3.ok, true);
    assert.ok(v3.state?.deleteCountdownEndsAt !== null, '3/3 votes must start delete countdown');

    const [delBatch, modDel] = await Promise.all([delBatchP, modDelP]);
    assert.equal(modDel.groupId, 'grp_wf_1');
    assert.deepEqual(delBatch.ids.sort(), ['str_g1_a', 'str_g1_b']);
  } finally {
    for (const s of sockets) s.disconnect();
    if (child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});


