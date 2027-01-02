import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { spawn, type ChildProcess } from 'node:child_process';
import express from 'express';
import { io as ioClient } from 'socket.io-client';
import { WebSocket as RawWsClient } from 'ws';
import { AccountDatabase } from './accountDatabase.ts';
import { createAccountApiRouter } from './accountAuthRoutes.ts';
import { analyzeRawRgbForNsfw, evaluateGeminiModerationResponse } from './nsfwFilter.ts';
import {
  computeRiftGameTier,
  resolveDesiredBotCount,
  resolveRiftStartMass,
  RIFT_AGAR_CONFIG,
  RiftArenaEngine,
  rollRiftFoodKind,
} from './riftArenaEngine.ts';
import {
  RIFT_AETHER_LARGE_SPLIT_MASS,
  RIFT_ARENA_HEIGHT,
  RIFT_ARENA_WIDTH,
  RIFT_BIN_OP_DELTA,
  RIFT_BIN_OP_INPUT,
  RIFT_BIN_OP_LEAVE,
  RIFT_BIN_OP_PING,
  RIFT_HAZARD_MIN_RADIUS,
  RIFT_PORTAL_X,
  RIFT_PORTAL_Y,
  RIFT_RETURN_DEFAULT_X,
  RIFT_RETURN_DEFAULT_Y,
} from '../src/types/rift.ts';
import { decodeRiftDeltaBinary, encodeRiftDeltaBinary } from '../src/utils/riftBinaryCodec.ts';
import {
  signRiftCloudTicket,
  signRiftResultReceipt,
  verifyRiftCloudTicket,
  verifyRiftResultReceipt,
} from './riftCloudAuth.ts';
import { startRiftCloudServer } from './riftCloudServer.ts';
import {
  GUEST_PUBLIC_DAILY_IMAGE_LIMIT,
  IMAGE_QUOTA_WINDOW_MS,
  LOGGED_IN_PUBLIC_WINDOW_IMAGE_LIMIT,
  NOTRI_PRO_PUBLIC_WINDOW_IMAGE_LIMIT,
  NOTRI_PUBLIC_WINDOW_IMAGE_LIMIT,
  resolveImageQuotaPolicy,
} from '../src/utils/notriLogic.ts';
import {
  buildCustomShapeFromWorldPoints,
  cleanLassoPolygon,
  CUSTOM_SHAPE_PRESETS,
  getCustomShapePoints,
} from '../src/utils/customShapes.ts';
import {
  applyStreamCipher,
  base64UrlToBytes,
  decryptAesGcmPacket,
  openEnvelopeString,
  packProtectedMediaBytes,
  sealEnvelopeString,
  unpackProtectedMediaBytes,
} from '../src/utils/protectedImageCodec.ts';
import {
  sanitizeImageItemPayload,
  sanitizeNotriStylePayload,
  sanitizeShapeItemPayload,
  sanitizeStrokeItemPayload,
  sanitizeTextItemPayload,
} from './inputSanitizer.ts';
import {
  computeLevelProgress,
  getTotalXpForLevel,
  getXpGainPerMinute,
} from '../src/utils/levelSystem.ts';
import { isHexColorDark } from '../src/utils/notriLogic.ts';

test('Custom Shapes: builds normalized polygon from freehand world stroke and validates presets', () => {
  const rawCircle = Array.from({ length: 32 }, (_, i) => {
    const a = (i / 32) * Math.PI * 2;
    return { x: 1000 + Math.cos(a) * 120, y: 1200 + Math.sin(a) * 80 };
  });

  const built = buildCustomShapeFromWorldPoints(rawCircle);
  assert.ok(built, 'Must produce custom shape from freehand contour');
  assert.ok(built.width >= 200 && built.height >= 140);
  assert.ok(built.customPoints.length >= 8 && built.customPoints.length <= 88);
  for (const pt of built.customPoints) {
    assert.ok(pt.x >= 0 && pt.x <= 100 && pt.y >= 0 && pt.y <= 100);
  }

  for (const preset of Object.values(CUSTOM_SHAPE_PRESETS)) {
    assert.ok(preset.points.length >= 5);
  }
  assert.equal(getCustomShapePoints(undefined, 'heart').length, CUSTOM_SHAPE_PRESETS.heart.points.length);
});

test('Pro Studio Lasso: cleanLassoPolygon prunes stray hairpin spikes while preserving exact contour', () => {
  // Simulate an oval loop WITH a stray stylus lift-off spike shooting out to (500, 120) and back
  const loopWithSpike = [
    { x: 100, y: 100 },
    { x: 500, y: 120 }, // stray hairpin spike like screenshot artifact!
    { x: 104, y: 102 },
    { x: 160, y: 140 },
    { x: 170, y: 210 },
    { x: 120, y: 240 },
    { x: 60, y: 210 },
    { x: 55, y: 140 },
  ];

  const cleaned = cleanLassoPolygon(loopWithSpike, 1024, 1024);
  assert.ok(cleaned.length >= 6);
  assert.ok(
    !cleaned.some((p) => p.x > 300),
    `Expected stray spike vertex to be pruned, got ${JSON.stringify(cleaned)}`
  );

  // Clamping out-of-bounds coordinates
  const oob = cleanLassoPolygon(
    [
      { x: -20, y: -10 },
      { x: 1200, y: 100 },
      { x: 500, y: 1500 },
    ],
    800,
    600
  );
  assert.equal(oob[0].x, 0);
  assert.equal(oob[0].y, 0);
  assert.equal(oob[1].x, 800);
  assert.equal(oob[2].y, 600);
});

test('Input Sanitizer: accepts custom shape vertices and markerBlendMode (layered / uniform)', () => {
  const safeShape = sanitizeShapeItemPayload(
    {
      id: 'shp_custom_1',
      kind: 'custom',
      x: 1200,
      y: 1300,
      width: 180,
      height: 150,
      color: '#2563EB',
      fillMode: 'solid',
      fillColor: '#EFF6FF',
      customPoints: [
        { x: 10, y: 10 },
        { x: 90, y: 20 },
        { x: 50, y: 95 },
      ],
    },
    'u1',
    'Min'
  );
  assert.ok(safeShape);
  assert.equal(safeShape.kind, 'custom');
  assert.equal(safeShape.customPoints?.length, 3);

  const uniformMarker = sanitizeStrokeItemPayload(
    {
      id: 'str_mark_1',
      tool: 'highlighter',
      color: '#FACC15',
      baseWidth: 10,
      opacity: 0.4,
      markerBlendMode: 'uniform',
      points: [{ x: 100, y: 100, pressure: 0.5, timestamp: 1000 }],
      isPenInput: false,
    },
    'u1',
    'Min'
  );
  assert.ok(uniformMarker);
  assert.equal(uniformMarker.markerBlendMode, 'uniform');
});

test('Protected Media Codec: seals unmodified lossless bytes inside encrypted envelope without tile scrambling', () => {
  const origBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);
  const packed = packProtectedMediaBytes({
    imageBytes: origBytes,
    mimeType: 'image/jpeg',
    scrambled: false,
    cols: 1,
    rows: 1,
    seed: 0,
    origWidth: 800,
    origHeight: 600,
  });
  const env = sealEnvelopeString(packed);
  assert.ok(env.startsWith('anva-media:v1:'));
  const opened = openEnvelopeString(env);
  assert.ok(opened);
  const unpacked = unpackProtectedMediaBytes(opened);
  assert.ok(unpacked);
  assert.equal(unpacked.scrambled, false);
  assert.equal(unpacked.origWidth, 800);
  assert.equal(unpacked.origHeight, 600);
  assert.deepEqual(Array.from(unpacked.imageBytes), Array.from(origBytes));
});

test('AccountDatabase: auto-grants 30-day NOTRI trial to tiendung10 once and honors expiry', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-notri-db-'));
  const dbPath = path.join(tmpDir, 'trial.db');
  try {
    // 1. Seed existing account tiendung10 (simulating production VPS database)
    const db1 = new AccountDatabase({ dbPath });
    const reg = db1.registerUser({
      username: 'tiendung10',
      email: 'tiendung10@example.com',
      password: 'Password123!',
      displayName: 'Tien Dung',
    });
    assert.equal(reg.user.isNotri, false);
    db1.close();

    // 2. Restart / open database -> automatic one-time migration grants 30-day NOTRI to tiendung10
    const beforeMs = Date.now();
    const db2 = new AccountDatabase({ dbPath });
    const upgraded = db2.getUserById(reg.user.id);
    assert.ok(upgraded);
    assert.equal(upgraded.isNotri, true);
    assert.equal(upgraded.isNotriPro, false);
    assert.ok(upgraded.notriExpiresAt, 'notriExpiresAt ISO timestamp must be set');
    const expMs = Date.parse(upgraded.notriExpiresAt);
    const diffDays = (expMs - beforeMs) / (24 * 60 * 60 * 1000);
    assert.ok(diffDays >= 29.9 && diffDays <= 30.1, `Expected ~30 days, got ${diffDays}`);
    db2.close();

    // 3. Re-opening again is idempotent (must NOT stack another 30 days!)
    const db3 = new AccountDatabase({ dbPath });
    const afterRestart = db3.getUserById(reg.user.id);
    assert.equal(afterRestart?.notriExpiresAt, upgraded.notriExpiresAt);
    db3.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('NSFW Filter: blocks large organic central skin mass while allowing flat peach cards and landscapes', () => {
  const w = 100;
  const h = 100;

  // 1. Safe blue/green landscape -> must pass
  const landscape = new Uint8Array(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    landscape[i * 3] = 45;
    landscape[i * 3 + 1] = 140;
    landscape[i * 3 + 2] = 215;
  }
  const landscapeRes = analyzeRawRgbForNsfw(landscape, w, h);
  assert.equal(landscapeRes.blocked, false);

  // 2. Flat uniform peach UI card (zero tonal variance) -> must NOT false-positive
  const flatPeach = new Uint8Array(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    flatPeach[i * 3] = 230;
    flatPeach[i * 3 + 1] = 175;
    flatPeach[i * 3 + 2] = 145;
  }
  const flatRes = analyzeRawRgbForNsfw(flatPeach, w, h);
  assert.equal(flatRes.blocked, false);

  // 3. Large textured organic skin-tone mass dominating center -> must be blocked
  const nsfwSynthetic = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 3;
      const inCenter = x >= 8 && x < 92 && y >= 8 && y < 92;
      if (inCenter) {
        // Textured shaded skin tones with natural lighting variance
        const shade = Math.round(Math.sin(x * 0.14) * 20 + Math.cos(y * 0.12) * 18);
        nsfwSynthetic[idx] = Math.max(120, Math.min(245, 212 + shade));
        nsfwSynthetic[idx + 1] = Math.max(80, Math.min(200, 154 + Math.round(shade * 0.78)));
        nsfwSynthetic[idx + 2] = Math.max(60, Math.min(175, 126 + Math.round(shade * 0.65)));
      } else {
        nsfwSynthetic[idx] = 24;
        nsfwSynthetic[idx + 1] = 28;
        nsfwSynthetic[idx + 2] = 36;
      }
    }
  }
  const nsfwRes = analyzeRawRgbForNsfw(nsfwSynthetic, w, h);
  assert.equal(nsfwRes.blocked, true, `Expected synthetic NSFW mass to block, got ${JSON.stringify(nsfwRes)}`);
});

test('Input Sanitizer: preserves authorHandle and guest 24h expiresAt on images only', () => {
  const futureExp = Date.now() + 24 * 60 * 60 * 1000;
  const img = sanitizeImageItemPayload(
    {
      id: 'img_guest_1',
      src: '/api/media/v/abcdefghijkl1234',
      name: 'sketch.png',
      authorHandle: '@KhachVe',
      expiresAt: futureExp,
      x: 1000,
      y: 1000,
      width: 300,
      height: 200,
      mask: { shape: 'heart', feather: 30, radialFade: -5 },
    },
    'guest_1',
    'KhachVe'
  );
  assert.ok(img);
  assert.equal(img.authorHandle, '@KhachVe');
  assert.equal(img.expiresAt, Math.round(futureExp));
  assert.deepEqual(img.mask, { shape: 'heart', feather: 24, radialFade: 0 });

  const textShape = sanitizeShapeItemPayload(
    {
      id: 'txtshape_1',
      kind: 'custom',
      x: 100,
      y: 120,
      width: 280,
      height: 64,
      color: '#4F46E5',
      fillMode: 'none',
      strokeWidth: 0,
      text: 'Editable shape text',
      textStyle: {
        fontSize: 31,
        fontFamily: 'poppins',
        fontWeight: 'bold',
        fontStyle: 'normal',
        align: 'center',
        color: '#4F46E5',
        background: 'none',
      },
    },
    'u1',
    'Min'
  );
  assert.ok(textShape);
  assert.equal(textShape.text, 'Editable shape text');
  assert.equal(textShape.textStyle?.fontFamily, 'poppins');
  assert.equal(textShape.textStyle?.fontSize, 31);

  const txt = sanitizeTextItemPayload(
    {
      id: 'txt_1',
      text: 'Hello',
      x: 1000,
      y: 1000,
      width: 200,
      fontSize: 20,
      fontFamily: 'sans',
      fontWeight: 'normal',
      fontStyle: 'normal',
      align: 'left',
      color: '#111827',
      background: 'none',
    },
    'u1',
    'Min'
  );
  assert.ok(txt);
  assert.equal('authorHandle' in txt, false);
  assert.equal('expiresAt' in txt, false);
});

test('Profile API: saves Discord-style profile fields & enforces 5h avatar cooldown only for non-NOTRI', async () => {
  // Minimal valid 1x1 PNG data URL (passes magic-bytes + dimension check; tiny so skips NSFW heuristic)
  const tinyPng1 =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const tinyPng2 =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

  const db = new AccountDatabase({ dbPath: ':memory:' });
  const app = express();
  app.use('/api', createAccountApiRouter(db));
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const regular = db.registerUser({
      username: 'regular_art',
      email: 'regular@example.com',
      password: 'Password123!',
      displayName: 'Regular Artist',
    });
    const notri = db.registerUser({
      username: 'notri_art',
      email: 'notri@example.com',
      password: 'Password123!',
      displayName: 'Notri Artist',
    });
    db.grantNotriSubscription(notri.user.id, 30, 'notri');

    // 1. Regular user updates Discord-style profile + first avatar upload -> 200 OK
    const res1 = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regular.token}`,
      },
      body: JSON.stringify({
        displayName: 'Minh Hoa',
        birthday: '2001-09-15',
        presenceStatus: 'dnd',
        bioStatus: 'Đang vẽ commission',
        profileBannerColor: '#EC4899',
        customAvatarUrl: tinyPng1,
      }),
    });
    assert.equal(res1.status, 200);
    const body1 = (await res1.json()) as { user: Record<string, unknown> };
    assert.equal(body1.user.displayName, 'Minh Hoa');
    assert.equal(body1.user.birthday, '2001-09-15');
    assert.equal(body1.user.presenceStatus, 'dnd');
    assert.equal(body1.user.bioStatus, 'Đang vẽ commission');
    assert.equal(body1.user.profileBannerColor, '#EC4899');
    assert.equal(body1.user.customAvatarUrl, tinyPng1);

    // 2. Regular user tries changing avatar a second time immediately -> 429 AVATAR_COOLDOWN (5h)
    const res2 = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regular.token}`,
      },
      body: JSON.stringify({ customAvatarUrl: tinyPng2 }),
    });
    assert.equal(res2.status, 429);
    const body2 = (await res2.json()) as { code?: string; error?: string };
    assert.equal(body2.code, 'AVATAR_COOLDOWN');
    assert.match(String(body2.error), /giờ|phút/i);

    // 3. Regular user updating non-avatar fields (e.g. bioStatus) while on avatar cooldown -> still 200 OK
    const res3 = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regular.token}`,
      },
      body: JSON.stringify({ bioStatus: 'Đang nghỉ giải lao', presenceStatus: 'idle' }),
    });
    assert.equal(res3.status, 200);

    // 4. NOTRI user changes avatar twice back-to-back -> unlimited, both 200 OK!
    const n1 = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${notri.token}`,
      },
      body: JSON.stringify({ customAvatarUrl: tinyPng1 }),
    });
    assert.equal(n1.status, 200);
    const n2 = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${notri.token}`,
      },
      body: JSON.stringify({ customAvatarUrl: tinyPng2 }),
    });
    assert.equal(n2.status, 200);

    // 5. Friend profile endpoint exposes Discord-style profile details for friend modal
    const profRes = await fetch(`${baseUrl}/api/profiles/${encodeURIComponent(regular.user.id)}`, {
      headers: { Authorization: `Bearer ${notri.token}` },
    });
    assert.equal(profRes.status, 200);
    const profBody = (await profRes.json()) as { profile: Record<string, unknown> };
    assert.equal(profBody.profile.birthday, '2001-09-15');
    assert.equal(profBody.profile.presenceStatus, 'idle');
    assert.equal(profBody.profile.bioStatus, 'Đang nghỉ giải lao');
    assert.equal(profBody.profile.profileBannerColor, '#EC4899');
    assert.equal(profBody.profile.customAvatarUrl, tinyPng1);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  }
});

test('Live Server: tags images with @ID and auto-deletes unauthenticated guest images after TTL', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-guest-ttl-'));
  const dbPath = path.join(tmpDir, 'live.db');
  const tokenPepper = 'guest-ttl-test-pepper';

  const seedDb = new AccountDatabase({ dbPath, tokenPepper });
  const loggedIn = seedDb.registerUser({
    username: 'artist_pro',
    email: 'artist_pro@example.com',
    password: 'Password123!',
    displayName: 'Artist Pro',
  });
  seedDb.close();

  const port = await new Promise<number>((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const p = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(p)));
    });
    srv.on('error', reject);
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  const child: ChildProcess = spawn('node', ['server.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      APP_DB_PATH: dbPath,
      APP_AUTH_SECRET: tokenPepper,
      ANVA_DISABLE_PRIVATE_ROOM_CAPTCHA: 'true',
      ANVA_GUEST_IMAGE_TTL_MS: '450',
      ANVA_GUEST_IMAGE_SWEEP_MS: '120',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const tinyPng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  const waitHealth = async () => {
    const deadline = Date.now() + 12_000;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`${baseUrl}/api/health`);
        if (res.ok) return;
      } catch {
        // retry
      }
      await new Promise((r) => setTimeout(r, 120));
    }
    throw new Error('Server health check timed out');
  };

  let guestSock: ReturnType<typeof ioClient> | null = null;
  let userSock: ReturnType<typeof ioClient> | null = null;
  try {
    await waitHealth();

    guestSock = ioClient(baseUrl, { transports: ['websocket'], forceNew: true });
    userSock = ioClient(baseUrl, {
      transports: ['websocket'],
      auth: { token: loggedIn.token },
      forceNew: true,
    });
    await Promise.all([
      new Promise<void>((res) => guestSock!.once('connect', () => res())),
      new Promise<void>((res) => userSock!.once('connect', () => res())),
    ]);

    const join = (sock: ReturnType<typeof ioClient>, name: string) =>
      new Promise<void>((res) => {
        sock.once('room:state', () => res());
        sock.emit('room:join', {
          roomId: 'ANVA-PUBLIC',
          user: {
            name,
            avatarId: 'nian',
            color: '#2563EB',
            role: 'student',
            x: 2400,
            y: 2500,
            facing: 'right',
            isMoving: false,
            isMicOn: false,
            audioLevel: 0,
          },
        });
      });

    await join(guestSock, 'KhachTest');
    await join(userSock, 'Artist Pro');

    // 1. Guest uploads image -> tagged @KhachTest with expiresAt, then auto-deleted after TTL!
    const guestUpsertP = new Promise<{ id: string; authorHandle?: string; expiresAt?: number }>((res) =>
      userSock!.once('image:upsert', res)
    );
    const guestDeleteP = new Promise<string>((res) => userSock!.once('image:delete', res));
    guestSock.emit('image:upsert', {
      id: 'img_guest_ttl_1',
      authorId: 'g',
      authorName: 'KhachTest',
      name: 'secret_filename.png',
      src: tinyPng,
      x: 2000,
      y: 2000,
      width: 220,
      height: 180,
    });
    const guestImg = await guestUpsertP;
    assert.equal(guestImg.authorHandle, '@KhachTest');
    assert.ok(typeof guestImg.expiresAt === 'number' && guestImg.expiresAt > Date.now() - 100);

    // 2. Logged-in user uploads image -> tagged @artist_pro with NO expiresAt (stays permanent!)
    const userUpsertP = new Promise<{ id: string; authorHandle?: string; expiresAt?: number }>((res) => {
      const handler = (im: { id: string; authorHandle?: string; expiresAt?: number }) => {
        if (im.id === 'img_auth_perm_1') {
          guestSock!.off('image:upsert', handler);
          res(im);
        }
      };
      guestSock!.on('image:upsert', handler);
    });
    userSock.emit('image:upsert', {
      id: 'img_auth_perm_1',
      authorId: loggedIn.user.id,
      authorName: 'Artist Pro',
      name: 'artwork_final_v9.png',
      src: tinyPng,
      x: 2400,
      y: 2000,
      width: 220,
      height: 180,
    });
    const authImg = await userUpsertP;
    assert.equal(authImg.authorHandle, '@artist_pro');
    assert.equal(authImg.expiresAt, undefined);

    // 3. Wait for automatic TTL purge of guest image
    const deletedId = await Promise.race([
      guestDeleteP,
      new Promise<string>((_, rej) =>
        setTimeout(() => rej(new Error('Guest image did not auto-delete after TTL')), 3500)
      ),
    ]);
    assert.equal(deletedId, 'img_guest_ttl_1');
  } finally {
    guestSock?.disconnect();
    userSock?.disconnect();
    child.kill();
    await new Promise((r) => setTimeout(r, 200));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Live Server: encrypted Socket.IO media:fetch fallback, X-Forwarded-Host origin check, and image:rejected feedback', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-media-fallback-'));
  const dbPath = path.join(tmpDir, 'live.db');
  const port = await new Promise<number>((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const p = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(p)));
    });
    srv.on('error', reject);
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  // Spawns native `node server.ts` (verifying zero TS strip-only syntax crashes)
  const child: ChildProcess = spawn('node', ['server.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      APP_DB_PATH: dbPath,
      ANVA_DISABLE_PRIVATE_ROOM_CAPTCHA: 'true',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const waitHealth = async () => {
    const deadline = Date.now() + 12_000;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`${baseUrl}/api/health`);
        if (res.ok) return;
      } catch {
        // retry
      }
      await new Promise((r) => setTimeout(r, 120));
    }
    throw new Error('Server health check timed out');
  };

  let sockA: ReturnType<typeof ioClient> | null = null;
  let sockB: ReturnType<typeof ioClient> | null = null;
  try {
    await waitHealth();

    // 1. Reverse proxy X-Forwarded-Host must allow same-host Origin on POST /api/media/seal
    const rawPng = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
      0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f,
      0x15, 0xc4, 0x89,
    ]);
    const packed = packProtectedMediaBytes({
      imageBytes: rawPng,
      mimeType: 'image/png',
      scrambled: false,
      cols: 1,
      rows: 1,
      seed: 0,
      origWidth: 1,
      origHeight: 1,
    });
    const proxySealRes = await fetch(`${baseUrl}/api/media/seal`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Anva-Media-Req': '1',
        'X-Anva-Room-Id': 'ANVA-PUBLIC',
        Origin: 'https://proxy-example.test',
        'X-Forwarded-Host': 'proxy-example.test',
      },
      body: Buffer.from(packed),
    });
    assert.equal(proxySealRes.status, 201);
    const { mediaUrl } = (await proxySealRes.json()) as { mediaUrl: string };
    assert.ok(mediaUrl.startsWith('/api/media/v/'));

    // 2. Connect 2 users and verify encrypted Socket.IO `media:fetch` fallback (AES-GCM + XStream)
    sockA = ioClient(baseUrl, { transports: ['websocket'], forceNew: true });
    sockB = ioClient(baseUrl, { transports: ['websocket'], forceNew: true });
    await Promise.all([
      new Promise<void>((res) => sockA!.once('connect', () => res())),
      new Promise<void>((res) => sockB!.once('connect', () => res())),
    ]);
    const join = (sock: ReturnType<typeof ioClient>, name: string) =>
      new Promise<void>((res) => {
        sock.once('room:state', () => res());
        sock.emit('room:join', {
          roomId: 'ANVA-PUBLIC',
          user: {
            name,
            avatarId: 'nian',
            color: '#2563EB',
            role: 'student',
            x: 2400,
            y: 2500,
            facing: 'right',
            isMoving: false,
            isMicOn: false,
            audioLevel: 0,
          },
        });
      });
    await join(sockA, 'Alice');
    await join(sockB, 'Bob');

    const envStr = sealEnvelopeString(packed);
    const receivedByB = new Promise<{ id: string; src: string }>((res) =>
      sockB!.once('image:upsert', res)
    );
    sockA.emit('image:upsert', {
      id: 'img_ws_fallback_1',
      authorId: 'a',
      authorName: 'Alice',
      name: 'ws.png',
      src: envStr,
      x: 2100,
      y: 2100,
      width: 200,
      height: 200,
    });
    const synced = await receivedByB;
    assert.ok(synced.src.startsWith('/api/media/v/'));
    const fetchedMediaId = synced.src.slice('/api/media/v/'.length);

    for (const preferAesGcm of [true, false]) {
      const sockMediaRes = await new Promise<{
        ok: boolean;
        mode?: 'aes-gcm' | 'xstream';
        nonceB64?: string;
        salt?: string;
        mimeType?: string;
        body?: Uint8Array | ArrayBuffer;
      }>((res) => {
        sockB!.emit('media:fetch', { mediaId: fetchedMediaId, preferAesGcm }, res);
      });
      assert.equal(sockMediaRes.ok, true);
      assert.ok(sockMediaRes.body && sockMediaRes.nonceB64 && sockMediaRes.salt);
      const encBytes =
        sockMediaRes.body instanceof Uint8Array
          ? sockMediaRes.body
          : new Uint8Array(sockMediaRes.body);
      const nonce = base64UrlToBytes(sockMediaRes.nonceB64);
      const keyCtx = `${fetchedMediaId}:${sockMediaRes.salt}`;
      const plain =
        sockMediaRes.mode === 'aes-gcm'
          ? await decryptAesGcmPacket(encBytes, nonce, keyCtx)
          : applyStreamCipher(encBytes, nonce, keyCtx);
      assert.ok(plain);
      const unpacked = unpackProtectedMediaBytes(plain);
      assert.ok(unpacked);
      assert.deepEqual(Array.from(unpacked.imageBytes), Array.from(rawPng));
    }

    // 3. Invalid image payload must emit explicit `image:rejected` instead of silently dropping
    const rejectedP = new Promise<{ rejectedId?: string; reason?: string }>((res) =>
      sockA!.once('image:rejected', res)
    );
    sockA.emit('image:upsert', {
      id: 'img_bad_payload_1',
      authorId: 'a',
      authorName: 'Alice',
      name: 'bad.png',
      src: 'javascript:alert(1)',
      x: 2100,
      y: 2100,
      width: 200,
      height: 200,
    });
    const rejected = await rejectedP;
    assert.equal(rejected.rejectedId, 'img_bad_payload_1');
    assert.equal(rejected.reason, 'invalid_payload');
  } finally {
    sockA?.disconnect();
    sockB?.disconnect();
    child.kill();
    await new Promise((r) => setTimeout(r, 200));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Level & XP System: matches hard cumulative progression formula and NOTRI multipliers', () => {
  // Level 1 -> 2 needs 25 XP; Level L -> L+1 needs (totalExpPrevLevel + 50 * L)
  assert.equal(getTotalXpForLevel(1), 0);
  assert.equal(getTotalXpForLevel(2), 25);
  assert.equal(getTotalXpForLevel(3), 150); // 25 + (25 + 50*2) = 150
  assert.equal(getTotalXpForLevel(4), 450); // 150 + (150 + 50*3) = 450
  assert.equal(getTotalXpForLevel(5), 1100); // 450 + (450 + 50*4) = 1100

  const p0 = computeLevelProgress(0);
  assert.equal(p0.level, 1);
  assert.equal(p0.xpNeededForNext, 25);

  const p2 = computeLevelProgress(25);
  assert.equal(p2.level, 2);
  assert.equal(p2.xpIntoLevel, 0);
  assert.equal(p2.xpNeededForNext, 125);

  const p3 = computeLevelProgress(150);
  assert.equal(p3.level, 3);
  assert.equal(p3.xpNeededForNext, 300);

  // Per-minute XP rates
  assert.equal(getXpGainPerMinute({ isProDrawing: false }), 1);
  assert.equal(getXpGainPerMinute({ isProDrawing: true }), 2);
  assert.equal(getXpGainPerMinute({ isProDrawing: false, isNotri: true }), 1.5);
  assert.equal(getXpGainPerMinute({ isProDrawing: true, isNotri: true }), 3);
  assert.equal(getXpGainPerMinute({ isProDrawing: false, isNotri: true, isNotriPro: true }), 2);
  assert.equal(getXpGainPerMinute({ isProDrawing: true, isNotri: true, isNotriPro: true }), 4);

  // NOTRI custom chat bubble background sanitization & contrast
  const style = sanitizeNotriStylePayload({ chatBubbleBgColor: '#18181b' });
  assert.equal(style.chatBubbleBgColor, '#18181B');
  assert.equal(isHexColorDark('#18181B'), true);
  assert.equal(isHexColorDark('#EFF6FF'), false);
  assert.equal(sanitizeNotriStylePayload({ chatBubbleBgColor: 'javascript:bad' }).chatBubbleBgColor, null);
});

test('Live Server: Pro Live viewer join announces @ID and XP ticker persists multiplied XP', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-xp-live-'));
  const dbPath = path.join(tmpDir, 'xp.db');
  const tokenPepper = 'xp-live-pepper';

  const seedDb = new AccountDatabase({ dbPath, tokenPepper });
  const artist = seedDb.registerUser({
    username: 'su_artist',
    email: 'su@example.com',
    password: 'Password123!',
    displayName: 'sú',
  });
  seedDb.grantNotriSubscription(artist.user.id, 30, 'notri');
  const viewer = seedDb.registerUser({
    username: 'trut_viewer',
    email: 'trut@example.com',
    password: 'Password123!',
    displayName: 'Trút',
  });
  seedDb.close();

  const port = await new Promise<number>((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const p = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(p)));
    });
    srv.on('error', reject);
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  const child: ChildProcess = spawn('node', ['server.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      APP_DB_PATH: dbPath,
      APP_AUTH_SECRET: tokenPepper,
      ANVA_DISABLE_PRIVATE_ROOM_CAPTCHA: 'true',
      ANVA_XP_TICK_MS: '180',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const waitHealth = async () => {
    const deadline = Date.now() + 12_000;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`${baseUrl}/api/health`);
        if (res.ok) return;
      } catch {
        // retry
      }
      await new Promise((r) => setTimeout(r, 120));
    }
    throw new Error('Server health check timed out');
  };

  let artistSock: ReturnType<typeof ioClient> | null = null;
  let viewerSock: ReturnType<typeof ioClient> | null = null;
  try {
    await waitHealth();

    artistSock = ioClient(baseUrl, {
      transports: ['websocket'],
      auth: { token: artist.token },
      forceNew: true,
    });
    viewerSock = ioClient(baseUrl, {
      transports: ['websocket'],
      auth: { token: viewer.token },
      forceNew: true,
    });
    await Promise.all([
      new Promise<void>((res) => artistSock!.once('connect', () => res())),
      new Promise<void>((res) => viewerSock!.once('connect', () => res())),
    ]);

    const join = (sock: ReturnType<typeof ioClient>, name: string) =>
      new Promise<void>((res) => {
        sock.once('room:state', () => res());
        sock.emit('room:join', {
          roomId: 'ANVA-PUBLIC',
          user: {
            name,
            avatarId: 'nian',
            color: '#2563EB',
            role: 'student',
            x: 2400,
            y: 2500,
            facing: 'right',
            isMoving: false,
            isMicOn: false,
            audioLevel: 0,
          },
        });
      });
    await join(artistSock, 'sú');
    await join(viewerSock, 'Trút');

    // Artist enters Pro drawing mode (NOTRI + Pro = +3 XP per tick!)
    const proOnP = new Promise<void>((res) => {
      const h = (p: { userId?: string; active?: boolean }) => {
        if (p.userId === artist.user.id && p.active) {
          viewerSock!.off('pro:status-changed', h);
          res();
        }
      };
      viewerSock!.on('pro:status-changed', h);
    });
    artistSock.emit('pro:status', { active: true, canvasWidth: 1280, canvasHeight: 800 });
    await proOnP;

    // Viewer joins live spectate -> Artist receives @trut_viewer join system notice
    const joinNoticeP = new Promise<{ isSystem?: boolean; text: string; senderHandle?: string }>((res) =>
      artistSock!.once('pro:live-chat-message', res)
    );
    const artistXpP = new Promise<{ userId: string; xp: number }>((res) => {
      const h = (p: { userId: string; xp: number }) => {
        if (p.userId === artist.user.id && p.xp >= 3) {
          artistSock!.off('user:xp-updated', h);
          res(p);
        }
      };
      artistSock!.on('user:xp-updated', h);
    });

    await new Promise<void>((res) => {
      viewerSock!.emit('pro:spectate', { targetUserId: artist.user.id }, () => res());
    });

    const joinMsg = await joinNoticeP;
    assert.equal(joinMsg.isSystem, true);
    assert.equal(joinMsg.senderHandle, '@trut_viewer');
    assert.match(joinMsg.text, /@trut_viewer/);

    // Verify NOTRI Artist in Pro mode earns >= 3 XP on first tick (2 base * 1.5 NOTRI)
    const xpEvent = await Promise.race([
      artistXpP,
      new Promise<{ userId: string; xp: number }>((_, rej) =>
        setTimeout(() => rej(new Error('Artist XP tick did not fire')), 2500)
      ),
    ]);
    assert.ok(xpEvent.xp >= 3, `Expected >= 3 XP for NOTRI Pro Artist, got ${xpEvent.xp}`);
  } finally {
    artistSock?.disconnect();
    viewerSock?.disconnect();
    child.kill();
    await new Promise((r) => setTimeout(r, 200));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('NSFW Filter Gemini layer: treats safety blocks and sexually_explicit ratings as blocked=true', () => {
  const promptBlocked = evaluateGeminiModerationResponse({
    promptFeedback: { blockReason: 'SAFETY' },
  });
  assert.equal(promptBlocked?.blocked, true);
  assert.equal(promptBlocked?.engine, 'gemini');

  const candidateBlocked = evaluateGeminiModerationResponse({
    candidates: [{ finishReason: 'PROHIBITED_CONTENT' }],
  });
  assert.equal(candidateBlocked?.blocked, true);

  const ratingBlocked = evaluateGeminiModerationResponse({
    candidates: [
      {
        finishReason: 'STOP',
        safetyRatings: [
          { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', probability: 'HIGH', blocked: false },
        ],
      },
    ],
  });
  assert.equal(ratingBlocked?.blocked, true);

  const safeJson = evaluateGeminiModerationResponse({
    text: JSON.stringify({ nsfw: false, category: 'safe', confidence: 0.05 }),
  });
  assert.equal(safeJson?.blocked, false);

  const nsfwJson = evaluateGeminiModerationResponse({
    text: JSON.stringify({ nsfw: true, category: 'hentai', confidence: 0.91 }),
  });
  assert.equal(nsfwJson?.blocked, true);
});

test('Image Quota Policy & 5h Window Reset: Public tiered limits vs Unlimited Private rooms', () => {
  // Policy matrix
  assert.deepEqual(
    resolveImageQuotaPolicy({ isPrivateRoom: false, isAuthenticated: false }),
    { unlimited: false, limit: GUEST_PUBLIC_DAILY_IMAGE_LIMIT, windowType: 'daily' }
  );
  assert.deepEqual(
    resolveImageQuotaPolicy({ isPrivateRoom: false, isAuthenticated: true }),
    { unlimited: false, limit: LOGGED_IN_PUBLIC_WINDOW_IMAGE_LIMIT, windowType: '5h' }
  );
  assert.deepEqual(
    resolveImageQuotaPolicy({ isPrivateRoom: false, isAuthenticated: true, isNotri: true }),
    { unlimited: false, limit: NOTRI_PUBLIC_WINDOW_IMAGE_LIMIT, windowType: '5h' }
  );
  assert.deepEqual(
    resolveImageQuotaPolicy({
      isPrivateRoom: false,
      isAuthenticated: true,
      isNotri: true,
      isNotriPro: true,
    }),
    { unlimited: false, limit: NOTRI_PRO_PUBLIC_WINDOW_IMAGE_LIMIT, windowType: '5h' }
  );
  assert.deepEqual(
    resolveImageQuotaPolicy({ isPrivateRoom: true, isAuthenticated: false }),
    { unlimited: true, limit: 0, windowType: 'unlimited' }
  );
  assert.deepEqual(
    resolveImageQuotaPolicy({ isPrivateRoom: false, isAuthenticated: true, isAdmin: true }),
    { unlimited: true, limit: 0, windowType: 'unlimited' }
  );

  // SQLite 5-hour sliding window auto-reset check
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-quota-win-'));
  try {
    const db = new AccountDatabase({ dbPath: path.join(tmpDir, 'quota.db') });
    const t0 = 1_700_000_000_000;
    const owner = 'acct:user_quota_test';
    assert.equal(db.getWindowImageUploadState(owner, t0).used, 0);

    for (let i = 1; i <= 5; i += 1) {
      const st = db.incrementWindowImageUploadCount(owner, t0 + i * 1000);
      assert.equal(st.used, i);
      assert.equal(st.windowStart, t0 + 1000);
      assert.equal(st.resetAt, t0 + 1000 + IMAGE_QUOTA_WINDOW_MS);
    }
    assert.equal(db.getWindowImageUploadState(owner, t0 + IMAGE_QUOTA_WINDOW_MS - 5000).used, 5);

    // Once 5 hours pass from windowStart, quota resets cleanly to 0
    const after5h = t0 + 1000 + IMAGE_QUOTA_WINDOW_MS + 1;
    assert.equal(db.getWindowImageUploadState(owner, after5h).used, 0);
    const fresh = db.incrementWindowImageUploadCount(owner, after5h);
    assert.equal(fresh.used, 1);
    assert.equal(fresh.windowStart, after5h);
    db.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Live Server: Public tiered quotas (Guest 3/day, Account 5/5h, NOTRI 50/5h, PRO 100/5h) and Unlimited Private rooms', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-live-quotas-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const pepper = 'test-quota-pepper-0123456789abcdef';
  const port = await new Promise<number>((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const p = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(p)));
    });
    srv.on('error', reject);
  });
  const baseUrl = `http://127.0.0.1:${port}`;

  const child = spawn(process.execPath, ['server.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'production',
      APP_DB_PATH: dbPath,
      APP_AUTH_SECRET: pepper,
      ANVA_NSFW_ML: 'off',
      ANVA_DISABLE_PRIVATE_ROOM_CAPTCHA: 'true',
      ANVA_MAX_JOINS_PER_WINDOW: '60',
      ANVA_MAX_SOCKETS_PER_IP: '20',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const sockets: Array<ReturnType<typeof ioClient>> = [];
  let db: AccountDatabase | null = null;
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Server startup timed out')), 12000);
      child.stdout?.on('data', (d) => {
        if (String(d).includes('Anva World server listening')) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.once('exit', (c) => {
        clearTimeout(timer);
        reject(new Error(`Server exited early: ${c}`));
      });
    });

    db = new AccountDatabase({ dbPath, tokenPepper: pepper });
    const regAcc = db.registerUser({
      username: 'quota_reg',
      email: 'quota_reg@example.com',
      password: 'Password123!',
      displayName: 'RegularUser',
    });
    const notriAcc = db.registerUser({
      username: 'quota_notri',
      email: 'quota_notri@example.com',
      password: 'Password123!',
      displayName: 'NotriUser',
    });
    db.grantNotriSubscription(notriAcc.user.id, 30, 'notri');

    const proAcc = db.registerUser({
      username: 'quota_pro',
      email: 'quota_pro@example.com',
      password: 'Password123!',
      displayName: 'ProUser',
    });
    db.grantNotriSubscription(proAcc.user.id, 365, 'notri_pro');

    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

    const connectAndJoin = async (
      roomId: string,
      name: string,
      token?: string
    ): Promise<{
      sock: ReturnType<typeof ioClient>;
      quota: { used: number; limit: number; unlimited: boolean; windowType?: string };
    }> => {
      const sock = ioClient(baseUrl, {
        transports: ['websocket'],
        auth: token ? { token } : undefined,
        forceNew: true,
        reconnection: false,
      });
      sockets.push(sock);
      await new Promise<void>((res) => sock.once('connect', () => res()));
      const stateP = new Promise<{
        dailyImageQuota: { used: number; limit: number; unlimited: boolean; windowType?: string };
      }>((res) => sock.once('room:state', res));
      sock.emit('room:join', {
        roomId,
        user: {
          name,
          avatarId: 'nian',
          color: '#2563EB',
          role: 'student',
          x: 2400,
          y: 2500,
          facing: 'right',
          isMoving: false,
          isMicOn: false,
          audioLevel: 0,
        },
      });
      const st = await stateP;
      return { sock, quota: st.dailyImageQuota };
    };

    // 1. Unauthenticated guest in Public room -> 3/day, 4th rejected
    const guest = await connectAndJoin('ANVA-PUBLIC', 'KhachTest');
    assert.equal(guest.quota.limit, 3);
    assert.equal(guest.quota.unlimited, false);
    assert.equal(guest.quota.windowType, 'daily');
    for (let i = 1; i <= 3; i += 1) {
      const qP = new Promise<{ used: number }>((res) => guest.sock.once('image:quota-updated', res));
      guest.sock.emit('image:upsert', {
        id: `q_guest_${i}`,
        x: 400 + i * 50,
        y: 400,
        width: 100,
        height: 100,
        src: tinyPng,
        name: `g_${i}.png`,
      });
      assert.equal((await qP).used, i);
    }
    const guestLimP = new Promise<{ rejectedId?: string; limit?: number }>((res) =>
      guest.sock.once('image:daily-limit-reached', res)
    );
    guest.sock.emit('image:upsert', {
      id: 'q_guest_4',
      x: 700,
      y: 400,
      width: 100,
      height: 100,
      src: tinyPng,
      name: 'g_4.png',
    });
    const guestLim = await guestLimP;
    assert.equal(guestLim.rejectedId, 'q_guest_4');
    assert.equal(guestLim.limit, 3);

    // 2. Logged-in regular account in Public room -> 5/5h
    const reg = await connectAndJoin('ANVA-PUBLIC', 'RegularUser', regAcc.token);
    assert.equal(reg.quota.limit, 5);
    assert.equal(reg.quota.unlimited, false);
    assert.equal(reg.quota.windowType, '5h');

    // 3. NOTRI account in Public room -> 50/5h
    const notri = await connectAndJoin('ANVA-PUBLIC', 'NotriUser', notriAcc.token);
    assert.equal(notri.quota.limit, 50);
    assert.equal(notri.quota.unlimited, false);
    assert.equal(notri.quota.windowType, '5h');

    // 4. NOTRI PRO account in Public room -> 100/5h
    const pro = await connectAndJoin('ANVA-PUBLIC', 'ProUser', proAcc.token);
    assert.equal(pro.quota.limit, 100);
    assert.equal(pro.quota.unlimited, false);
    assert.equal(pro.quota.windowType, '5h');

    // 5. Private room -> UNLIMITED for everyone (even unauthenticated guest who already hit 3/3 in Public!)
    const privGuest = await connectAndJoin('PRIV-QUOTA-99', 'KhachPriv');
    assert.equal(privGuest.quota.unlimited, true);
    assert.equal(privGuest.quota.windowType, 'unlimited');
    for (let i = 1; i <= 5; i += 1) {
      const upP = new Promise<{ id: string }>((res) => privGuest.sock.once('image:upsert', res));
      privGuest.sock.emit('image:upsert', {
        id: `q_priv_${i}`,
        x: 500 + i * 60,
        y: 500,
        width: 100,
        height: 100,
        src: tinyPng,
        name: `p_${i}.png`,
      });
      assert.equal((await upP).id, `q_priv_${i}`);
    }
  } finally {
    for (const s of sockets) s.disconnect();
    db?.close();
    child.kill();
    await new Promise((r) => setTimeout(r, 200));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Auth API: register confirmPassword, remember-me quick-login rotation, change password, and email OTP reset', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-auth-pw-'));
  const dbPath = path.join(tmpDir, 'auth.db');
  const db = new AccountDatabase({ dbPath, tokenPepper: 'auth-pw-test-pepper' });

  const sentEmails: Array<{ to: string; username: string; code: string; expiresMinutes: number }> = [];
  const app = express();
  app.use(
    '/api',
    createAccountApiRouter(
      db,
      async () => null,
      undefined,
      undefined,
      undefined,
      async (payload) => {
        sentEmails.push(payload);
        return { sent: true, provider: 'smtp' };
      }
    )
  );
  const server = http.createServer(app);
  await new Promise<void>((res) => server.listen(0, '127.0.0.1', () => res()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Register rejects mismatched confirmPassword
    const mismatchRes = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'pwuser01',
        email: 'pwuser01@example.com',
        password: 'Password123!',
        confirmPassword: 'Password999!',
      }),
    });
    assert.equal(mismatchRes.status, 400);

    // 2. Register with matching confirmPassword + rememberMe=true returns token & rememberToken
    const regRes = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'pwuser01',
        email: 'pwuser01@example.com',
        password: 'Password123!',
        confirmPassword: 'Password123!',
        rememberMe: true,
      }),
    });
    assert.equal(regRes.status, 201);
    const regData = (await regRes.json()) as {
      user: { id: string; hasLocalPassword?: boolean };
      token: string;
      rememberToken?: string;
    };
    assert.equal(regData.user.hasLocalPassword, true);
    assert.ok(regData.rememberToken && regData.rememberToken.length > 20);

    // 3. Even after session logout, quick-login rotates rememberToken & restores session
    await fetch(`${base}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${regData.token}` },
    });
    const quickRes = await fetch(`${base}/api/auth/quick-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rememberToken: regData.rememberToken }),
    });
    assert.equal(quickRes.status, 200);
    const quickData = (await quickRes.json()) as { token: string; rememberToken: string };
    assert.ok(quickData.token && quickData.rememberToken !== regData.rememberToken);

    // Old rememberToken cannot be replayed after rotation
    const replayRes = await fetch(`${base}/api/auth/quick-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rememberToken: regData.rememberToken }),
    });
    assert.equal(replayRes.status, 401);

    // Create a second active session on another device
    const otherLoginRes = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'pwuser01', password: 'Password123!' }),
    });
    const otherLogin = (await otherLoginRes.json()) as { token: string };

    // 4. Change password rejects wrong currentPassword, succeeds with valid password & revokes other sessions
    const badChangeRes = await fetch(`${base}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${quickData.token}`,
      },
      body: JSON.stringify({
        currentPassword: 'WrongPassword!',
        newPassword: 'NewPassword456!',
        confirmPassword: 'NewPassword456!',
      }),
    });
    assert.equal(badChangeRes.status, 400);

    const goodChangeRes = await fetch(`${base}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${quickData.token}`,
      },
      body: JSON.stringify({
        currentPassword: 'Password123!',
        newPassword: 'NewPassword456!',
        confirmPassword: 'NewPassword456!',
        keepRememberMe: false,
      }),
    });
    assert.equal(goodChangeRes.status, 200);

    // Current session remains valid, other device session & old rememberToken are revoked
    const meCurrent = await fetch(`${base}/api/auth/me`, {
      headers: { Authorization: `Bearer ${quickData.token}` },
    });
    assert.equal(meCurrent.status, 200);
    const meOther = await fetch(`${base}/api/auth/me`, {
      headers: { Authorization: `Bearer ${otherLogin.token}` },
    });
    assert.equal(meOther.status, 401);
    const staleQuick = await fetch(`${base}/api/auth/quick-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rememberToken: quickData.rememberToken }),
    });
    assert.equal(staleQuick.status, 401);

    // 5. Forgot password sends 6-digit email OTP (and stays neutral on unknown email)
    const unknownForgot = await fetch(`${base}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nobody@example.com' }),
    });
    assert.equal(unknownForgot.status, 200);
    assert.equal(sentEmails.length, 0);

    const forgotRes = await fetch(`${base}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'pwuser01@example.com' }),
    });
    assert.equal(forgotRes.status, 200);
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to, 'pwuser01@example.com');
    assert.match(sentEmails[0].code, /^\d{6}$/);

    // Wrong OTP is rejected
    const wrongOtpRes = await fetch(`${base}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'pwuser01@example.com',
        code: sentEmails[0].code === '000000' ? '111111' : '000000',
        newPassword: 'ResetPassword789!',
        confirmPassword: 'ResetPassword789!',
      }),
    });
    assert.equal(wrongOtpRes.status, 400);

    // Genuine OTP resets password, revokes all active sessions, and allows login with new password
    const resetRes = await fetch(`${base}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'pwuser01@example.com',
        code: sentEmails[0].code,
        newPassword: 'ResetPassword789!',
        confirmPassword: 'ResetPassword789!',
      }),
    });
    assert.equal(resetRes.status, 200);

    // Previous session was revoked by password reset
    const meAfterReset = await fetch(`${base}/api/auth/me`, {
      headers: { Authorization: `Bearer ${quickData.token}` },
    });
    assert.equal(meAfterReset.status, 401);

    // Same OTP cannot be reused
    const reuseOtp = await fetch(`${base}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'pwuser01@example.com',
        code: sentEmails[0].code,
        newPassword: 'AnotherPassword000!',
        confirmPassword: 'AnotherPassword000!',
      }),
    });
    assert.equal(reuseOtp.status, 400);

    // Login with reset password succeeds
    const finalLogin = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: 'pwuser01@example.com',
        password: 'ResetPassword789!',
      }),
    });
    assert.equal(finalLogin.status, 200);
  } finally {
    await new Promise<void>((res) => server.close(() => res()));
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Rift Arena Engine: 10k×20k arena, tiered start mass, default bot names, AETHER hide/split-at-1500, and 3 special items', () => {
  assert.equal(computeRiftGameTier(0).tier, 1);
  assert.ok(computeRiftGameTier(120).tier >= 3);

  // 1. Default 10,000 x 20,000 arena, tiered start masses (10 / 25 / 50), and clean default bot names (no ECHO)
  assert.equal(resolveRiftStartMass({}), 10);
  assert.equal(resolveRiftStartMass({ isNotri: true }), 25);
  assert.equal(resolveRiftStartMass({ isNotri: true, isNotriPro: true }), 50);

  const arena = new RiftArenaEngine();
  assert.equal(arena.width, RIFT_ARENA_WIDTH);
  assert.equal(arena.height, RIFT_ARENA_HEIGHT);
  assert.equal(arena.width, 10000);
  assert.equal(arena.height, 20000);

  const regJoined = arena.joinPlayer({
    id: 'p_rift_reg',
    name: 'Miku',
    avatarId: 'miku',
    color: '#2563EB',
  });
  const notriJoined = arena.joinPlayer({
    id: 'p_rift_notri',
    name: 'Nian',
    avatarId: 'nian',
    isNotri: true,
  });
  const proJoined = arena.joinPlayer({
    id: 'p_rift_pro',
    name: 'Shizuku',
    avatarId: 'shizuku',
    isNotri: true,
    isNotriPro: true,
  });
  assert.equal(regJoined.alive, true);
  assert.equal(regJoined.totalMass, 10);
  assert.equal(notriJoined.totalMass, 25);
  assert.equal(proJoined.totalMass, 50);
  assert.equal(arena.getHumanCount(), 3);

  // Regular player at 10 mass (r=31.62) is below minSplitRadius (59.16) -> split returns false
  assert.equal(arena.splitPlayer('p_rift_reg'), false);
  // NOTRI PRO at 50 mass (r=70.71) is above minSplitRadius (59.16) -> split works immediately
  assert.equal(arena.splitPlayer('p_rift_pro'), true);

  // Verify zero bots have "ECHO" prefix and viewport-culled snapshot exposes radarHazards
  const fullSnap = arena.getSnapshot(false);
  const bots = fullSnap.players.filter((p) => p.isBot);
  assert.ok(bots.length > 0, 'Expected active bots in arena');
  for (const bot of bots) {
    assert.equal(
      bot.name.toUpperCase().includes('ECHO'),
      false,
      `Bot name must use default character name without ECHO, got "${bot.name}"`
    );
  }
  const culledSnap = arena.getSnapshotForPlayer('p_rift_reg');
  assert.ok(
    culledSnap.foods.length < fullSnap.foods.length,
    `Expected viewport culling to reduce foods (${culledSnap.foods.length} < ${fullSnap.foods.length})`
  );
  assert.ok(
    Array.isArray(culledSnap.radarHazards) && culledSnap.radarHazards.length === fullSnap.hazards.length,
    'Expected radarHazards to preserve full minimap AETHER positions'
  );

  // 2. Small player (mass 10, r=31.62 < 72 * 1.08) can HIDE safely inside an AETHER block without popping it
  const hideArena = new RiftArenaEngine(1600, 1600);
  hideArena.joinPlayer({ id: 'small_p', name: 'Small', avatarId: 'miku' });
  const internalHide = hideArena as unknown as {
    players: Map<string, { mouseX: number; mouseY: number; cells: Array<{ x: number; y: number; r: number; size: number; mass: number }> }>;
    hazards: Map<number, { id: number; x: number; y: number; r: number; size: number }>;
  };
  const smallPlayer = internalHide.players.get('small_p')!;
  const hideHz = Array.from(internalHide.hazards.values())[0];
  smallPlayer.cells[0].x = hideHz.x;
  smallPlayer.cells[0].y = hideHz.y;
  smallPlayer.mouseX = hideHz.x;
  smallPlayer.mouseY = hideHz.y;
  const hazardCountBeforeHide = internalHide.hazards.size;
  hideArena.step();
  const afterHide = hideArena.getSnapshot(true);
  const smallSnap = afterHide.players.find((p) => p.id === 'small_p')!;
  assert.equal(smallSnap.cells.length, 1, 'Small player hiding inside AETHER block must NOT split');
  assert.equal(internalHide.hazards.size, hazardCountBeforeHide, 'AETHER block must remain intact when small player hides inside');

  // 3. Medium cell (r=90, mass 81 < 1500) touching AETHER block burst-pops (virus-pop)
  const medArena = new RiftArenaEngine(1600, 1600);
  medArena.joinPlayer({ id: 'med_p', name: 'Med', avatarId: 'nian' });
  const internalMed = medArena as unknown as {
    players: Map<string, { cells: Array<{ x: number; y: number; r: number; size: number; mass: number }> }>;
    hazards: Map<number, { id: number; x: number; y: number; r: number; size: number }>;
  };
  const medCell = internalMed.players.get('med_p')!.cells[0];
  medCell.r = 90;
  medCell.size = 90 * 90;
  medCell.mass = medCell.size / 100;
  const firstHz = Array.from(internalMed.hazards.values())[0];
  firstHz.x = medCell.x;
  firstHz.y = medCell.y;
  firstHz.r = RIFT_HAZARD_MIN_RADIUS;
  firstHz.size = RIFT_HAZARD_MIN_RADIUS * RIFT_HAZARD_MIN_RADIUS;

  assert.equal(medArena.ejectPlayerMass('med_p'), true);
  medArena.step();
  const afterMedPop = medArena.getSnapshot(true);
  const medPlayerSnap = afterMedPop.players.find((p) => p.id === 'med_p')!;
  assert.ok(
    medPlayerSnap.cells.length >= 2,
    `Expected medium cell (r=90) hitting AETHER block to split, got ${medPlayerSnap.cells.length} cells`
  );
  assert.ok(
    afterMedPop.events.some((ev) => ev.kind === 'virus-pop' && ev.playerId === 'med_p'),
    'Expected virus-pop event when medium cell hits AETHER block'
  );

  // 4. Large cell (mass >= 1500) eating AETHER block STILL splits cleanly in half (làm đôi - 2 cells)!
  const largeArena = new RiftArenaEngine(2400, 2400);
  largeArena.joinPlayer({ id: 'large_p', name: 'Large', avatarId: 'shizuku' });
  const internalLarge = largeArena as unknown as {
    players: Map<string, { cells: Array<{ x: number; y: number; r: number; size: number; mass: number }> }>;
    hazards: Map<number, { id: number; x: number; y: number; r: number; size: number }>;
  };
  const largeCell = internalLarge.players.get('large_p')!.cells[0];
  const largeStartR = Math.sqrt(RIFT_AETHER_LARGE_SPLIT_MASS * 100);
  largeCell.r = largeStartR;
  largeCell.size = largeStartR * largeStartR;
  largeCell.mass = RIFT_AETHER_LARGE_SPLIT_MASS;
  const gHz = Array.from(internalLarge.hazards.values())[0];
  internalLarge.hazards.clear();
  internalLarge.hazards.set(gHz.id, gHz);
  gHz.x = largeCell.x;
  gHz.y = largeCell.y;
  gHz.r = RIFT_HAZARD_MIN_RADIUS;
  gHz.size = RIFT_HAZARD_MIN_RADIUS * RIFT_HAZARD_MIN_RADIUS;

  largeArena.step();
  const afterLarge = largeArena.getSnapshot(true);
  const largeSnap = afterLarge.players.find((p) => p.id === 'large_p')!;
  assert.equal(
    largeSnap.cells.length,
    2,
    `Large cell (mass=${RIFT_AETHER_LARGE_SPLIT_MASS}) eating AETHER block must split in half (2 cells), got ${largeSnap.cells.length}`
  );
  assert.ok(
    afterLarge.events.some((ev) => ev.kind === 'aether-half-split' && ev.playerId === 'large_p'),
    'Expected aether-half-split event when mass>=1500 cell eats AETHER block'
  );
  assert.ok(RIFT_AGAR_CONFIG.playerMaxCells === 16);

  // 5. Special item probabilities (0.5% blind, 1% +10% EXP, 1% -50% slow, 5% speed) & live consumption effects
  assert.equal(rollRiftFoodKind(0.002), 'blind');
  assert.equal(rollRiftFoodKind(0.008), 'exp');
  assert.equal(rollRiftFoodKind(0.02), 'slow');
  assert.equal(rollRiftFoodKind(0.05), 'speed');
  assert.equal(rollRiftFoodKind(0.1), 'normal');

  const itemArena = new RiftArenaEngine(1600, 1600);
  itemArena.joinPlayer({ id: 'item_p', name: 'Runner', avatarId: 'dusk', isNotriPro: true });
  const internalItem = itemArena as unknown as {
    players: Map<string, { gameXp: number; cells: Array<{ x: number; y: number; r: number }> }>;
    foods: Map<number, { id: number; x: number; y: number; r: number; size: number; c: number; kind: string; removed: boolean }>;
  };
  const itemPlayer = internalItem.players.get('item_p')!;
  itemPlayer.gameXp = 200;
  const ic = itemPlayer.cells[0];
  internalItem.foods.clear();
  internalItem.foods.set(9001, { id: 9001, x: ic.x, y: ic.y, r: 22, size: 484, c: 0, kind: 'speed', removed: false });
  internalItem.foods.set(9002, { id: 9002, x: ic.x, y: ic.y, r: 24, size: 576, c: 1, kind: 'exp', removed: false });
  internalItem.foods.set(9003, { id: 9003, x: ic.x, y: ic.y, r: 22, size: 484, c: 2, kind: 'blind', removed: false });
  internalItem.foods.set(9004, { id: 9004, x: ic.x, y: ic.y, r: 22, size: 484, c: 3, kind: 'slow', removed: false });

  itemArena.step();
  const afterItems = itemArena.getSnapshot(true);
  const itemSnap = afterItems.players.find((p) => p.id === 'item_p')!;
  assert.ok((itemSnap.speedBoostMs ?? 0) > 4000, 'Expected speed boost timer after eating speed item');
  assert.ok((itemSnap.slowMs ?? 0) > 4000, 'Expected -50% slow debuff timer after eating slow item');
  assert.ok((itemSnap.blindMs ?? 0) > 6000, 'Expected dark-crimson blind timer after eating blind item');
  // Started at 200 gameXp: +4 (speed) + 20 (+10% of ~204) + 6 (blind) + 4 (slow) = >= 230
  assert.ok(itemSnap.gameXp >= 225, `Expected +10% EXP bonus to raise gameXp >= 225, got ${itemSnap.gameXp}`);
  assert.ok(afterItems.events.some((ev) => ev.kind === 'item-speed'));
  assert.ok(afterItems.events.some((ev) => ev.kind === 'item-slow'));
  assert.ok(afterItems.events.some((ev) => ev.kind === 'item-exp'));
  assert.ok(afterItems.events.some((ev) => ev.kind === 'item-blind'));

  // 6. Vertical right-border Rift alignment at ~5/6 height (flush ON TOP of x=5000 border, 0px outside)
  assert.equal(RIFT_PORTAL_X + 52, 5000, 'Right edge of 104px vertical Rift must sit flush on x=5000 border');
  assert.ok(
    Math.abs(RIFT_PORTAL_Y - (5000 * 5) / 6) <= 10,
    `Vertical Rift Y must sit at ~5/6 of right edge (4167), got ${RIFT_PORTAL_Y}`
  );
  assert.ok(RIFT_RETURN_DEFAULT_X >= 4600 && RIFT_RETURN_DEFAULT_X <= 4910);
  assert.ok(RIFT_RETURN_DEFAULT_Y >= 3860 && RIFT_RETURN_DEFAULT_Y <= 4480);

  // 7. Delta netcode compression: steady-state 30Hz delta packet is vastly smaller than full snapshot
  const keyframe = arena.getSnapshotForPlayer('p_rift_reg', true);
  arena.step();
  const { delta: delta1 } = arena.getDeltaForPlayer('p_rift_reg');
  arena.step();
  const { delta: delta2 } = arena.getDeltaForPlayer('p_rift_reg');
  const fullBytes = Buffer.byteLength(JSON.stringify(keyframe), 'utf8');
  const deltaBytes = Buffer.byteLength(JSON.stringify(delta2), 'utf8');
  assert.ok(delta1.seq === 1 && delta2.seq === 2);
  assert.equal(delta2.pr, undefined, 'Steady-state delta must omit unchanged player profiles');
  assert.ok(
    deltaBytes < fullBytes * 0.45,
    `Expected compact delta (${deltaBytes}B) to be <45% of full snapshot (${fullBytes}B)`
  );

  // 8. Pure binary downlink codec (`RIFT_BIN_OP_DELTA`): even smaller than JSON delta & lossless round-trip!
  const encCtx = {
    getNetId: (pid: string) => arena.getPlayerNetId(pid),
    sentNetIds: new Set<number>(),
  };
  const decCtx = { netIdToPlayerId: new Map<number, string>() };
  const bin1 = encodeRiftDeltaBinary(delta1, encCtx);
  const dec1 = decodeRiftDeltaBinary(bin1, decCtx);
  assert.ok(dec1 && dec1.seq === delta1.seq && dec1.hc === delta1.hc);
  assert.equal(dec1!.p.length, delta1.p.length);

  const bin2 = encodeRiftDeltaBinary(delta2, encCtx);
  const dec2 = decodeRiftDeltaBinary(bin2, decCtx);
  assert.ok(dec2 && dec2.seq === delta2.seq && dec2.p.length === delta2.p.length);
  assert.equal(dec2!.p[0][0], delta2.p[0][0], 'Binary dictionary must preserve exact player IDs');
  assert.ok(
    bin2.byteLength < deltaBytes * 0.65,
    `Expected binary steady frame (${bin2.byteLength}B) to beat JSON delta (${deltaBytes}B) by >35%`
  );
});

test('Rift Smart Bot AI: fixed 5 planet bots, pink mother-cell virus, predator flee + AETHER cover, co-op pincer trap, omniscient items & hazard avoidance', () => {
  // 1. Population cap: always exactly 5 cartoon planet bots whenever at least 1 human is in the Rift
  assert.equal(resolveDesiredBotCount(0), 0);
  assert.equal(resolveDesiredBotCount(1), 5);
  assert.equal(resolveDesiredBotCount(6), 5);
  assert.equal(resolveDesiredBotCount(9), 5);
  assert.equal(resolveDesiredBotCount(10), 5);
  assert.equal(resolveDesiredBotCount(14), 5);

  const popArena = new RiftArenaEngine(4000, 4000);
  for (let i = 1; i <= 9; i += 1) {
    popArena.joinPlayer({ id: `h_${i}`, name: `Player${i}`, avatarId: 'miku' });
  }
  assert.equal(popArena.getHumanCount(), 9);
  assert.equal(popArena.getBotCount(), 5, 'Expected fixed 5 planet bots when 9 humans are online');

  const botProfiles = popArena.getSnapshot(false).players.filter((p) => p.id.startsWith('bot_planet_'));
  assert.equal(botProfiles.length, 5);
  assert.ok(
    botProfiles.every((b) => b.avatarId.startsWith('planet_') && /^[A-Z][a-z]+$/.test(b.name)),
    `Expected all 5 bots to use English planet names and planet_* avatar IDs, got ${botProfiles.map((b) => `${b.name}:${b.avatarId}`).join(', ')}`
  );

  popArena.joinPlayer({ id: 'h_10', name: 'Player10', avatarId: 'nian' });
  assert.equal(popArena.getHumanCount(), 10);
  assert.equal(popArena.getBotCount(), 5, 'Expected fixed 5 planet bots even with 10 human players');

  popArena.leavePlayer('h_10');
  assert.equal(popArena.getBotCount(), 5);

  // Pink Mother-Cell virus emits normal-only energy food blocks around itself (never special items)
  const motherArena = new RiftArenaEngine(4000, 4000);
  motherArena.joinPlayer({ id: 'obs_h', name: 'Observer', avatarId: 'miku' });
  const mInt = motherArena as unknown as {
    hazards: Map<number, { id: number; x: number; y: number; r: number; size: number; kind: 'aether' | 'mother'; removed: boolean }>;
    foods: Map<number, { id: number; x: number; y: number; r: number; size: number; c: number; kind: string; removed: boolean }>;
    tick: number;
  };
  mInt.hazards.clear();
  mInt.foods.clear();
  mInt.hazards.set(77, { id: 77, x: 2000, y: 2000, r: 72, size: 72 * 72, kind: 'mother', removed: false });
  for (let t = 0; t < 20; t += 1) {
    motherArena.step();
  }
  const spawnedAroundMother = Array.from(mInt.foods.values()).filter(
    (f) => Math.hypot(f.x - 2000, f.y - 2000) <= 320
  );
  assert.ok(spawnedAroundMother.length >= 2, `Expected pink mother-cell virus to emit nearby food, got ${spawnedAroundMother.length}`);
  assert.ok(
    spawnedAroundMother.every((f) => f.kind === 'normal'),
    'Pink mother-cell virus must emit ONLY normal energy food (no special item effects)'
  );

  // 2. Predator evasion & AETHER shelter (small hides INSIDE AETHER, medium tucks BEHIND AETHER)
  const fleeArena = new RiftArenaEngine(4000, 4000);
  fleeArena.joinPlayer({ id: 'pred_human', name: 'Hunter', avatarId: 'shizuku' });
  type InternalArenaAccess = {
    players: Map<
      string,
      {
        id: string;
        isBot: boolean;
        alive: boolean;
        mouseX: number;
        mouseY: number;
        botDecisionTick: number;
        cells: Array<{ x: number; y: number; r: number; size: number; mass: number }>;
      }
    >;
    hazards: Map<number, { id: number; x: number; y: number; r: number; size: number; kind: 'aether' | 'mother'; removed: boolean }>;
    foods: Map<
      number,
      { id: number; x: number; y: number; r: number; size: number; c: number; kind: string; removed: boolean }
    >;
  };
  const fInt = fleeArena as unknown as InternalArenaAccess;
  const predHuman = fInt.players.get('pred_human')!;
  predHuman.cells[0].x = 1200;
  predHuman.cells[0].y = 2000;
  predHuman.cells[0].r = 160;
  predHuman.cells[0].size = 160 * 160;
  predHuman.cells[0].mass = 256;

  // Keep only 2 deterministic bots: one small (can hide inside AETHER) and one medium (tucks behind AETHER)
  const fleeBots = Array.from(fInt.players.values()).filter((p) => p.isBot);
  const smallBot = fleeBots[0];
  const medBot = fleeBots[1];
  for (const extra of fleeBots.slice(2)) {
    fInt.players.delete(extra.id);
  }
  smallBot.cells[0].x = 1480;
  smallBot.cells[0].y = 2000;
  smallBot.cells[0].r = 44; // < 77.76 -> hides INSIDE AETHER
  smallBot.cells[0].size = 44 * 44;
  smallBot.cells[0].mass = 19.36;
  smallBot.botDecisionTick = 0;

  medBot.cells[0].x = 1420;
  medBot.cells[0].y = 2360;
  medBot.cells[0].r = 95; // >= 77.76 -> cannot enter, tucks BEHIND AETHER opposite predator
  medBot.cells[0].size = 95 * 95;
  medBot.cells[0].mass = 90.25;
  medBot.botDecisionTick = 0;

  fInt.hazards.clear();
  fInt.hazards.set(1, { id: 1, x: 1620, y: 2000, r: 72, size: 72 * 72, kind: 'aether', removed: false });
  fInt.hazards.set(2, { id: 2, x: 1320, y: 2220, r: 72, size: 72 * 72, kind: 'aether', removed: false });

  fleeArena.step();
  assert.ok(
    smallBot.mouseX > smallBot.cells[0].x && Math.abs(smallBot.mouseY - 2000) < 60,
    `Small bot should sprint into AETHER shelter at (1620,2000), aimed (${smallBot.mouseX}, ${smallBot.mouseY})`
  );
  assert.ok(
    medBot.mouseX > 1320 && medBot.mouseY > 2220,
    `Medium bot should tuck behind AETHER block #2 away from predator, aimed (${medBot.mouseX}, ${medBot.mouseY})`
  );

  // 3. Co-op Pack Pincer ("chặn đường khép góc") when 2 similar-sized bots spot an isolated edible human
  const coopArena = new RiftArenaEngine(4000, 4000);
  coopArena.joinPlayer({ id: 'prey_human', name: 'SoloPrey', avatarId: 'miku' });
  const cInt = coopArena as unknown as InternalArenaAccess;
  const prey = cInt.players.get('prey_human')!;
  prey.cells[0].x = 2000;
  prey.cells[0].y = 2000;
  prey.cells[0].r = 45;
  prey.cells[0].size = 45 * 45;
  prey.cells[0].mass = 20.25;
  prey.mouseX = 2600; // Heading right
  prey.mouseY = 2000;

  const coopBots = Array.from(cInt.players.values()).filter((p) => p.isBot);
  const botA = coopBots[0];
  const botB = coopBots[1];
  for (const extra of coopBots.slice(2)) {
    cInt.players.delete(extra.id);
  }
  cInt.hazards.clear();
  // Similar-sized pack (r=86 & r=92) surrounding isolated prey
  botA.cells[0].x = 1660;
  botA.cells[0].y = 2000;
  botA.cells[0].r = 86;
  botA.cells[0].size = 86 * 86;
  botA.cells[0].mass = 73.96;
  botA.botDecisionTick = 0;

  botB.cells[0].x = 2240;
  botB.cells[0].y = 1720;
  botB.cells[0].r = 92;
  botB.cells[0].size = 92 * 92;
  botB.cells[0].mass = 84.64;
  botB.botDecisionTick = 0;

  coopArena.step();
  const plans = coopArena.getBotCoopPlans();
  assert.equal(plans.length, 2, `Expected 2 bots in co-op pincer pack, got ${plans.length}`);
  const chasePlan = plans.find((pl) => pl.role === 'chase');
  const cutPlan = plans.find((pl) => pl.role === 'cut-left' || pl.role === 'cut-right');
  assert.ok(chasePlan && cutPlan, 'Expected complementary chase + cutoff flank roles');
  assert.equal(chasePlan!.botId, botA.id, 'Rear bot should take chase pressure role');
  assert.equal(cutPlan!.botId, botB.id, 'Flank bot should take cutoff role');
  assert.ok(
    cutPlan!.aimX > prey.cells[0].x + 100,
    `Cutoff partner must aim ahead of prey escape heading to block route, got aimX=${cutPlan!.aimX}`
  );

  // 4. Omniscient Beneficial Item awareness across map (races to exp/speed) & strict avoidance of blind (0.5%)
  const itemBotArena = new RiftArenaEngine(8000, 8000);
  itemBotArena.joinPlayer({ id: 'rival_human', name: 'Rival', avatarId: 'dusk' });
  const iInt = itemBotArena as unknown as InternalArenaAccess;
  const rival = iInt.players.get('rival_human')!;
  rival.cells[0].x = 5600;
  rival.cells[0].y = 4000;
  rival.cells[0].r = 50;
  rival.cells[0].size = 2500;
  rival.cells[0].mass = 25;

  const itemBots = Array.from(iInt.players.values()).filter((p) => p.isBot);
  const scoutBot = itemBots[0];
  for (const extra of itemBots.slice(1)) {
    iInt.players.delete(extra.id);
  }
  scoutBot.cells[0].x = 1200;
  scoutBot.cells[0].y = 4000;
  scoutBot.cells[0].r = 50;
  scoutBot.cells[0].size = 2500;
  scoutBot.cells[0].mass = 25;
  scoutBot.botDecisionTick = 0;

  iInt.hazards.clear();
  iInt.foods.clear();
  // Place a harmful `blind` item very close to the bot (100px left) and a distant `+10% EXP` item 4,000px right!
  iInt.foods.set(1, { id: 1, x: 1100, y: 4000, r: 22, size: 484, c: 0, kind: 'blind', removed: false });
  iInt.foods.set(2, { id: 2, x: 5200, y: 4000, r: 24, size: 576, c: 1, kind: 'exp', removed: false });

  itemBotArena.step();
  assert.ok(
    scoutBot.mouseX > scoutBot.cells[0].x + 150,
    `Bot must know exact global position of distant +10% EXP item (5200,4000) and steer right toward it, got mouseX=${scoutBot.mouseX}`
  );

  // Now remove the EXP item and leave ONLY a nearby blind item + a safe normal food to the south -> bot MUST avoid blind!
  iInt.foods.delete(2);
  iInt.foods.set(1, { id: 1, x: 1200, y: 4080, r: 22, size: 484, c: 0, kind: 'blind', removed: false });
  iInt.foods.set(3, { id: 3, x: 1200, y: 3400, r: 16, size: 256, c: 2, kind: 'normal', removed: false });
  scoutBot.botDecisionTick = 0;
  itemBotArena.step();
  assert.ok(
    scoutBot.mouseY < scoutBot.cells[0].y - 100,
    `Bot must ignore nearby blind item (y=4080) and steer north toward safe normal food (y=3400), got mouseY=${scoutBot.mouseY}`
  );

  // 5. Aggressive solo bot eagerly executes Space split-kill on edible human player in lunge range!
  const brawlerArena = new RiftArenaEngine(4000, 4000);
  brawlerArena.joinPlayer({ id: 'target_human', name: 'Target', avatarId: 'miku' });
  const bInt = brawlerArena as unknown as InternalArenaAccess;
  const targetH = bInt.players.get('target_human')!;
  targetH.cells[0].x = 2260;
  targetH.cells[0].y = 2000;
  targetH.cells[0].r = 45;
  targetH.cells[0].size = 45 * 45;
  targetH.cells[0].mass = 20.25;

  const brawlBots = Array.from(bInt.players.values()).filter((p) => p.isBot);
  const brawler = brawlBots[0];
  for (const extra of brawlBots.slice(1)) {
    bInt.players.delete(extra.id);
  }
  bInt.hazards.clear();
  brawler.cells[0].x = 2000;
  brawler.cells[0].y = 2000;
  brawler.cells[0].r = 100; // halfSplitR = 70.7 >= 45 * 1.15 * 1.03 = 53.3 -> eager Space split-kill!
  brawler.cells[0].size = 100 * 100;
  brawler.cells[0].mass = 100;
  brawler.botDecisionTick = 0;

  brawlerArena.step();
  assert.equal(
    brawler.cells.length,
    2,
    `Aggressive bot (r=100) must Space split-kill edible human (r=45) 260px away, got ${brawler.cells.length} cells`
  );
});

test('Live Server: Spatial Rift delta netcode, ping RTT, +1 XP rate, and bottom-right corner return on exit', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-rift-live-'));
  const dbPath = path.join(tmpDir, 'rift.db');
  const pepper = 'rift-live-test-pepper';

  const seedDb = new AccountDatabase({ dbPath, tokenPepper: pepper });
  const acc = seedDb.registerUser({
    username: 'rift_explorer',
    email: 'rift@example.com',
    password: 'Password123!',
    displayName: 'RiftExplorer',
  });
  seedDb.close();

  const port = await new Promise<number>((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const p = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(p)));
    });
    srv.on('error', reject);
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      APP_DB_PATH: dbPath,
      APP_AUTH_SECRET: pepper,
      ANVA_NSFW_ML: 'off',
      ANVA_XP_TICK_MS: '220',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let sock: ReturnType<typeof ioClient> | null = null;
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Server startup timed out')), 12000);
      child.stdout?.on('data', (d) => {
        if (String(d).includes('Anva World server listening')) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.once('exit', (c) => {
        clearTimeout(timer);
        reject(new Error(`Server exited early: ${c}`));
      });
    });

    sock = ioClient(baseUrl, {
      transports: ['websocket'],
      auth: { token: acc.token },
      forceNew: true,
      reconnection: false,
    });
    await new Promise<void>((res) => sock!.once('connect', () => res()));
    const stateP = new Promise<void>((res) => sock!.once('room:state', () => res()));
    sock.emit('room:join', {
      roomId: 'ANVA-PUBLIC',
      user: {
        name: 'RiftExplorer',
        avatarId: 'miku',
        color: '#2563EB',
        role: 'student',
        x: 4820,
        y: 4830,
        facing: 'right',
        isMoving: false,
        isMicOn: false,
        audioLevel: 0,
      },
    });
    await stateP;

    // Enter Rift in low-latency delta mode -> stays online in ANVA-PUBLIC, receives compact rift:delta ticks
    const avatarInRiftP = new Promise<{ user: { id: string; inRift?: boolean } }>((res) =>
      sock!.once('avatar:updated', res)
    );
    const riftDeltaP = new Promise<{ hc: number; seq: number; p: Array<[string, ...unknown[]]> }>((res) =>
      sock!.once('rift:delta', res)
    );
    const xpTickP = new Promise<{ userId: string; xp: number }>((res) =>
      sock!.once('user:xp-updated', res)
    );

    const joinAck = await new Promise<{
      ok: boolean;
      deltaMode?: boolean;
      tickMs?: number;
      wsTicket?: string;
      snapshot?: { humanCount: number };
    }>((res) => sock!.emit('rift:join', { delta: true }, res));
    assert.equal(joinAck.ok, true);
    assert.equal(joinAck.deltaMode, true);
    assert.equal(joinAck.tickMs, 33);
    assert.ok(typeof joinAck.wsTicket === 'string' && joinAck.wsTicket.length >= 16, 'Expected one-time /ws-rift ticket');
    assert.equal(joinAck.snapshot?.humanCount, 1);

    const avIn = await avatarInRiftP;
    assert.equal(avIn.user.inRift, true);

    const deltaTick = await riftDeltaP;
    assert.equal(deltaTick.hc, 1);
    assert.ok(deltaTick.seq >= 1);
    assert.ok(deltaTick.p.some((row) => row[0] === acc.user.id));

    // Verify dedicated raw binary WebSocket Fast-Lane (`/ws-rift`): 5-byte binary PING/PONG + INPUT + direct delta stream!
    const rawWs = new RawWsClient(`ws://127.0.0.1:${port}/ws-rift?ticket=${encodeURIComponent(joinAck.wsTicket!)}`);
    try {
      await new Promise<void>((resolve, reject) => {
        rawWs.once('open', () => resolve());
        rawWs.once('error', reject);
      });
      const pongP = new Promise<Buffer>((resolve) => {
        const onMsg = (data: Buffer | ArrayBuffer | Buffer[], isBinary: boolean) => {
          if (!isBinary) return;
          const b = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
          if (b.length >= 5 && b.readUInt8(0) === RIFT_BIN_OP_PING) {
            rawWs.off('message', onMsg);
            resolve(b);
          }
        };
        rawWs.on('message', onMsg);
      });
      const liveDecCtx = { netIdToPlayerId: new Map<number, string>() };
      const fastDeltaP = new Promise<{ hc: number; seq: number; bytes: number }>((resolve) => {
        const onMsg = (data: Buffer | ArrayBuffer | Buffer[], isBinary: boolean) => {
          if (!isBinary) return;
          const b = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
          if (b.length >= 13 && b.readUInt8(0) === RIFT_BIN_OP_DELTA) {
            rawWs.off('message', onMsg);
            const decoded = decodeRiftDeltaBinary(new Uint8Array(b.buffer, b.byteOffset, b.byteLength), liveDecCtx);
            if (decoded) {
              resolve({ hc: decoded.hc, seq: decoded.seq, bytes: b.byteLength });
            }
          }
        };
        rawWs.on('message', onMsg);
      });

      const pingBuf = Buffer.alloc(5);
      pingBuf.writeUInt8(RIFT_BIN_OP_PING, 0);
      pingBuf.writeUInt32LE(424242, 1);
      rawWs.send(pingBuf, { binary: true });

      const inputBuf = Buffer.alloc(5);
      inputBuf.writeUInt8(RIFT_BIN_OP_INPUT, 0);
      inputBuf.writeUInt16LE(5200, 1);
      inputBuf.writeUInt16LE(10400, 3);
      rawWs.send(inputBuf, { binary: true });

      const echoedPong = await pongP;
      assert.equal(echoedPong.length, 5);
      assert.equal(echoedPong.readUInt8(0), RIFT_BIN_OP_PING);
      assert.equal(echoedPong.readUInt32LE(1), 424242);

      const fastDelta = await fastDeltaP;
      assert.equal(fastDelta.hc, 1);
      assert.ok(fastDelta.seq >= 1);
      assert.ok(fastDelta.bytes < 2500, `Expected compact binary delta frame, got ${fastDelta.bytes}B`);
    } finally {
      rawWs.close();
    }

    // Compact tuple input + Socket.IO fallback rift:ping RTT probe
    sock.emit('rift:input', [5100, 10200]);
    const pingServerTs = await new Promise<number>((res) =>
      sock!.emit('rift:ping', Date.now(), res)
    );
    assert.ok(typeof pingServerTs === 'number' && pingServerTs > 0);

    // Verify player still earns normal Public +1 XP/tick (NOT +2 Pro XP) while in Rift
    const xpEvt = await xpTickP;
    assert.equal(xpEvt.userId, acc.user.id);
    assert.equal(xpEvt.xp, 1);

    // Leave Rift -> returns right near 5/6 right-border Rift (4820, 4170), NOT spawn center (2500, 2500)!
    const leaveAck = await new Promise<{ ok: boolean; x?: number; y?: number }>((res) =>
      sock!.emit('rift:leave', { returnX: 4820, returnY: 4170 }, res)
    );
    assert.equal(leaveAck.ok, true);
    assert.ok(
      typeof leaveAck.x === 'number' && leaveAck.x >= 4600 && leaveAck.x <= 4910,
      `Expected return near right-border Rift X, got ${leaveAck.x}`
    );
    assert.ok(
      typeof leaveAck.y === 'number' && leaveAck.y >= 3860 && leaveAck.y <= 4480,
      `Expected return near 5/6 right-border Rift Y, got ${leaveAck.y}`
    );
  } finally {
    sock?.disconnect();
    child.kill();
    await new Promise((r) => setTimeout(r, 200));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Live E2E Cloud Run Split: VPS stays online (+1 XP), game runs 100% on Cloud Run WS, and signed result persists idempotently to SQLite', async () => {
  const cloudSecret = 'anva-rift-cloud-test-secret-key-2027';

  // 1. Unit-check HMAC ticket & receipt forgery / expiry rejection
  const validTicket = signRiftCloudTicket(
    {
      sid: 'rift_test_session_1',
      uid: 'u_1',
      roomId: 'ANVA-PUBLIC',
      name: 'CloudRunner',
      avatarId: 'miku',
      color: '#2563EB',
      isAccount: true,
      iat: Date.now(),
      exp: Date.now() + 30_000,
    },
    cloudSecret
  );
  assert.ok(verifyRiftCloudTicket(validTicket, cloudSecret));
  assert.equal(verifyRiftCloudTicket(`${validTicket}tamper`, cloudSecret), null);
  assert.equal(verifyRiftCloudTicket(validTicket, 'wrong-secret-000000000000'), null);

  const sampleReceipt = signRiftResultReceipt(
    {
      sid: 'rift_test_session_1',
      uid: 'u_1',
      roomId: 'ANVA-PUBLIC',
      playerName: 'CloudRunner',
      peakMass: 320,
      finalMass: 180,
      gameXp: 140,
      gameTier: 3,
      kills: 2,
      deaths: 1,
      durationSec: 45,
      endedAt: Date.now(),
    },
    cloudSecret
  );
  assert.equal(verifyRiftResultReceipt(sampleReceipt, cloudSecret)?.peakMass, 320);
  assert.equal(verifyRiftResultReceipt(`${sampleReceipt}x`, cloudSecret), null);

  // 2. Boot standalone Cloud Run Rift server + Main VPS server pointing at it
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-rift-cloud-e2e-'));
  const dbPath = path.join(tmpDir, 'vps-main.db');
  const pepper = 'rift-cloud-e2e-pepper';

  const seedDb = new AccountDatabase({ dbPath, tokenPepper: pepper });
  const acc = seedDb.registerUser({
    username: 'cloud_player',
    email: 'cloud@example.com',
    password: 'Password123!',
    displayName: 'CloudPlayer',
  });
  seedDb.close();

  const vpsPort = await new Promise<number>((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const p = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(p)));
    });
    srv.on('error', reject);
  });
  const vpsBaseUrl = `http://127.0.0.1:${vpsPort}`;

  const cloudServer = await startRiftCloudServer({
    port: 0,
    host: '127.0.0.1',
    secret: cloudSecret,
    mainServerUrl: vpsBaseUrl,
  });
  const cloudWsUrl = `ws://127.0.0.1:${cloudServer.port}/ws-rift`;

  const child = spawn(process.execPath, ['server.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(vpsPort),
      APP_DB_PATH: dbPath,
      APP_AUTH_SECRET: pepper,
      RIFT_CLOUD_WS_URL: cloudWsUrl,
      RIFT_CLOUD_SECRET: cloudSecret,
      ANVA_NSFW_ML: 'off',
      ANVA_XP_TICK_MS: '220',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let sock: ReturnType<typeof ioClient> | null = null;
  let cloudWs: RawWsClient | null = null;
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Main VPS startup timed out')), 12000);
      child.stdout?.on('data', (d) => {
        if (String(d).includes('Anva World server listening')) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.once('exit', (c) => {
        clearTimeout(timer);
        reject(new Error(`Main VPS exited early: ${c}`));
      });
    });

    // Check Cloud Run /healthz
    const healthRes = await fetch(`http://127.0.0.1:${cloudServer.port}/healthz`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as { ok: boolean; service: string };
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.service, 'anva-rift-cloud');

    // Connect main VPS Socket.IO & join ANVA-PUBLIC
    sock = ioClient(vpsBaseUrl, {
      transports: ['websocket'],
      auth: { token: acc.token },
      forceNew: true,
      reconnection: false,
    });
    await new Promise<void>((res) => sock!.once('connect', () => res()));
    const roomStateP = new Promise<void>((res) => sock!.once('room:state', () => res()));
    sock.emit('room:join', {
      roomId: 'ANVA-PUBLIC',
      user: {
        name: 'CloudPlayer',
        avatarId: 'nian',
        color: '#2563EB',
        role: 'student',
        x: 4820,
        y: 4168,
        facing: 'right',
        isMoving: false,
        isMicOn: false,
        audioLevel: 0,
      },
    });
    await roomStateP;

    // Request Rift entry -> VPS issues Cloud Run mode + HMAC ticket (stays online & earns +1 XP!)
    const xpTickP = new Promise<{ userId: string; xp: number }>((res) =>
      sock!.once('user:xp-updated', res)
    );
    const joinAck = await new Promise<{
      ok: boolean;
      mode?: string;
      cloudWsUrl?: string;
      cloudTicket?: string;
    }>((res) => sock!.emit('rift:join', { delta: true }, res));
    assert.equal(joinAck.ok, true);
    assert.equal(joinAck.mode, 'cloud');
    assert.equal(joinAck.cloudWsUrl, cloudWsUrl);
    assert.ok(joinAck.cloudTicket && joinAck.cloudTicket.startsWith('rt1.'));

    // Connect directly to standalone Cloud Run Rift WebSocket
    cloudWs = new RawWsClient(
      `${joinAck.cloudWsUrl}?ticket=${encodeURIComponent(joinAck.cloudTicket!)}`
    );
    const initP = new Promise<{ type: string; selfId: string; snapshot: { humanCount: number } }>(
      (resolve, reject) => {
        const onMsg = (data: Buffer | ArrayBuffer | Buffer[], isBinary: boolean) => {
          if (isBinary) return;
          const parsed = JSON.parse(String(data));
          if (parsed.type === 'init') {
            cloudWs!.off('message', onMsg);
            resolve(parsed);
          }
        };
        cloudWs!.on('message', onMsg);
        cloudWs!.once('error', reject);
      }
    );

    const initMsg = await initP;
    assert.equal(initMsg.selfId, acc.user.id);
    assert.equal(initMsg.snapshot.humanCount, 1);

    // Verify 5-byte binary PING/PONG + binary DELTA stream directly from Cloud Run
    const decCtx = { netIdToPlayerId: new Map<number, string>() };
    const cloudDeltaP = new Promise<{ hc: number; seq: number }>((resolve) => {
      const onMsg = (data: Buffer | ArrayBuffer | Buffer[], isBinary: boolean) => {
        if (!isBinary) return;
        const b = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
        if (b.length >= 13 && b.readUInt8(0) === RIFT_BIN_OP_DELTA) {
          cloudWs!.off('message', onMsg);
          const decoded = decodeRiftDeltaBinary(new Uint8Array(b.buffer, b.byteOffset, b.byteLength), decCtx);
          if (decoded) resolve({ hc: decoded.hc, seq: decoded.seq });
        }
      };
      cloudWs!.on('message', onMsg);
    });
    const inputBuf = Buffer.alloc(5);
    inputBuf.writeUInt8(RIFT_BIN_OP_INPUT, 0);
    inputBuf.writeUInt16LE(5000, 1);
    inputBuf.writeUInt16LE(10000, 3);
    cloudWs.send(inputBuf, { binary: true });

    const cloudDelta = await cloudDeltaP;
    assert.equal(cloudDelta.hc, 1);
    assert.ok(cloudDelta.seq >= 1);

    // Verify main VPS still awarded +1 XP while playing on Cloud Run
    const xpEvt = await xpTickP;
    assert.equal(xpEvt.userId, acc.user.id);
    assert.equal(xpEvt.xp, 1);

    // Graceful leave on Cloud Run -> Cloud Run signs & sends HMAC result receipt
    const receiptP = new Promise<string>((resolve) => {
      const onMsg = (data: Buffer | ArrayBuffer | Buffer[], isBinary: boolean) => {
        if (isBinary) return;
        const parsed = JSON.parse(String(data));
        if (parsed.type === 'result' && typeof parsed.receipt === 'string') {
          cloudWs!.off('message', onMsg);
          resolve(parsed.receipt);
        }
      };
      cloudWs!.on('message', onMsg);
    });
    cloudWs.send(Buffer.from([RIFT_BIN_OP_LEAVE]), { binary: true });
    const signedReceipt = await receiptP;
    assert.ok(signedReceipt.startsWith('rr1.'));

    // Relay signed receipt back to main VPS on rift:leave -> saves into SQLite!
    const leaveAck = await new Promise<{ ok: boolean; savedResult?: boolean; x?: number; y?: number }>(
      (res) =>
        sock!.emit('rift:leave', { returnX: 4820, returnY: 4168, signedResult: signedReceipt }, res)
    );
    assert.equal(leaveAck.ok, true);
    assert.equal(leaveAck.savedResult, true);

    // Duplicate webhook delivery must be idempotent (inserted: false, totalGames stays 1!)
    const dupWebhook = await fetch(`${vpsBaseUrl}/api/internal/rift-result`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ receipt: signedReceipt }),
    });
    assert.equal(dupWebhook.status, 200);
    const dupJson = (await dupWebhook.json()) as {
      ok: boolean;
      inserted: boolean;
      stats: { totalGames: number; bestPeakMass: number };
    };
    assert.equal(dupJson.ok, true);
    assert.equal(dupJson.inserted, false, 'Duplicate session receipt must not double-count');
    assert.equal(dupJson.stats.totalGames, 1);
    assert.ok(dupJson.stats.bestPeakMass >= 10);

    // Tampered webhook receipt must be rejected with 401
    const badWebhook = await fetch(`${vpsBaseUrl}/api/internal/rift-result`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ receipt: `${signedReceipt}forged` }),
    });
    assert.equal(badWebhook.status, 401);

    // Authenticated GET /api/rift/stats returns persisted stats & session log from SQLite!
    const statsRes = await fetch(`${vpsBaseUrl}/api/rift/stats`, {
      headers: {
        Authorization: `Bearer ${acc.token}`,
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36',
        Accept: 'application/json',
      },
    });
    assert.equal(statsRes.status, 200);
    const statsJson = (await statsRes.json()) as {
      ok: boolean;
      stats: { totalGames: number; bestPeakMass: number } | null;
      recentSessions: Array<{ roomId: string }>;
    };
    assert.equal(statsJson.ok, true);
    assert.equal(statsJson.stats?.totalGames, 1);
    assert.equal(statsJson.recentSessions.length, 1);
    assert.equal(statsJson.recentSessions[0].roomId, 'ANVA-PUBLIC');
  } finally {
    cloudWs?.close();
    sock?.disconnect();
    child.kill();
    await cloudServer.close();
    await new Promise((r) => setTimeout(r, 200));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
