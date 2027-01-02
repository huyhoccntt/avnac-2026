import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs, { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { io, type Socket } from 'socket.io-client';
import { AccountDatabase } from './accountDatabase.ts';
import {
  DEFAULT_NOTRI_STYLE,
  formatCooldownVietnamese,
  getAvatarCooldownRemainingMs,
  hasNotriAccess,
  NOTRI_AVATAR_COOLDOWN_MS,
  NOTRI_AVATAR_MAX_BYTES,
  NOTRI_AVATAR_MAX_DIMENSION,
  REGULAR_DAILY_IMAGE_LIMIT,
  validateAvatarDataUrl,
} from '../src/utils/notriLogic.ts';

function buildSyntheticPngDataUrl(width: number, height: number, extraPadBytes = 0): string {
  // Minimal PNG header (8 bytes sig + 4 len + 4 'IHDR' + 13 IHDR data + 4 CRC = 33 bytes)
  const buf = Buffer.alloc(33 + extraPadBytes, 0);
  buf[0] = 0x89;
  buf[1] = 0x50;
  buf[2] = 0x4e;
  buf[3] = 0x47;
  buf[4] = 0x0d;
  buf[5] = 0x0a;
  buf[6] = 0x1a;
  buf[7] = 0x0a;
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return `data:image/png;base64,${buf.toString('base64')}`;
}

const VALID_1X1_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';

const waitEvent = <T = unknown>(socket: Socket, name: string, timeoutMs = 5000) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(name, handler);
      reject(new Error(`Timed out waiting for socket event: ${name}`));
    }, timeoutMs);
    const handler = (value: T) => {
      clearTimeout(timer);
      resolve(value);
    };
    socket.once(name, handler);
  });

async function getFreePort(): Promise<number> {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const addr = probe.address();
  assert.ok(addr && typeof addr !== 'string');
  const port = addr.port;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

test('Unit: NOTRI membership comes from account flags, never a display name', () => {
  assert.equal(hasNotriAccess('Min'), false);
  assert.equal(hasNotriAccess('min'), false);
  assert.equal(hasNotriAccess('  Minbel  '), false);
  assert.equal(hasNotriAccess('MINBEL'), false);
  assert.equal(hasNotriAccess('Min', { isNotri: true }), true);
  assert.equal(hasNotriAccess('Minbel', { isNotriPro: true }), true);
  assert.equal(hasNotriAccess('Nian'), false);
  assert.equal(hasNotriAccess('Anva Guest'), false);
  assert.equal(DEFAULT_NOTRI_STYLE.nameGradientFrom, '#EC4899');
  assert.equal(DEFAULT_NOTRI_STYLE.nameGradientTo, '#111827');
  assert.equal(DEFAULT_NOTRI_STYLE.chatTextGradientEnabled, true);
  assert.equal(DEFAULT_NOTRI_STYLE.chatBorderGradientEnabled, true);
  assert.equal(REGULAR_DAILY_IMAGE_LIMIT, 3);
  assert.equal(NOTRI_AVATAR_COOLDOWN_MS, 5 * 60 * 60 * 1000);
});

test('Unit: Avatar binary validator enforces genuine image magic bytes, <=2MB, <=2000x2000, and 5h cooldown', () => {
  // Valid 1x1 PNG passes
  const okSmall = validateAvatarDataUrl(VALID_1X1_PNG);
  assert.equal(okSmall.ok, true);

  // Valid 2000x2000 PNG passes
  const okBoundary = validateAvatarDataUrl(buildSyntheticPngDataUrl(2000, 2000));
  assert.equal(okBoundary.ok, true);

  // Exceeding 2000x2000 fails
  const tooWide = validateAvatarDataUrl(
    buildSyntheticPngDataUrl(NOTRI_AVATAR_MAX_DIMENSION + 1, 512)
  );
  assert.equal(tooWide.ok, false);
  if (!tooWide.ok) assert.equal(tooWide.reason, 'dimensions_exceeded');

  // Exceeding 2MB fails
  const tooBig = validateAvatarDataUrl(
    buildSyntheticPngDataUrl(100, 100, NOTRI_AVATAR_MAX_BYTES + 128)
  );
  assert.equal(tooBig.ok, false);
  if (!tooBig.ok) assert.equal(tooBig.reason, 'too_large');

  // SVG / HTML disguised as PNG fails magic-byte check
  const fakePngHtml = `data:image/png;base64,${Buffer.from('<script>alert(1)</script>').toString('base64')}`;
  const badMagic = validateAvatarDataUrl(fakePngHtml);
  assert.equal(badMagic.ok, false);
  if (!badMagic.ok) assert.equal(badMagic.reason, 'invalid_format');

  const svgAttempt = `data:image/svg+xml;base64,${Buffer.from('<svg></svg>').toString('base64')}`;
  const badSvg = validateAvatarDataUrl(svgAttempt);
  assert.equal(badSvg.ok, false);

  // 5-hour cooldown math
  const now = 1_700_000_000_000;
  assert.equal(getAvatarCooldownRemainingMs(null, now), 0);
  const rem = getAvatarCooldownRemainingMs(now - 60_000, now);
  assert.ok(rem > 4 * 60 * 60 * 1000);
  assert.ok(formatCooldownVietnamese(rem).includes('4 giờ'));
  assert.equal(getAvatarCooldownRemainingMs(now - NOTRI_AVATAR_COOLDOWN_MS - 1, now), 0);
});

test('Live Server: display names Min and Minbel do not bypass NOTRI quota or styling', { timeout: 25000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'anva-stage9-'));
  const dbPath = join(dir, 'test.db');
  const pepper = randomBytes(32).toString('hex');
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      APP_DB_PATH: dbPath,
      APP_AUTH_SECRET: pepper,
      ANVA_MAX_JOINS_PER_WINDOW: '30',
      ANVA_MAX_SOCKETS_PER_IP: '20',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const sockets: Socket[] = [];
  let accountDb: AccountDatabase | null = null;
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
        reject(new Error(`Server exited early: ${code}`));
      });
    });

    accountDb = new AccountDatabase({ dbPath, tokenPepper: pepper });
    const regularAccount = accountDb.registerUser({
      username: 'nian', email: 'nian@quota-test.example', password: 'LongPassword!123', displayName: 'Nian',
    });
    const minbelAccount = accountDb.registerUser({
      username: 'minbel', email: 'minbel@quota-test.example', password: 'LongPassword!123', displayName: 'Minbel',
    });

    const connectSocket = async (token?: string) => {
      const s = io(baseUrl, { transports: ['websocket'], forceNew: true, reconnection: false });
      sockets.push(s);
      await waitEvent(s, 'connect');
      if (token) {
        const authResult = await new Promise<{ ok: boolean }>(resolve => s.emit('auth:sync', { token }, resolve));
        assert.equal(authResult.ok, true);
      }
      return s;
    };

    // 1. Logged-in regular user ("Nian") gets 5/5h image quota in Public room; 6th image is rejected!
    const regularSock = await connectSocket(regularAccount.token);
    const regStateP = waitEvent<{ selfId: string; dailyImageQuota: { used: number; limit: number; unlimited: boolean; windowType?: string }; snapshot: any }>(
      regularSock,
      'room:state'
    );
    regularSock.emit('room:join', {
      roomId: 'ANVA-PUBLIC',
      user: { name: 'Nian', role: 'student', x: 2400, y: 2560, facing: 'right' },
    });
    const regState = await regStateP;
    assert.equal(regState.dailyImageQuota.limit, 5);
    assert.equal(regState.dailyImageQuota.unlimited, false);
    assert.equal(regState.dailyImageQuota.windowType, '5h');
    assert.equal(regState.snapshot.users[0].isNotri, false);

    for (let i = 1; i <= 5; i += 1) {
      const quotaP = waitEvent<{ used: number; limit: number }>(regularSock, 'image:quota-updated');
      regularSock.emit('image:upsert', {
        id: `img_reg_${i}`,
        x: 500 + i * 100,
        y: 500,
        width: 120,
        height: 120,
        src: VALID_1X1_PNG,
        name: `img_${i}.png`,
      });
      const q = await quotaP;
      assert.equal(q.used, i);
      assert.equal(q.limit, 5);
    }

    // 6th image by logged-in regular user is REJECTED by server!
    const limitHitP = waitEvent<{ rejectedId: string; limit: number }>(
      regularSock,
      'image:daily-limit-reached'
    );
    regularSock.emit('image:upsert', {
      id: 'img_reg_6',
      x: 1000,
      y: 500,
      width: 120,
      height: 120,
      src: VALID_1X1_PNG,
      name: 'img_6.png',
    });
    const limitEvt = await limitHitP;
    assert.equal(limitEvt.rejectedId, 'img_reg_6');
    assert.equal(limitEvt.limit, 5);

    // Regular user CANNOT use notri:update-style
    const regNotriAck = await new Promise<{ ok: boolean; error?: string }>((resolve) =>
      regularSock.emit('notri:update-style', { style: { nameGradientFrom: '#FF0000' } }, resolve)
    );
    assert.equal(regNotriAck.ok, false);

    // A guest named Minbel remains a regular account and receives the normal image limit.
    const minSock = await connectSocket(minbelAccount.token);
    const minStateP = waitEvent<{ selfId: string; dailyImageQuota: { unlimited: boolean }; snapshot: any }>(
      minSock,
      'room:state'
    );
    minSock.emit('room:join', {
      roomId: 'ANVA-PUBLIC',
      user: { name: 'Minbel', role: 'student', x: 2440, y: 2560, facing: 'right' },
    });
    const minState = await minStateP;
    assert.equal(minState.dailyImageQuota.unlimited, false);
    const minMember = minState.snapshot.users.find((u: { id: string }) => u.id === minState.selfId);
    assert.equal(minMember.isNotri, false);

    // Minbel (logged-in non-NOTRI) may upload five images in Public room, then the sixth is rejected.
    for (let i = 1; i <= 5; i += 1) {
      const seenP = waitEvent<{ id: string }>(regularSock, 'image:upsert');
      minSock.emit('image:upsert', {
        id: `img_min_${i}`,
        x: 1200 + i * 90,
        y: 800,
        width: 100,
        height: 100,
        src: VALID_1X1_PNG,
        name: `min_${i}.png`,
      });
      assert.equal((await seenP).id, `img_min_${i}`);
    }

    const minLimitP = waitEvent<{ rejectedId?: string; limit?: number }>(minSock, 'image:daily-limit-reached');
    minSock.emit('image:upsert', { id: 'img_min_6', x: 1800, y: 800, width: 100, height: 100, src: VALID_1X1_PNG, name: 'min_6.png' });
    const minLimit = await minLimitP;
    assert.equal(minLimit.rejectedId, 'img_min_6');
    assert.equal(minLimit.limit, 5);

    // Minbel cannot update NOTRI-only style or avatar settings without account membership.
    const styleAck = await new Promise<{ ok: boolean; customAvatarUrl?: string; avatarUpdatedAt?: number }>((resolve) =>
      minSock.emit(
        'notri:update-style',
        {
          style: {
            nameGradientFrom: '#EC4899',
            nameGradientTo: '#111827',
            chatTextGradientEnabled: true,
            chatBorderGradientEnabled: true,
          },
          newAvatarDataUrl: VALID_1X1_PNG,
        },
        resolve
      )
    );
    assert.equal(styleAck.ok, false);

    // Minbel sends chat message -> broadcasts isNotri=true, customAvatarUrl, and gradient notriStyle!
    const chatP = waitEvent<{ isNotri?: boolean; customAvatarUrl?: string; notriStyle?: { nameGradientFrom: string } }>(
      regularSock,
      'chat:message'
    );
    minSock.emit('chat:send', { id: 'chat_min_1', text: 'Hello NOTRI!' });
    const chatMsg = await chatP;
    assert.equal(chatMsg.isNotri, false);
    assert.equal(chatMsg.customAvatarUrl, null);
  } finally {
    for (const s of sockets) s.disconnect();
    accountDb?.close();
    if (child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
