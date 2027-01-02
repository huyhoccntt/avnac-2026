import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs, { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path, { join } from 'node:path';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { io, type Socket } from 'socket.io-client';
import { PrivateRoomCaptchaManager } from './privateRoomCaptcha.ts';
import { AccountDatabase } from './accountDatabase.ts';
import {
  canEditElement,
  canModerateBoardImage,
  canUserDeleteElement,
} from '../src/utils/boardPermissions.ts';
import {
  checkRectRestrictedPlacement,
  resolveRoomHost,
} from '../src/utils/boardSyncLogic.ts';

const NOTRI_MSG = 'Chỉ dành cho người dùng có NOTRI hoặc NOTRI Pro';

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

test('Unit: Public rooms have no host, private rooms keep creator-first host, draw-over allowed inside 5000x5000, admin overrides all permissions', () => {
  // Public rooms NEVER have a host
  assert.equal(resolveRoomHost(['u1', 'u2'], 'ANVA-PUBLIC'), null);
  assert.equal(resolveRoomHost(['u1', 'u2'], 'ANVA-STUDY'), null);

  // Private rooms keep earliest remaining entrant (creator) as host
  assert.equal(resolveRoomHost(['creator', 'guest1', 'guest2'], 'PRIV-100'), 'creator');
  assert.equal(resolveRoomHost(['guest1', 'guest2'], 'PRIV-100'), 'guest1');
  assert.equal(resolveRoomHost([], 'PRIV-100'), null);

  // Draw-over allowed over existing barriers/objects inside 5000x5000; out-of-bounds still blocked
  const oldBarriers = [
    {
      id: 'bar_legacy',
      authorId: 'alice',
      authorName: 'Alice',
      x: 1000,
      y: 1000,
      width: 300,
      height: 300,
      color: '#2563EB',
    },
  ];
  assert.equal(
    checkRectRestrictedPlacement(1050, 1050, 100, 100, oldBarriers, [], { selfId: 'bob' }).blocked,
    false
  );
  assert.equal(
    checkRectRestrictedPlacement(-10, 100, 100, 100, oldBarriers, [], { selfId: 'bob' }).reason,
    'out-of-bounds'
  );

  // Admin overrides delete/edit/pro-artwork permissions for every author
  assert.equal(canUserDeleteElement('other_user', 'admin_id', true), true);
  assert.equal(canEditElement('other_user', 'admin_id', 'obj1', null, true), true);
  assert.equal(
    canModerateBoardImage({ authorId: 'other_user', isProArtwork: true }, 'admin_id', false, true),
    true
  );
  // Regular user cannot delete/edit others' objects
  assert.equal(canUserDeleteElement('other_user', 'bob', false), false);
  assert.equal(canEditElement('other_user', 'bob', 'obj1', null, false), false);
});

test('Unit: PrivateRoomCaptchaManager validates visual tile selection, rotates on failure, and enforces single-use IP-bound tokens', () => {
  const mgr = new PrivateRoomCaptchaManager({ secret: 'unit-test-secret' });
  const ip = '127.0.0.1';
  const ch = mgr.createChallenge(ip);

  assert.equal(ch.tiles.length, 9);
  assert.ok(ch.promptVi.includes('Hãy chọn tất cả hình có chứa'));
  assert.ok(ch.sampleImageDataUri.startsWith('data:image/svg+xml;base64,'));

  const solution = mgr.getSolutionForTesting(ch.challengeId);
  assert.ok(solution && solution.length >= 3 && solution.length <= 4);

  // Wrong answer fails and returns a brand-new challenge
  const wrongTiles = ch.tiles.map((t) => t.id).filter((id) => !solution.includes(id)).slice(0, 2);
  const failed = mgr.verifyChallenge(ch.challengeId, wrongTiles, ip);
  assert.equal(failed.ok, false);
  if (!failed.ok) {
    assert.ok(failed.nextChallenge.challengeId !== ch.challengeId);
    const nextSol = mgr.getSolutionForTesting(failed.nextChallenge.challengeId)!;
    const ok = mgr.verifyChallenge(failed.nextChallenge.challengeId, nextSol, ip);
    assert.equal(ok.ok, true);
    if (ok.ok) {
      // Wrong IP rejected
      assert.equal(mgr.verifyAndConsumeToken(ok.captchaToken, '203.0.113.9'), false);
      // Correct IP succeeds ONCE
      assert.equal(mgr.verifyAndConsumeToken(ok.captchaToken, ip), true);
      // Replay of same token rejected
      assert.equal(mgr.verifyAndConsumeToken(ok.captchaToken, ip), false);
    }
  }
});

test('Live Server: Public rooms equal members, barriers locked, admin live auth:sync full edit/delete incl. barriers, private room CAPTCHA & host delete', { timeout: 30000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'anva-stage8-'));
  const dbPath = join(dir, 'test.db');
  const pepper = randomBytes(32).toString('hex');
  const password = randomBytes(16).toString('hex');

  // Seed DB with 1 admin, 2 regular users, and 1 legacy barrier inside ANVA-PUBLIC
  const db = new AccountDatabase({ dbPath, tokenPepper: pepper });
  db.provisionAdmin('op_alpha', password);
  const bob = db.registerUser({
    username: 'member_bob',
    email: 'bob@example.test',
    password,
    displayName: 'Bob',
  });
  const carol = db.registerUser({
    username: 'member_carol',
    email: 'carol@example.test',
    password,
    displayName: 'Carol',
  });
  db.savePublicRoomBoard(
    'ANVA-PUBLIC',
    'Anva World',
    JSON.stringify({
      version: 1,
      title: 'Anva World',
      strokes: [],
      texts: [],
      images: [],
      shapes: [],
      barriers: [
        {
          id: 'bar_legacy_1',
          authorId: bob.user.id,
          authorName: 'Bob',
          x: 1200,
          y: 1200,
          width: 280,
          height: 220,
          color: '#2563EB',
          opacity: 1,
        },
      ],
    })
  );
  db.close();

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
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Server startup timed out')), 12000);
      child.stdout.on('data', (data) => {
        if (String(data).includes('server listening')) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Server exited early: ${code}`));
      });
    });

    const connectSocket = async (token?: string) => {
      const s = io(baseUrl, {
        auth: { token },
        transports: ['websocket'],
        forceNew: true,
        reconnection: false,
      });
      sockets.push(s);
      await waitEvent(s, 'connect');
      return s;
    };

    // 1. Public Room (ANVA-PUBLIC): NO room host, all regular members have equal 'student' role
    const bobSock = await connectSocket(bob.token);
    const bobStateP = waitEvent<{ selfId: string; snapshot: any }>(bobSock, 'room:state');
    bobSock.emit('room:join', {
      roomId: 'ANVA-PUBLIC',
      user: { name: 'Bob', role: 'teacher', x: 2400, y: 2560, facing: 'right' },
    });
    const bobState = await bobStateP;
    assert.equal(bobState.snapshot.hostId, null, 'Public room must have hostId=null');
    assert.equal(bobState.snapshot.users[0].role, 'student', 'Public room member role must be student');
    assert.equal(bobState.snapshot.barriers.length, 1, 'Legacy barrier hydrated from DB');

    const carolSock = await connectSocket(carol.token);
    const carolStateP = waitEvent<{ selfId: string; snapshot: any }>(carolSock, 'room:state');
    carolSock.emit('room:join', {
      roomId: 'ANVA-PUBLIC',
      user: { name: 'Carol', role: 'teacher', x: 2440, y: 2560, facing: 'right' },
    });
    const carolState = await carolStateP;
    assert.equal(carolState.snapshot.hostId, null, 'Public room stays hostId=null with 2 members');
    assert.ok(
      carolState.snapshot.users.every((u: { role: string }) => u.role === 'student'),
      'All public room members must be equal students'
    );

    // 2. Barrier creation is LOCKED server-side with exact NOTRI notice
    const lockedP = waitEvent<{ rejectedId: string; message: string }>(bobSock, 'barrier:locked');
    bobSock.emit('barrier:upsert', {
      id: 'bar_new_attempt',
      x: 1500,
      y: 1500,
      width: 240,
      height: 180,
      color: '#2563EB',
    });
    const lockedEvt = await lockedP;
    assert.equal(lockedEvt.rejectedId, 'bar_new_attempt');
    assert.equal(lockedEvt.message, NOTRI_MSG);

    // Bob adds objects (shape, text, stroke, Pro artwork image)
    const shapeAddedP = waitEvent(carolSock, 'shape:upsert');
    bobSock.emit('shape:upsert', {
      id: 'shp_bob_1',
      kind: 'rect',
      x: 900,
      y: 900,
      width: 120,
      height: 80,
      color: '#2563EB',
    });
    await shapeAddedP;

    const textAddedP = waitEvent(carolSock, 'text:upsert');
    bobSock.emit('text:upsert', {
      id: 'txt_bob_1',
      x: 900,
      y: 1050,
      width: 240,
      text: 'Bob text',
      fontSize: 22,
      fontFamily: 'harmony',
      fontWeight: 'bold',
      fontStyle: 'normal',
      align: 'left',
      color: '#111827',
      background: 'none',
    });
    await textAddedP;

    const imgAddedP = waitEvent(carolSock, 'image:upsert');
    bobSock.emit('image:upsert', {
      id: 'img_bob_pro',
      x: 1100,
      y: 900,
      width: 200,
      height: 160,
      src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==',
      name: 'Pro Art',
      isProArtwork: true,
    });
    await imgAddedP;

    // Carol cannot edit or delete Bob's shape in Public room (no host powers!)
    const carolAuthOk = await new Promise<boolean>((resolve) =>
      carolSock.emit('board:authorize-edit', { kind: 'shape', id: 'shp_bob_1', confirmed: true }, resolve)
    );
    assert.equal(carolAuthOk, false, 'Regular member cannot authorize-edit in public room');

    // 3. Admin connects BEFORE logging in (reproducing the exact real-world bug!), then logs in & runs auth:sync
    const adminSock = await connectSocket(); // NO token initially!
    const preLoginStateP = waitEvent<{ selfId: string; snapshot: any }>(adminSock, 'room:state');
    adminSock.emit('room:join', {
      roomId: 'ANVA-PUBLIC',
      user: { name: 'Guest', role: 'student', x: 2460, y: 2560, facing: 'right' },
    });
    await preLoginStateP;

    // Login via HTTP /api/auth/login with uppercase mixed-case username!
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'Op_Alpha', password }),
    });
    assert.equal(loginRes.status, 200);
    const loginJson = (await loginRes.json()) as { user: { id: string; isAdmin: boolean }; token: string };
    assert.equal(loginJson.user.isAdmin, true);

    // Emit auth:sync on already-connected socket -> immediately upgrades to Admin!
    const upgradedStateP = waitEvent<{ selfId: string; snapshot: any }>(adminSock, 'room:state');
    const syncAck = await new Promise<{ ok: boolean; isAdmin: boolean; selfId: string }>((resolve) =>
      adminSock.emit('auth:sync', { token: loginJson.token }, resolve)
    );
    assert.equal(syncAck.ok, true);
    assert.equal(syncAck.isAdmin, true);
    assert.equal(syncAck.selfId, loginJson.user.id);
    const upgradedState = await upgradedStateP;
    assert.equal(upgradedState.selfId, loginJson.user.id);

    // Admin directly EDITS Bob's shape & text WITHOUT needing board:authorize-edit!
    const editedShapeP = waitEvent<{ id: string; x: number; authorId: string }>(bobSock, 'shape:upsert');
    adminSock.emit('shape:upsert', {
      id: 'shp_bob_1',
      kind: 'rect',
      x: 980,
      y: 920,
      width: 160,
      height: 100,
      color: '#EF4444',
    });
    const editedShape = await editedShapeP;
    assert.equal(editedShape.x, 980);
    assert.equal(editedShape.authorId, bob.user.id);

    const editedTextP = waitEvent<{ id: string; text: string }>(bobSock, 'text:upsert');
    adminSock.emit('text:upsert', {
      id: 'txt_bob_1',
      x: 920,
      y: 1060,
      width: 260,
      text: 'Admin adjusted text',
      fontSize: 24,
      fontFamily: 'harmony',
      fontWeight: 'bold',
      fontStyle: 'normal',
      align: 'left',
      color: '#111827',
      background: 'none',
    });
    assert.equal((await editedTextP).text, 'Admin adjusted text');

    // Admin DELETES Bob's Pro Artwork image, shape, AND Bob's legacy barrier directly!
    const delImgP = waitEvent<string>(bobSock, 'image:delete');
    adminSock.emit('image:delete', 'img_bob_pro');
    assert.equal(await delImgP, 'img_bob_pro');

    const delBarrierP = waitEvent<string>(bobSock, 'barrier:delete');
    adminSock.emit('barrier:delete', 'bar_legacy_1');
    assert.equal(await delBarrierP, 'bar_legacy_1');

    // 4. Private Room Creation CAPTCHA Enforcement (blocks raw bot joins without CAPTCHA)
    const captchaReqP = waitEvent<{ roomId: string; reason: string }>(bobSock, 'room:captcha-required');
    bobSock.emit('room:join', {
      roomId: 'PRIV-TEST-99',
      user: { name: 'Bob', role: 'student', x: 2400, y: 2560, facing: 'right' },
    });
    const capReq = await captchaReqP;
    assert.equal(capReq.roomId, 'PRIV-TEST-99');
    assert.equal(capReq.reason, 'required');

    // Fake token rejected
    const captchaBadP = waitEvent<{ roomId: string; reason: string }>(bobSock, 'room:captcha-required');
    bobSock.emit('room:join', {
      roomId: 'PRIV-TEST-99',
      captchaToken: 'fake-bot-token',
      user: { name: 'Bob', role: 'student', x: 2400, y: 2560, facing: 'right' },
    });
    assert.equal((await captchaBadP).reason, 'invalid');

    // HTTP CAPTCHA challenge endpoint returns valid 3x3 visual grid
    const chRes = await fetch(`${baseUrl}/api/captcha/private-room/challenge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(chRes.status, 200);
    const chJson = (await chRes.json()) as { challenge: { challengeId: string; tiles: unknown[] } };
    assert.equal(chJson.challenge.tiles.length, 9);

    // Admin creates PRIV-HOST-TEST (admin bypasses bot gate), then Bob joins as guest, Admin leaves -> Bob becomes private host, Carol joins -> Bob stays private host & deletes Carol's object!
    const adminPrivStateP = waitEvent<{ selfId: string; snapshot: any }>(adminSock, 'room:state');
    adminSock.emit('room:join', {
      roomId: 'PRIV-HOST-TEST',
      user: { name: 'Admin', role: 'student', x: 2400, y: 2560, facing: 'right' },
    });
    const adminPrivState = await adminPrivStateP;
    assert.equal(adminPrivState.snapshot.hostId, loginJson.user.id);

    // Bob joins already-active private room (no creation CAPTCHA needed for invitee!)
    const bobPrivStateP = waitEvent<{ selfId: string; snapshot: any }>(bobSock, 'room:state');
    bobSock.emit('room:join', {
      roomId: 'PRIV-HOST-TEST',
      user: { name: 'Bob', role: 'student', x: 2420, y: 2560, facing: 'right' },
    });
    await bobPrivStateP;

    // Admin leaves private room -> Bob succeeds as Private Room Host!
    const leftP = waitEvent<{ hostId: string }>(bobSock, 'user:left');
    adminSock.emit('room:join', {
      roomId: 'ANVA-PUBLIC',
      user: { name: 'Admin', role: 'student', x: 2400, y: 2560, facing: 'right' },
    });
    assert.equal((await leftP).hostId, bob.user.id);

    // Carol joins active private room -> Bob STAYS host (creator-first!), Carol is student
    const carolPrivP = waitEvent<{ selfId: string; snapshot: any }>(carolSock, 'room:state');
    carolSock.emit('room:join', {
      roomId: 'PRIV-HOST-TEST',
      user: { name: 'Carol', role: 'student', x: 2460, y: 2560, facing: 'right' },
    });
    const carolPriv = await carolPrivP;
    assert.equal(carolPriv.snapshot.hostId, bob.user.id);

    // Carol creates a shape in private room; Bob (Private Room Host) deletes it!
    const carolShapeP = waitEvent(bobSock, 'shape:upsert');
    carolSock.emit('shape:upsert', {
      id: 'shp_carol_priv',
      kind: 'circle',
      x: 1300,
      y: 1300,
      width: 100,
      height: 100,
      color: '#10B981',
    });
    await carolShapeP;

    const privHostDelP = waitEvent<string>(carolSock, 'shape:delete');
    bobSock.emit('shape:delete', { id: 'shp_carol_priv', confirmed: true });
    assert.equal(await privHostDelP, 'shp_carol_priv');
  } finally {
    for (const s of sockets) s.disconnect();
    if (child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Security: Zero VPS admin login IDs exposed anywhere in client src/ or server code', () => {
  const walk = (dirPath: string): string[] => {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
      const full = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        if (['node_modules', 'dist', '.git', 'public'].includes(entry.name)) continue;
        out.push(...walk(full));
      } else if (/\.(ts|tsx|js|jsx|json|md)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) {
        out.push(full);
      }
    }
    return out;
  };

  const files = walk(process.cwd());
  const forbiddenIds = ['endministrator1', 'ednministrator2'];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8').toLowerCase();
    for (const id of forbiddenIds) {
      assert.equal(
        content.includes(id),
        false,
        `Admin login ID must NOT be exposed in repository file: ${file}`
      );
    }
  }
});
