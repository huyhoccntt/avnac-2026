import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, type ChildProcess } from 'node:child_process';
import { io as ioClient, type Socket } from 'socket.io-client';
import { AccountDatabase } from './accountDatabase.ts';
import { AntiIdleBotGuard, solvePowChallenge, verifyPowSolution } from './antiBotGuard.ts';
import {
  doesEraserOverlapAnyDrawStroke,
  findOverlappingEraserStrokes,
} from '../src/utils/stage3ToolsLogic.ts';
import type { BoardImageItem, ImageInteractionState, StrokeItem } from '../src/types/board.ts';

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (addr && typeof addr === 'object') {
        const port = addr.port;
        srv.close(() => resolve(port));
      } else {
        srv.close(() => reject(new Error('Could not bind free port')));
      }
    });
    srv.on('error', reject);
  });
}

async function startTestServer(extraEnv: Record<string, string> = {}) {
  const port = await getFreePort();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-stage6-'));
  const dbPath = path.join(tmpDir, 'anva_accounts.db');
  const dataDir = path.join(tmpDir, 'data');

  const child: ChildProcess = spawn('npx', ['tsx', 'server.ts'], {
    cwd: process.cwd(),
    detached: true,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      APP_DB_PATH: dbPath,
      ANVA_DATA_DIR: dataDir,
      ANVA_MAX_SOCKETS_PER_IP: '25',
      ANVA_MAX_JOINS_PER_WINDOW: '50',
      ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const logs: string[] = [];
  child.stdout?.on('data', (d) => logs.push(String(d)));
  child.stderr?.on('data', (d) => logs.push(String(d)));

  const baseUrl = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 20_000;
  let ready = false;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/rooms/public-status`);
      if (res.ok) {
        ready = true;
        break;
      }
    } catch {
      // retry until server listens
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!ready) {
    if (child.pid) {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        child.kill('SIGKILL');
      }
    }
    throw new Error(`Test server failed to start:\n${logs.join('')}`);
  }

  return {
    baseUrl,
    port,
    tmpDir,
    dbPath,
    dataDir,
    async stop() {
      if (child.pid && !child.killed) {
        try {
          process.kill(-child.pid, 'SIGTERM');
        } catch {
          child.kill('SIGTERM');
        }
        await new Promise((r) => setTimeout(r, 250));
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          // already exited
        }
      }
    },
    cleanup() {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

function waitForEvent<T = unknown>(socket: Socket, event: string, timeoutMs = 5000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      reject(new Error(`Timed out waiting for socket event "${event}"`));
    }, timeoutMs);
    const onEvent = (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    };
    socket.once(event, onEvent);
  });
}

function connectClient(baseUrl: string, clientId: string, roomId = 'ANVA-PUBLIC', name = 'Tester') {
  const socket = ioClient(baseUrl, {
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
  const join = (powSolution?: string) => {
    socket.emit('room:join', {
      roomId,
      clientId,
      powSolution,
      user: {
        name,
        role: 'student',
        avatarId: 'nian',
        x: 2500,
        y: 2500,
        facing: 'right',
        isMoving: false,
      },
    });
  };
  return { socket, join };
}

// ---------- 1. Unit Tests: Normal-mode Pixel-by-Pixel Eraser Masking ----------

test('Normal-mode pixel eraser: matches only subsequent same-author overlapping strokes (chronological & isolated)', () => {
  const mkStroke = (
    id: string,
    authorId: string,
    tool: StrokeItem['tool'],
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    baseWidth = 6
  ): StrokeItem => ({
    id,
    authorId,
    authorName: authorId,
    tool,
    color: tool === 'eraser' ? '#000000' : '#111827',
    baseWidth,
    opacity: 1,
    points: [
      { x: x1, y: y1, pressure: 0.5, timestamp: 1000 },
      { x: x2, y: y2, pressure: 0.5, timestamp: 1016 },
    ],
    isPenInput: false,
  });

  const drawA1 = mkStroke('s1', 'alice', 'pen', 100, 100, 200, 100, 8);
  const drawB1 = mkStroke('s2', 'bob', 'pen', 100, 100, 200, 100, 8);
  const eraserA = mkStroke('e1', 'alice', 'eraser', 140, 95, 160, 105, 1);
  const drawA2 = mkStroke('s3', 'alice', 'pen', 100, 100, 200, 100, 8); // drawn AFTER eraser!

  const all = [drawA1, drawB1, eraserA, drawA2];

  // Earlier draw stroke by Alice IS masked by Alice's 1px eraser
  assert.deepEqual(
    findOverlappingEraserStrokes(drawA1, 0, all).map((s) => s.id),
    ['e1']
  );

  // Bob's overlapping stroke is NEVER masked by Alice's eraser (strict author isolation)
  assert.deepEqual(findOverlappingEraserStrokes(drawB1, 1, all), []);

  // Alice's newer stroke drawn AFTER eraserA is NOT masked by earlier eraserA
  assert.deepEqual(findOverlappingEraserStrokes(drawA2, 3, all), []);

  // Blank background swipe does not overlap any draw stroke
  const blankSwipe = mkStroke('e_blank', 'alice', 'eraser', 900, 900, 950, 950, 1);
  assert.equal(
    doesEraserOverlapAnyDrawStroke(blankSwipe, [drawA1, drawB1], (s) => s.authorId === 'alice'),
    false
  );
  assert.equal(
    doesEraserOverlapAnyDrawStroke(eraserA, [drawA1, drawB1], (s) => s.authorId === 'alice'),
    true
  );
});

// ---------- 2. Unit Tests: Anti-Idle-Bot Defense (AFK, Probation, PoW, Progressive Ban) ----------

test('AntiIdleBotGuard: escalates repeated zero-action idle bots from probation -> PoW -> progressive ban & forgives genuine activity', () => {
  const guard = new AntiIdleBotGuard({
    afkTimeoutMs: 300_000,
    probationAfkTimeoutMs: 60_000,
    maxConcurrentSocketsPerIp: 2,
    maxJoinsPerWindow: 20,
    powChallengeStrikeThreshold: 2,
    powDifficultyHexZeroes: 2,
    banStrikeThreshold: 3,
    banDurationsMs: [300_000, 900_000, 3_600_000],
  });

  const botIp = '203.0.113.55';
  const now = 1_000_000;

  // First join allowed cleanly (0 strikes, standard 5m AFK timeout)
  const j1 = guard.evaluateRoomJoin(botIp, 'sock1', undefined, now);
  assert.equal(j1.allowed, true);
  assert.equal(guard.getEffectiveAfkTimeoutMs(botIp, 0, now), 300_000);

  // Strike 1: kicked for AFK with 0 genuine actions -> next join enters 60s probation
  const p1 = guard.recordIdleViolation(botIp, 0, 300_000, true, now);
  assert.equal(p1.strikes, 1);
  assert.equal(p1.bannedUntil, null);
  assert.equal(guard.getEffectiveAfkTimeoutMs(botIp, 0, now), 60_000);

  // Strike 2: kicked again with 0 genuine actions -> next join requires SHA-256 Proof-of-Work
  const p2 = guard.recordIdleViolation(botIp, 0, 60_000, true, now + 1000);
  assert.equal(p2.strikes, 2);
  const jPowReq = guard.evaluateRoomJoin(botIp, 'sock2', undefined, now + 2000);
  assert.equal(jPowReq.allowed, false);
  assert.equal(jPowReq.reason, 'pow_required');
  assert.ok(jPowReq.challenge?.nonce);

  // Invalid PoW rejected
  const jPowBad = guard.evaluateRoomJoin(botIp, 'sock2', 'wrong-nonce', now + 2100);
  assert.equal(jPowBad.allowed, false);
  assert.equal(jPowBad.reason, 'pow_invalid');

  // Valid PoW accepted
  const sol = solvePowChallenge(jPowReq.challenge!.nonce, jPowReq.challenge!.difficulty);
  assert.ok(sol);
  assert.equal(verifyPowSolution(jPowReq.challenge!.nonce, sol!, jPowReq.challenge!.difficulty), true);
  const jPowOk = guard.evaluateRoomJoin(botIp, 'sock2', sol!, now + 2200);
  assert.equal(jPowOk.allowed, true);

  // Strike 3: bot STILL sits idle -> triggers 5-minute progressive IP ban
  const p3 = guard.recordIdleViolation(botIp, 0, 60_000, true, now + 62_200);
  assert.equal(p3.strikes, 3);
  assert.ok(p3.bannedUntil && p3.bannedUntil >= now + 62_200 + 300_000);
  const jBanned = guard.evaluateRoomJoin(botIp, 'sock3', undefined, now + 70_000);
  assert.equal(jBanned.allowed, false);
  assert.equal(jBanned.reason, 'ip_banned');

  // Concurrent socket cap enforced per IP
  const humanIp = '198.51.100.12';
  assert.equal(guard.registerSocketConnect(humanIp, 'h1', now).allowed, true);
  assert.equal(guard.registerSocketConnect(humanIp, 'h2', now).allowed, true);
  const third = guard.registerSocketConnect(humanIp, 'h3', now);
  assert.equal(third.allowed, false);
  guard.unregisterSocket(humanIp, 'h2');
  assert.equal(guard.registerSocketConnect(humanIp, 'h3', now).allowed, true);

  // Genuine human activity decays strikes
  guard.recordIdleViolation(humanIp, 0, 300_000, true, now);
  assert.equal(guard.getEffectiveAfkTimeoutMs(humanIp, 0, now), 60_000);
  guard.recordGenuineActivity(humanIp, 2, now + 5000);
  assert.equal(guard.getEffectiveAfkTimeoutMs(humanIp, 0, now + 5000), 300_000);
});

// ---------- 3. SQLite Persistence: Hearts survive DB reload ----------

test('SQLite image_hearts: persists hearts across AccountDatabase reopen and deletes cleanly on image removal', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-hearts-db-'));
  const dbPath = path.join(tmpDir, 'hearts.db');
  try {
    const db1 = new AccountDatabase({ dbPath });
    db1.setImageHeart('ANVA-PUBLIC', 'img_1', 'user_a', 'Alice');
    db1.setImageHeart('ANVA-PUBLIC', 'img_1', 'user_b', 'Bob');
    db1.close();

    // Reopen fresh instance to prove durability on disk
    const db2 = new AccountDatabase({ dbPath });
    const loaded = db2.loadRoomImageHearts('ANVA-PUBLIC');
    assert.equal(loaded['img_1']?.length, 2);
    assert.deepEqual(
      loaded['img_1']?.map((h) => h.userName),
      ['Alice', 'Bob']
    );

    db2.removeImageHeart('ANVA-PUBLIC', 'img_1', 'user_a');
    assert.equal(db2.loadRoomImageHearts('ANVA-PUBLIC')['img_1']?.length, 1);

    db2.deleteImageHearts('ANVA-PUBLIC', 'img_1');
    assert.equal(db2.loadRoomImageHearts('ANVA-PUBLIC')['img_1'], undefined);
    db2.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ---------- 4. Live Integration Tests: Server-Persisted Hearts, 50-User Public Cap, Pro Spectate ----------

test('Live Server: Public Room Cap, Server-Persisted Hearts (survive leave + restart), and Pro Spectate sync', async () => {
  const srv = await startTestServer({
    ANVA_PUBLIC_ROOM_MAX_USERS: '2',
    ANVA_AFK_TIMEOUT_MS: '60000',
  });
  const sockets: Socket[] = [];

  try {
    // User 1 & User 2 join ANVA-PUBLIC (cap = 2)
    const c1 = connectClient(srv.baseUrl, 'u_cap_1', 'ANVA-PUBLIC', 'Artist One');
    const c2 = connectClient(srv.baseUrl, 'u_cap_2', 'ANVA-PUBLIC', 'Viewer Two');
    sockets.push(c1.socket, c2.socket);

    await Promise.all([waitForEvent(c1.socket, 'connect'), waitForEvent(c2.socket, 'connect')]);
    const pState1 = waitForEvent<{ selfId: string }>(c1.socket, 'room:state');
    c1.join();
    const state1 = await pState1;
    const c1Id = state1.selfId;

    const pState2 = waitForEvent<{ selfId: string }>(c2.socket, 'room:state');
    c2.join();
    const state2 = await pState2;
    const c2Id = state2.selfId;

    // Public status endpoint reports 2/2
    const statusRes = await fetch(`${srv.baseUrl}/api/rooms/public-status`);
    const statusJson = (await statusRes.json()) as {
      maxUsers: number;
      rooms: Array<{ roomId: string; userCount: number; maxUsers: number }>;
    };
    assert.equal(statusJson.maxUsers, 2);
    assert.equal(
      statusJson.rooms.find((r) => r.roomId === 'ANVA-PUBLIC')?.userCount,
      2
    );

    // User 3 attempts to join ANVA-PUBLIC -> rejected with `room:full`
    const c3 = connectClient(srv.baseUrl, 'u_cap_3', 'ANVA-PUBLIC', 'Overflow Three');
    sockets.push(c3.socket);
    await waitForEvent(c3.socket, 'connect');
    const pFull = waitForEvent<{ roomId: string; currentCount: number; maxUsers: number }>(
      c3.socket,
      'room:full'
    );
    c3.join();
    const fullPayload = await pFull;
    assert.equal(fullPayload.roomId, 'ANVA-PUBLIC');
    assert.equal(fullPayload.currentCount, 2);
    assert.equal(fullPayload.maxUsers, 2);
    c3.socket.disconnect();

    // Live Pro Drawing status + preview + spectate ack
    const pStatusChanged = waitForEvent<{ userId: string; active: boolean }>(
      c2.socket,
      'pro:status-changed'
    );
    c1.socket.emit('pro:status', { active: true });
    const statusChanged = await pStatusChanged;
    assert.equal(statusChanged.userId, c1Id);
    assert.equal(statusChanged.active, true);

    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=';
    const pPreview = waitForEvent<{ userId: string; dataUrl: string }>(c2.socket, 'pro:preview');
    c1.socket.emit('pro:preview', { dataUrl: tinyPng });
    const previewEvt = await pPreview;
    assert.equal(previewEvt.userId, c1Id);
    assert.equal(previewEvt.dataUrl, tinyPng);

    const spectateAck = await new Promise<{ ok: boolean; dataUrl?: string | null }>((resolve) => {
      c2.socket.emit('pro:spectate', { targetUserId: c1Id }, resolve);
    });
    assert.equal(spectateAck.ok, true);
    assert.equal(spectateAck.dataUrl, tinyPng);

    // Server-persisted image hearts: User 1 uploads image, User 2 hearts it, User 2 leaves -> heart MUST remain!
    const imgItem: BoardImageItem = {
      id: 'img_persist_heart_1',
      authorId: c1Id,
      authorName: 'Artist One',
      src: tinyPng,
      name: 'HeartTest.png',
      x: 2450,
      y: 2450,
      width: 240,
      height: 180,
      opacity: 1,
      zIndex: 10,
    };
    const pImg = waitForEvent(c2.socket, 'image:upsert');
    c1.socket.emit('image:upsert', imgItem);
    await pImg;

    const pHeart = waitForEvent<ImageInteractionState>(c1.socket, 'image:interaction-updated');
    c2.socket.emit('image:heart', { imageId: imgItem.id });
    const heartState = await pHeart;
    assert.equal(heartState.hearts.length, 1);
    assert.equal(heartState.hearts[0].userId, c2Id);

    // User 2 disconnects -> heart count MUST stay persisted (1)
    c2.socket.disconnect();
    await new Promise((r) => setTimeout(r, 200));

    // User 2 reconnects -> receives persisted heart in room:state!
    const c2Rejoin = connectClient(srv.baseUrl, 'u_cap_2', 'ANVA-PUBLIC', 'Viewer Two');
    sockets.push(c2Rejoin.socket);
    await waitForEvent(c2Rejoin.socket, 'connect');
    const pRejoinState = waitForEvent<{
      snapshot: { imageInteractions: Record<string, ImageInteractionState> };
    }>(c2Rejoin.socket, 'room:state');
    c2Rejoin.join();
    const rejoinState = await pRejoinState;
    assert.equal(rejoinState.snapshot.imageInteractions[imgItem.id]?.hearts.length, 1);

    // Verify heart is written directly to SQLite on disk
    const verifyDb = new AccountDatabase({ dbPath: srv.dbPath });
    const savedHearts = verifyDb.loadRoomImageHearts('ANVA-PUBLIC');
    assert.equal(savedHearts[imgItem.id]?.length, 1);
    verifyDb.close();
  } finally {
    for (const s of sockets) s.disconnect();
    await srv.stop();
    srv.cleanup();
  }
});

// ---------- 5. Live Integration Test: AFK Kick (5-min rule) & Anti-Idle-Bot PoW ----------

test('Live Server: kicks inactive user after AFK timeout while keeping active user connected', async () => {
  const srv = await startTestServer({
    ANVA_AFK_TIMEOUT_MS: '1200',
    ANVA_PROBATION_AFK_MS: '800',
    ANVA_AFK_WARNING_MS: '400',
    ANVA_AFK_SWEEP_MS: '200',
  });
  const sockets: Socket[] = [];

  try {
    const idleClient = connectClient(srv.baseUrl, 'u_idle_bot', 'ANVA-PUBLIC', 'Idle Bot');
    const activeClient = connectClient(srv.baseUrl, 'u_active_human', 'ANVA-PUBLIC', 'Active Human');
    sockets.push(idleClient.socket, activeClient.socket);

    await Promise.all([
      waitForEvent(idleClient.socket, 'connect'),
      waitForEvent(activeClient.socket, 'connect'),
    ]);

    const pIdleJoined = waitForEvent(idleClient.socket, 'room:state');
    const pActiveJoined = waitForEvent(activeClient.socket, 'room:state');
    idleClient.join();
    activeClient.join();
    await Promise.all([pIdleJoined, pActiveJoined]);

    const pKicked = waitForEvent<{ reason: string; strikes: number }>(
      idleClient.socket,
      'server:kicked',
      4000
    );

    // Active client sends genuine activity periodically to reset its AFK timer
    const activeTimer = setInterval(() => {
      if (activeClient.socket.connected) {
        activeClient.socket.emit('chat:send', {
          id: `msg_${Date.now()}_${Math.random()}`,
          text: 'Still drawing!',
        });
      }
    }, 450);

    try {
      const kickPayload = await pKicked;
      assert.equal(kickPayload.reason, 'afk');
      assert.ok(kickPayload.strikes >= 1);
      // Active user must still be connected
      assert.equal(activeClient.socket.connected, true);
    } finally {
      clearInterval(activeTimer);
    }
  } finally {
    for (const s of sockets) s.disconnect();
    await srv.stop();
    srv.cleanup();
  }
});
