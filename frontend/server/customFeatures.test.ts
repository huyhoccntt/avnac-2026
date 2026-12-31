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
import { AccountDatabase } from './accountDatabase.ts';
import { createAccountApiRouter } from './accountAuthRoutes.ts';
import { analyzeRawRgbForNsfw } from './nsfwFilter.ts';
import {
  buildCustomShapeFromWorldPoints,
  cleanLassoPolygon,
  CUSTOM_SHAPE_PRESETS,
  getCustomShapePoints,
} from '../src/utils/customShapes.ts';
import {
  openEnvelopeString,
  packProtectedMediaBytes,
  sealEnvelopeString,
  unpackProtectedMediaBytes,
} from '../src/utils/protectedImageCodec.ts';
import {
  sanitizeImageItemPayload,
  sanitizeShapeItemPayload,
  sanitizeStrokeItemPayload,
  sanitizeTextItemPayload,
} from './inputSanitizer.ts';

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

test('AccountDatabase: auto-grants 30-day NÔTRI trial to tiendung10 once and honors expiry', () => {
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

    // 2. Restart / open database -> automatic one-time migration grants 30-day NÔTRI to tiendung10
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
    },
    'guest_1',
    'KhachVe'
  );
  assert.ok(img);
  assert.equal(img.authorHandle, '@KhachVe');
  assert.equal(img.expiresAt, Math.round(futureExp));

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

test('Profile API: saves Discord-style profile fields & enforces 5h avatar cooldown only for non-NÔTRI', async () => {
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

    // 4. NÔTRI user changes avatar twice back-to-back -> unlimited, both 200 OK!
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
