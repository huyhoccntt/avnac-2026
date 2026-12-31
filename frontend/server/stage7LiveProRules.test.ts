import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, type ChildProcess } from 'node:child_process';
import { io as ioClient, type Socket } from 'socket.io-client';
import { canModerateBoardImage } from '../src/utils/boardPermissions.ts';
import {
  checkRectRestrictedPlacement,
  computeInitialBoardImageSize,
  DEFAULT_BOARD_IMAGE_INSERT_SCALE,
} from '../src/utils/boardSyncLogic.ts';
import { isInsideInfoCenterAfkZone } from '../src/utils/worldCollision.ts';
import {
  clampCanvasDimension,
  createInitialBrushParams,
  PRO_BRUSH_PRESETS,
  PRO_CANVAS_RESOLUTION_PRESETS,
} from '../src/utils/proStudioLogic.ts';
import type {
  BarrierZoneItem,
  BoardImageItem,
  ChibiUser,
  ProLiveChatMessage,
  ProLiveCursorPacket,
  ProLiveViewer,
} from '../src/types/board.ts';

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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-stage7-'));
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
      // retry until listening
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

function connectClient(
  baseUrl: string,
  clientId: string,
  roomId = 'ANVA-PUBLIC',
  name = 'Tester',
  x = 2500,
  y = 2500
) {
  const socket = ioClient(baseUrl, {
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
  const join = () => {
    socket.emit('room:join', {
      roomId,
      clientId,
      user: {
        name,
        role: 'student',
        avatarId: 'nian',
        x,
        y,
        facing: 'right',
        isMoving: false,
      },
    });
  };
  return { socket, join };
}

// ---------- 1. Unit Tests: 30% Default Image Size, Barrier-Only Overlap, Host Rules, Brushes & Info Center ----------

test('Unit: 30% default image sizing preserves aspect ratio and scales down to 30%', () => {
  assert.equal(DEFAULT_BOARD_IMAGE_INSERT_SCALE, 0.3);
  assert.deepEqual(computeInitialBoardImageSize(1280, 800), { width: 384, height: 240 });
  assert.deepEqual(computeInitialBoardImageSize(1000, 1000), { width: 300, height: 300 });
  assert.deepEqual(computeInitialBoardImageSize(1920, 1080), { width: 576, height: 324 });
});

test('Unit: Barrier-only overlap allows drawing freely everywhere except another user barrier', () => {
  const barriers: BarrierZoneItem[] = [
    {
      id: 'bar_alice',
      authorId: 'alice',
      authorName: 'Alice',
      x: 1000,
      y: 1000,
      width: 300,
      height: 300,
      color: '#2563EB',
      opacity: 1,
    },
  ];
  const users: ChibiUser[] = [
    {
      id: 'alice',
      name: 'Alice',
      role: 'student',
      avatarId: 'nian',
      x: 2500,
      y: 2500,
      facing: 'right',
      isMoving: false,
      isFollowingTeacher: false,
      isMicOn: false,
      audioLevel: 0,
      cursorX: 2500,
      cursorY: 2500,
      color: '#2563EB',
    },
  ];

  // Alice can freely draw inside her own barrier
  assert.equal(
    checkRectRestrictedPlacement(1050, 1050, 80, 80, barriers, users, { selfId: 'alice' }).blocked,
    false
  );
  // Bob is blocked inside Alice's barrier
  const bobInBarrier = checkRectRestrictedPlacement(1050, 1050, 80, 80, barriers, users, {
    selfId: 'bob',
  });
  assert.equal(bobInBarrier.blocked, true);
  assert.equal(bobInBarrier.reason, 'barrier');
  // Bob is free outside barriers
  assert.equal(
    checkRectRestrictedPlacement(2000, 2000, 80, 80, barriers, users, { selfId: 'bob' }).blocked,
    false
  );
});

test('Unit: Room host cannot moderate others Pro artworks, CAN moderate regular images, author CAN delete own Pro artwork', () => {
  const proArt = { authorId: 'artist', isProArtwork: true };
  const regularImg = { authorId: 'artist', isProArtwork: false };

  assert.equal(canModerateBoardImage(proArt, 'host', true, false), false);
  assert.equal(canModerateBoardImage(regularImg, 'host', true, false), true);
  assert.equal(canModerateBoardImage(proArt, 'artist', false, false), true);
  assert.equal(canModerateBoardImage(proArt, 'admin', true, true), true);
});

test('Unit: Extended Pro brushes, per-brush opacity defaults, canvas resolution presets, and Info Center AFK zone', () => {
  const presets = Object.values(PRO_BRUSH_PRESETS);
  const ids = presets.map((b) => b.id);
  for (const required of ['gouache', 'glaze', 'paletteKnife', 'pastel', 'chalk', 'spray', 'eraser']) {
    assert.ok(ids.includes(required as (typeof ids)[number]), `Missing brush preset: ${required}`);
  }
  const opacities = createInitialBrushParams('defaultOpacity');
  const sizes = createInitialBrushParams('defaultSize');
  for (const preset of presets) {
    assert.ok(opacities[preset.id] > 0 && opacities[preset.id] <= 1);
    assert.ok(sizes[preset.id] >= 1);
  }
  assert.ok(PRO_CANVAS_RESOLUTION_PRESETS.length >= 6);
  assert.equal(clampCanvasDimension(100, 1280), 256);
  assert.equal(clampCanvasDimension(9999, 1280), 4096);
  assert.equal(clampCanvasDimension(1920, 1280), 1920);

  assert.equal(isInsideInfoCenterAfkZone(2500, 2500), true);
  assert.equal(isInsideInfoCenterAfkZone(1000, 1000), false);
});

// ---------- 2. Live Server Tests: Hourly Chat Clear, Ephemeral Pro Live Session, Host Pro-Art Protection ----------

test('Live Server: Hourly chat clear, isolated Pro live chat/viewers/cursor, and host Pro-artwork protection', async () => {
  const srv = await startTestServer({
    ANVA_CHAT_CLEAR_INTERVAL_MS: '700',
    ANVA_AFK_TIMEOUT_MS: '60000',
  });
  const sockets: Socket[] = [];

  try {
    // Artist joins first, Host joins second (latest joined user holds room host role)
    const artist = connectClient(srv.baseUrl, 'u_artist_7', 'ANVA-PUBLIC', 'Pro Artist', 1200, 1200);
    const host = connectClient(srv.baseUrl, 'u_host_7', 'ANVA-PUBLIC', 'Room Host', 1000, 1000);
    sockets.push(artist.socket, host.socket);

    await Promise.all([waitForEvent(artist.socket, 'connect'), waitForEvent(host.socket, 'connect')]);

    const pArtistState = waitForEvent<{ selfId: string }>(artist.socket, 'room:state');
    artist.join();
    const artistState = await pArtistState;
    const artistId = artistState.selfId;

    const pHostState = waitForEvent<{ selfId: string; snapshot: { hostId?: string } }>(
      host.socket,
      'room:state'
    );
    host.join();
    const hostState = await pHostState;
    assert.equal(hostState.snapshot.hostId, hostState.selfId);

    // 1) Hourly Room Chat Auto-Clear
    const pRoomMsg = waitForEvent(host.socket, 'chat:message');
    const pCleared = waitForEvent<{ clearedAt: number }>(host.socket, 'chat:cleared', 3000);
    artist.socket.emit('chat:send', { id: 'room_msg_1', text: 'Hello room chat!' });
    await pRoomMsg;
    const clearedEvt = await pCleared;
    assert.ok(clearedEvt.clearedAt > 0);

    // 2) Pro Live Session: status, preview w/ resolution, live cursor + toolStatus, viewers, isolated live chat
    const pStatus = waitForEvent<{ userId: string; active: boolean }>(
      host.socket,
      'pro:status-changed'
    );
    artist.socket.emit('pro:status', { active: true });
    const statusEvt = await pStatus;
    assert.equal(statusEvt.userId, artistId);
    assert.equal(statusEvt.active, true);

    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=';
    const pPreview = waitForEvent<{ canvasWidth?: number; canvasHeight?: number }>(
      host.socket,
      'pro:preview'
    );
    artist.socket.emit('pro:preview', {
      dataUrl: tinyPng,
      canvasWidth: 1920,
      canvasHeight: 1080,
    });
    const previewEvt = await pPreview;
    assert.equal(previewEvt.canvasWidth, 1920);
    assert.equal(previewEvt.canvasHeight, 1080);

    const pCursor = waitForEvent<ProLiveCursorPacket & { userId: string }>(
      host.socket,
      'pro:cursor'
    );
    artist.socket.emit('pro:cursor', {
      xNorm: 0.42,
      yNorm: 0.58,
      visible: true,
      isDrawing: true,
      sizeNorm: 0.025,
      color: '#2563EB',
      isEraser: false,
      toolStatus: {
        toolId: 'gouache',
        toolLabel: 'Gouache',
        brushSize: 32,
        opacity: 0.85,
        color: '#2563EB',
        isEraser: false,
        canvasWidth: 1920,
        canvasHeight: 1080,
      },
    });
    const cursorEvt = await pCursor;
    assert.equal(cursorEvt.userId, artistId);
    assert.equal(cursorEvt.toolStatus?.toolLabel, 'Gouache');
    assert.equal(cursorEvt.toolStatus?.brushSize, 32);
    assert.equal(cursorEvt.toolStatus?.opacity, 0.85);

    // Host spectates Artist -> Artist receives pro:viewers-updated with Host
    const pViewersForArtist = waitForEvent<{ artistId: string; viewers: ProLiveViewer[] }>(
      artist.socket,
      'pro:viewers-updated'
    );
    const spectateAck = await new Promise<{
      ok: boolean;
      canvasWidth?: number;
      canvasHeight?: number;
      viewers?: ProLiveViewer[];
      messages?: ProLiveChatMessage[];
    }>((resolve) => {
      host.socket.emit('pro:spectate', { targetUserId: artistId }, resolve);
    });
    assert.equal(spectateAck.ok, true);
    assert.equal(spectateAck.canvasWidth, 1920);
    assert.equal(spectateAck.canvasHeight, 1080);
    assert.equal(spectateAck.viewers?.length, 1);

    const viewersEvt = await pViewersForArtist;
    assert.equal(viewersEvt.artistId, artistId);
    assert.equal(viewersEvt.viewers.length, 1);
    assert.equal(viewersEvt.viewers[0].userId, hostState.selfId);

    // Isolated ephemeral Pro live chat (never leaks into normal room chat!)
    let leakedToRoomChat = false;
    host.socket.on('chat:message', () => {
      leakedToRoomChat = true;
    });
    const pArtistLiveMsg = waitForEvent<ProLiveChatMessage>(artist.socket, 'pro:live-chat-message');
    const pHostLiveMsg = waitForEvent<ProLiveChatMessage>(host.socket, 'pro:live-chat-message');
    host.socket.emit('pro:live-chat', {
      artistId,
      id: 'plc_test_1',
      text: 'Cọ Gouache vẽ đẹp quá!',
    });
    const [artistLiveMsg, hostLiveMsg] = await Promise.all([pArtistLiveMsg, pHostLiveMsg]);
    assert.equal(artistLiveMsg.text, 'Cọ Gouache vẽ đẹp quá!');
    assert.equal(hostLiveMsg.artistId, artistId);
    assert.equal(leakedToRoomChat, false);

    // Artist exits Pro mode -> session ended + live chat automatically purged!
    const pSessionEnded = waitForEvent<{ artistId: string }>(host.socket, 'pro:session-ended');
    artist.socket.emit('pro:status', { active: false });
    const endedEvt = await pSessionEnded;
    assert.equal(endedEvt.artistId, artistId);

    // Artist re-enters Pro mode -> live chat history must be completely empty
    artist.socket.emit('pro:status', { active: true });
    await new Promise((r) => setTimeout(r, 120));
    const freshSpectateAck = await new Promise<{ ok: boolean; messages?: ProLiveChatMessage[] }>(
      (resolve) => {
        host.socket.emit('pro:spectate', { targetUserId: artistId }, resolve);
      }
    );
    assert.equal(freshSpectateAck.ok, true);
    assert.deepEqual(freshSpectateAck.messages, []);

    // 3) Host moderation: CANNOT delete/edit others' Pro artwork, CAN delete regular image
    const proArtwork: BoardImageItem = {
      id: 'img_pro_art_1',
      authorId: artistId,
      authorName: 'Pro Artist',
      src: tinyPng,
      name: 'ProPainting.png',
      x: 1500,
      y: 1500,
      width: 384,
      height: 240,
      opacity: 1,
      zIndex: 13,
      isProArtwork: true,
    };
    const regularImg: BoardImageItem = {
      id: 'img_regular_1',
      authorId: artistId,
      authorName: 'Pro Artist',
      src: tinyPng,
      name: 'Photo.png',
      x: 2000,
      y: 1500,
      width: 300,
      height: 200,
      opacity: 1,
      zIndex: 13,
    };

    const pProUpsert = waitForEvent<BoardImageItem>(host.socket, 'image:upsert');
    artist.socket.emit('image:upsert', proArtwork);
    const syncedPro = await pProUpsert;
    assert.equal(syncedPro.isProArtwork, true);

    const pRegUpsert = waitForEvent<BoardImageItem>(host.socket, 'image:upsert');
    artist.socket.emit('image:upsert', regularImg);
    await pRegUpsert;

    // Host attempts to authorize edit on Pro artwork -> MUST be false
    const authProEdit = await new Promise<boolean>((resolve) => {
      host.socket.emit(
        'board:authorize-edit',
        { kind: 'image', id: proArtwork.id, confirmed: true },
        resolve
      );
    });
    assert.equal(authProEdit, false);

    // Host attempts to delete Pro artwork -> MUST be ignored
    let proDeletedByHost = false;
    artist.socket.on('image:delete', (deletedId: string) => {
      if (deletedId === proArtwork.id) proDeletedByHost = true;
    });
    host.socket.emit('image:delete', { id: proArtwork.id, confirmed: true });
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(proDeletedByHost, false);

    // Host deletes regular image -> MUST succeed
    const pRegDeleted = waitForEvent<string>(artist.socket, 'image:delete');
    host.socket.emit('image:delete', { id: regularImg.id, confirmed: true });
    assert.equal(await pRegDeleted, regularImg.id);

    // Artist deletes their own Pro artwork -> MUST succeed
    const pOwnProDeleted = waitForEvent<string>(host.socket, 'image:delete');
    artist.socket.emit('image:delete', proArtwork.id);
    assert.equal(await pOwnProDeleted, proArtwork.id);
  } finally {
    for (const s of sockets) s.disconnect();
    await srv.stop();
    srv.cleanup();
  }
});

// ---------- 3. Live Server Test: Info-Center-Only AFK Bot Kick ----------

test('Live Server: kicks AFK bot inside Info Center while NEVER kicking long-AFK user outside Info Center', async () => {
  const srv = await startTestServer({
    ANVA_AFK_TIMEOUT_MS: '1000',
    ANVA_PROBATION_AFK_MS: '700',
    ANVA_AFK_WARNING_MS: '350',
    ANVA_AFK_SWEEP_MS: '180',
  });
  const sockets: Socket[] = [];

  try {
    // User A stands still inside Info Center (2500, 2500) -> MUST be kicked
    const infoCenterBot = connectClient(
      srv.baseUrl,
      'u_ic_bot',
      'ANVA-PUBLIC',
      'InfoCenter Bot',
      2500,
      2500
    );
    // User B stands still outside Info Center (1000, 1000) -> MUST stay connected
    const outsideAfkUser = connectClient(
      srv.baseUrl,
      'u_outside_afk',
      'ANVA-PUBLIC',
      'Outside AFK Artist',
      1000,
      1000
    );
    sockets.push(infoCenterBot.socket, outsideAfkUser.socket);

    await Promise.all([
      waitForEvent(infoCenterBot.socket, 'connect'),
      waitForEvent(outsideAfkUser.socket, 'connect'),
    ]);

    const pBotJoin = waitForEvent(infoCenterBot.socket, 'room:state');
    const pOutJoin = waitForEvent(outsideAfkUser.socket, 'room:state');
    infoCenterBot.join();
    outsideAfkUser.join();
    await Promise.all([pBotJoin, pOutJoin]);

    let outsideWasKicked = false;
    outsideAfkUser.socket.on('server:kicked', () => {
      outsideWasKicked = true;
    });

    const pBotKicked = waitForEvent<{ reason: string }>(
      infoCenterBot.socket,
      'server:kicked',
      3500
    );
    const botKick = await pBotKicked;
    assert.equal(botKick.reason, 'afk');

    // Wait an extra cycle beyond AFK timeout to confirm outside user is never kicked
    await new Promise((r) => setTimeout(r, 900));
    assert.equal(outsideWasKicked, false);
    assert.equal(outsideAfkUser.socket.connected, true);
  } finally {
    for (const s of sockets) s.disconnect();
    await srv.stop();
    srv.cleanup();
  }
});
