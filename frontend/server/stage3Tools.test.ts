import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, type ChildProcess } from 'node:child_process';
import { io as ioClient, type Socket } from 'socket.io-client';
import type { BarrierZoneItem, StrokeItem, TextItem } from '../src/types/board.ts';
import {
  canUserCreateBarrier,
  checkAndTriggerBarrierReveal,
  collectErasableStrokeIds,
  distancePointToBarrier,
  doesStrokeIntersectCircle,
  getCombinedStrokesBounds,
  getStrokeGroupMembers,
  isShortcutTargetEditable,
  normalizeClientCursorVisibility,
  resolveNormalModeToolShortcut,
  resolveStrokeGroupId,
  shouldAutoDeleteEmptyText,
  shouldEmitOwnCursor,
  shouldForwardCursorToRecipient,
  syncTextEmptyTimestamp,
  translateStrokePoints,
} from '../src/utils/stage3ToolsLogic.ts';

function makeStroke(overrides: Partial<StrokeItem> = {}): StrokeItem {
  return {
    id: overrides.id ?? `st_${Math.random().toString(36).slice(2, 8)}`,
    authorId: overrides.authorId ?? 'u_a',
    authorName: overrides.authorName ?? 'Alice',
    tool: overrides.tool ?? 'pen',
    color: overrides.color ?? '#111827',
    opacity: overrides.opacity ?? 1,
    baseWidth: overrides.baseWidth ?? 4,
    isPenInput: overrides.isPenInput ?? false,
    points: overrides.points ?? [
      { x: 100, y: 100, pressure: 0.5, timestamp: 1000 },
      { x: 200, y: 100, pressure: 0.5, timestamp: 1020 },
    ],
    groupId: overrides.groupId,
    createdAt: overrides.createdAt ?? 10_000,
  };
}

// ---------- Unit Tests: Pure Stage 3 Logic ----------

test('Advanced Eraser: segment-to-circle hit testing detects mid-segment contact and respects permissions', () => {
  const ownStroke = makeStroke({
    id: 'st_own',
    authorId: 'u_a',
    points: [
      { x: 100, y: 100, pressure: 0.5, timestamp: 1000 },
      { x: 300, y: 100, pressure: 0.5, timestamp: 1020 },
    ],
  });
  const otherStroke = makeStroke({
    id: 'st_other',
    authorId: 'u_b',
    points: [
      { x: 100, y: 105, pressure: 0.5, timestamp: 1000 },
      { x: 300, y: 105, pressure: 0.5, timestamp: 1020 },
    ],
  });

  // Mid-segment at x=200 (far from endpoints 100 and 300) should still intersect with radius 16
  assert.equal(doesStrokeIntersectCircle(ownStroke, 200, 112, 16), true);
  // Outside radius + stroke half-width should not intersect
  assert.equal(doesStrokeIntersectCircle(ownStroke, 200, 140, 16), false);

  const already = new Set<string>();
  const collected = collectErasableStrokeIds(
    [ownStroke, otherStroke],
    200,
    102,
    20,
    (s) => s.authorId === 'u_a',
    already
  );
  assert.deepEqual(collected, ['st_own']);

  already.add('st_own');
  const secondPass = collectErasableStrokeIds(
    [ownStroke, otherStroke],
    200,
    102,
    20,
    (s) => s.authorId === 'u_a',
    already
  );
  assert.deepEqual(secondPass, []);
});

test('Auto-Grouping: consecutive strokes within time & distance share groupId; far/late/other-author strokes split', () => {
  const s1 = makeStroke({
    id: 's1',
    authorId: 'u_a',
    createdAt: 1000,
    points: [
      { x: 500, y: 500, pressure: 0.5, timestamp: 1000 },
      { x: 540, y: 500, pressure: 0.5, timestamp: 1020 },
    ],
  });
  s1.groupId = resolveStrokeGroupId(s1, []);

  // Stroke 2: same author, +800ms, 30px away -> joins s1's group
  const s2 = makeStroke({
    id: 's2',
    authorId: 'u_a',
    createdAt: 1800,
    points: [
      { x: 570, y: 500, pressure: 0.5, timestamp: 1800 },
      { x: 610, y: 520, pressure: 0.5, timestamp: 1820 },
    ],
  });
  s2.groupId = resolveStrokeGroupId(s2, [s1]);
  assert.equal(s2.groupId, s1.groupId);

  // Stroke 3: same author, +5000ms (>2000ms) -> new group
  const s3 = makeStroke({
    id: 's3',
    authorId: 'u_a',
    createdAt: 7000,
    points: [
      { x: 580, y: 510, pressure: 0.5, timestamp: 7000 },
      { x: 600, y: 510, pressure: 0.5, timestamp: 7020 },
    ],
  });
  s3.groupId = resolveStrokeGroupId(s3, [s1, s2]);
  assert.notEqual(s3.groupId, s1.groupId);

  // Stroke 4: same author, +300ms after s3, but 300px away (>120px) -> new group
  const s4 = makeStroke({
    id: 's4',
    authorId: 'u_a',
    createdAt: 7300,
    points: [
      { x: 950, y: 510, pressure: 0.5, timestamp: 7300 },
      { x: 990, y: 510, pressure: 0.5, timestamp: 7320 },
    ],
  });
  s4.groupId = resolveStrokeGroupId(s4, [s1, s2, s3]);
  assert.notEqual(s4.groupId, s3.groupId);

  // Stroke 5: different author, close in time & space -> never joins u_a's group
  const s5 = makeStroke({
    id: 's5',
    authorId: 'u_b',
    createdAt: 1900,
    points: [
      { x: 560, y: 505, pressure: 0.5, timestamp: 1900 },
      { x: 590, y: 505, pressure: 0.5, timestamp: 1920 },
    ],
  });
  s5.groupId = resolveStrokeGroupId(s5, [s1, s2]);
  assert.notEqual(s5.groupId, s1.groupId);

  // Group membership, combined bounds, and translation
  const members = getStrokeGroupMembers([s1, s2, s3, s4, s5], 's2');
  assert.deepEqual(
    members.map((m) => m.id),
    ['s1', 's2']
  );
  const bounds = getCombinedStrokesBounds(members);
  assert.ok(bounds && bounds.minX < 500 && bounds.maxX > 610);
  const moved = translateStrokePoints(s1.points, 25, -10);
  assert.deepEqual(
    moved.map((p) => [p.x, p.y]),
    [
      [525, 490],
      [565, 490],
    ]
  );
});

test('Auto-Delete Empty Text Boxes: tracks emptySince and deletes only after timeout when not actively edited', () => {
  const t0 = 100_000;
  const emptyTs = syncTextEmptyTimestamp('   ', null, t0);
  assert.equal(emptyTs, t0);

  // Preserves original timestamp when still empty
  assert.equal(syncTextEmptyTimestamp('', emptyTs, t0 + 5000), t0);

  // Resets to null when text becomes non-empty
  assert.equal(syncTextEmptyTimestamp('Hello', emptyTs, t0 + 10_000), null);

  const item: Pick<TextItem, 'id' | 'text' | 'emptySince'> = {
    id: 'txt_1',
    text: '   ',
    emptySince: t0,
  };
  // Before 60s -> keep
  assert.equal(shouldAutoDeleteEmptyText(item, t0 + 59_999, null, 60_000), false);
  // At 60s, while actively edited -> keep
  assert.equal(shouldAutoDeleteEmptyText(item, t0 + 60_500, 'txt_1', 60_000), false);
  // At 60s, not actively edited -> auto-delete
  assert.equal(shouldAutoDeleteEmptyText(item, t0 + 60_000, null, 60_000), true);
  // Non-empty -> never auto-delete
  assert.equal(
    shouldAutoDeleteEmptyText({ id: 'txt_2', text: 'Note', emptySince: t0 }, t0 + 999_999, null, 60_000),
    false
  );
});

test('Normal-Mode Keyboard Shortcuts: maps E/T/B/V and blocks when modifiers or editable targets are active', () => {
  assert.equal(resolveNormalModeToolShortcut('e'), 'eraser');
  assert.equal(resolveNormalModeToolShortcut('E'), 'eraser');
  assert.equal(resolveNormalModeToolShortcut('t'), 'text');
  assert.equal(resolveNormalModeToolShortcut('b'), 'pen');
  assert.equal(resolveNormalModeToolShortcut('v'), 'select');
  assert.equal(resolveNormalModeToolShortcut('w'), null);
  assert.equal(resolveNormalModeToolShortcut('b', { ctrlKey: true }), null);
  assert.equal(resolveNormalModeToolShortcut('v', { metaKey: true }), null);
  assert.equal(resolveNormalModeToolShortcut('e', { altKey: true }), null);

  assert.equal(isShortcutTargetEditable({ tagName: 'INPUT' }), true);
  assert.equal(isShortcutTargetEditable({ tagName: 'TEXTAREA' }), true);
  assert.equal(isShortcutTargetEditable({ tagName: 'SELECT' }), true);
  assert.equal(isShortcutTargetEditable({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(
    isShortcutTargetEditable({
      tagName: 'SPAN',
      closest: (sel: string) => (sel.includes('[role="textbox"]') ? {} : null),
    }),
    true
  );
  assert.equal(isShortcutTargetEditable({ tagName: 'DIV', isContentEditable: false }), false);
});

test('Mutual Cursor Visibility matrix: off vs mutual vs extensible peek_only', () => {
  assert.equal(normalizeClientCursorVisibility(undefined), 'off');
  assert.equal(normalizeClientCursorVisibility('mutual'), 'mutual');
  assert.equal(normalizeClientCursorVisibility('peek_only', false), 'off');
  assert.equal(normalizeClientCursorVisibility('peek_only', true), 'peek_only');

  assert.equal(shouldEmitOwnCursor('off'), false);
  assert.equal(shouldEmitOwnCursor('peek_only'), false);
  assert.equal(shouldEmitOwnCursor('mutual'), true);

  assert.equal(shouldForwardCursorToRecipient('off', 'mutual'), false);
  assert.equal(shouldForwardCursorToRecipient('mutual', 'off'), false);
  assert.equal(shouldForwardCursorToRecipient('mutual', 'mutual'), true);
  assert.equal(shouldForwardCursorToRecipient('mutual', 'peek_only'), true);
  assert.equal(shouldForwardCursorToRecipient('peek_only', 'mutual'), false);
});

test('Manual Barriers: enforces max 1 per user per room and stranger reveal with >=60s cooldown', () => {
  const existing: BarrierZoneItem[] = [
    {
      id: 'bar_1',
      authorId: 'u_owner',
      authorName: 'Owner',
      x: 1000,
      y: 1000,
      width: 200,
      height: 150,
    },
  ];
  // Updating own existing barrier is allowed
  assert.equal(canUserCreateBarrier(existing, 'u_owner', 'bar_1', 1), true);
  // Creating a 2nd barrier by same owner is rejected
  assert.equal(canUserCreateBarrier(existing, 'u_owner', 'bar_2', 1), false);
  // Another user can create their 1st barrier
  assert.equal(canUserCreateBarrier(existing, 'u_other', 'bar_3', 1), true);

  assert.equal(distancePointToBarrier(1050, 1050, existing[0]), 0);
  assert.equal(distancePointToBarrier(990, 1050, existing[0]), 10);

  const cooldownMap = new Map<string, number>();
  // Owner approaching never triggers reveal
  assert.equal(checkAndTriggerBarrierReveal(existing[0], 'u_owner', 1050, 1050, 10_000, cooldownMap), false);
  // Stranger far away does not trigger
  assert.equal(checkAndTriggerBarrierReveal(existing[0], 'u_stranger', 900, 1050, 10_000, cooldownMap), false);
  // Stranger within proximity triggers reveal
  assert.equal(checkAndTriggerBarrierReveal(existing[0], 'u_stranger', 990, 1050, 10_000, cooldownMap), true);
  // Within 60s cooldown -> suppressed
  assert.equal(checkAndTriggerBarrierReveal(existing[0], 'u_stranger', 990, 1050, 69_999, cooldownMap), false);
  // Different stranger can trigger independently
  assert.equal(checkAndTriggerBarrierReveal(existing[0], 'u_stranger_2', 990, 1050, 20_000, cooldownMap), true);
  // After 60s cooldown -> triggers again
  assert.equal(checkAndTriggerBarrierReveal(existing[0], 'u_stranger', 990, 1050, 70_000, cooldownMap), true);
});

// ---------- Live Socket.IO Server Integration Tests ----------

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (addr && typeof addr === 'object') {
        const port = addr.port;
        srv.close(() => resolve(port));
      } else {
        srv.close(() => reject(new Error('Could not bind free port')));
      }
    });
  });
}

async function waitForHealth(baseUrl: string, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server health check timed out');
}

function connectAndJoin(
  baseUrl: string,
  roomId: string,
  clientId: string,
  name: string
): Promise<{ socket: Socket; state: any }> {
  return new Promise((resolve, reject) => {
    const socket = ioClient(baseUrl, {
      transports: ['websocket'],
      forceNew: true,
    });
    const timer = setTimeout(() => {
      socket.disconnect();
      reject(new Error(`Timeout joining room for ${clientId}`));
    }, 8000);
    socket.on('room:state', (state) => {
      clearTimeout(timer);
      resolve({ socket, state });
    });
    socket.on('connect', () => {
      socket.emit('room:join', {
        roomId,
        clientId,
        user: {
          name,
          role: 'student',
          avatarId: 'nian',
          x: 2500,
          y: 2500,
          facing: 'right',
        },
      });
    });
    socket.on('connect_error', (err) => {
      clearTimeout(timer);
      socket.disconnect();
      reject(err);
    });
  });
}

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

test('Stage 3 Live Server: mutual cursor visibility, batch stroke delete, max-1 barrier, empty text sweep', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-stage3-'));
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  let child: ChildProcess | null = null;
  const sockets: Socket[] = [];

  t.after(() => {
    for (const s of sockets) {
      try {
        s.disconnect();
      } catch {
        // ignore
      }
    }
    if (child && !child.killed) {
      child.kill('SIGTERM');
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  child = spawn(process.execPath, ['server.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      ANVA_DATA_DIR: tmpDir,
      ANVA_EMPTY_TEXT_TIMEOUT_MS: '260',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderrBuf = '';
  child.stderr?.on('data', (chunk) => {
    stderrBuf += chunk.toString();
  });

  try {
    await waitForHealth(baseUrl);
  } catch (err) {
    throw new Error(`Failed starting test server: ${String(err)}\nstderr: ${stderrBuf}`);
  }

  const roomCode = 'STAGE3-TEST-ROOM';
  const a = await connectAndJoin(baseUrl, roomCode, 'client_alice', 'Alice');
  const b = await connectAndJoin(baseUrl, roomCode, 'client_bob', 'Bob');
  const c = await connectAndJoin(baseUrl, roomCode, 'client_charlie', 'Charlie');
  sockets.push(a.socket, b.socket, c.socket);

  // 1. Mutual Cursor Visibility (Default OFF)
  const bCursors: any[] = [];
  const cCursors: any[] = [];
  const aHides: any[] = [];
  b.socket.on('cursor:moved', (p) => bCursors.push(p));
  c.socket.on('cursor:moved', (p) => cCursors.push(p));
  a.socket.on('cursor:hide', (p) => aHides.push(p));

  // Default OFF: Alice moves cursor -> neither Bob nor Charlie receives anything
  a.socket.emit('cursor:move', { x: 1111, y: 2222 });
  await delay(120);
  assert.equal(bCursors.length, 0);
  assert.equal(cCursors.length, 0);

  // Alice & Bob enable mutual; Charlie stays off
  a.socket.emit('cursor:visibility', { mode: 'mutual' });
  b.socket.emit('cursor:visibility', { mode: 'mutual' });
  await delay(100);

  a.socket.emit('cursor:move', { x: 1300, y: 1400 });
  await delay(120);
  assert.equal(bCursors.length, 1);
  assert.equal(bCursors[0].id, a.state.selfId);
  assert.equal(bCursors[0].x, 1300);
  assert.equal(cCursors.length, 0);

  // Bob turns OFF -> Alice receives cursor:hide for Bob, and future Alice moves do not reach Bob
  b.socket.emit('cursor:visibility', { mode: 'off' });
  await delay(120);
  assert.ok(aHides.some((h) => h.id === b.state.selfId));

  a.socket.emit('cursor:move', { x: 1500, y: 1600 });
  await delay(120);
  assert.equal(bCursors.length, 1);

  // 2. Batch Stroke Delete (deletes own strokes atomically, protects Bob's stroke)
  const batchDeletedEvents: string[][] = [];
  b.socket.on('stroke:delete-batch', (p: { ids: string[] }) => batchDeletedEvents.push(p.ids));

  a.socket.emit('stroke:add', {
    id: 'st_a1',
    tool: 'pen',
    color: '#111827',
    opacity: 1,
    baseWidth: 5,
    groupId: 'grp_a1',
    createdAt: Date.now(),
    points: [
      { x: 100, y: 100, pressure: 0.5 },
      { x: 150, y: 100, pressure: 0.5 },
    ],
  });
  a.socket.emit('stroke:add', {
    id: 'st_a2',
    tool: 'pen',
    color: '#111827',
    opacity: 1,
    baseWidth: 5,
    groupId: 'grp_a1',
    createdAt: Date.now(),
    points: [
      { x: 160, y: 100, pressure: 0.5 },
      { x: 210, y: 100, pressure: 0.5 },
    ],
  });
  b.socket.emit('stroke:add', {
    id: 'st_b1',
    tool: 'pen',
    color: '#2563EB',
    opacity: 1,
    baseWidth: 5,
    points: [
      { x: 300, y: 300, pressure: 0.5 },
      { x: 350, y: 300, pressure: 0.5 },
    ],
  });
  await delay(120);

  // Alice attempts batch delete including Bob's stroke -> server only deletes Alice's 2 strokes
  a.socket.emit('stroke:delete-batch', { ids: ['st_a1', 'st_a2', 'st_b1'] });
  await delay(120);
  assert.equal(batchDeletedEvents.length, 1);
  assert.deepEqual(batchDeletedEvents[0].sort(), ['st_a1', 'st_a2']);

  // 3. Manual Barriers max-1 per user per room enforced on server
  const limitEvents: any[] = [];
  const bBarriers: BarrierZoneItem[] = [];
  a.socket.on('barrier:limit-reached', (p) => limitEvents.push(p));
  b.socket.on('barrier:upsert', (bar) => bBarriers.push(bar));

  a.socket.emit('barrier:upsert', {
    id: 'bar_a1',
    x: 1000,
    y: 1000,
    width: 240,
    height: 180,
  });
  await delay(100);
  assert.equal(bBarriers.length, 1);
  assert.equal(bBarriers[0].id, 'bar_a1');

  // 2nd barrier by Alice -> rejected by server
  a.socket.emit('barrier:upsert', {
    id: 'bar_a2',
    x: 1400,
    y: 1400,
    width: 240,
    height: 180,
  });
  await delay(100);
  assert.equal(limitEvents.length, 1);
  assert.equal(limitEvents[0].max, 1);
  assert.equal(limitEvents[0].rejectedId, 'bar_a2');
  assert.equal(bBarriers.length, 1);

  // Deleting 1st barrier allows creating a new barrier
  a.socket.emit('barrier:delete', 'bar_a1');
  await delay(80);
  a.socket.emit('barrier:upsert', {
    id: 'bar_a3',
    x: 1500,
    y: 1500,
    width: 220,
    height: 180,
  });
  await delay(100);
  assert.equal(bBarriers.length, 2);
  assert.equal(bBarriers[1].id, 'bar_a3');

  // 4. Empty text box auto-delete sweep on server
  const deletedTextIds: string[] = [];
  b.socket.on('text:delete', (id: string) => deletedTextIds.push(id));

  a.socket.emit('text:upsert', {
    id: 'txt_empty',
    x: 1200,
    y: 1200,
    width: 200,
    text: '   ',
    color: '#111827',
    fontSize: 22,
    fontWeight: 'bold',
    background: 'none',
  });
  a.socket.emit('text:upsert', {
    id: 'txt_keep',
    x: 1200,
    y: 1320,
    width: 200,
    text: 'Still here',
    color: '#111827',
    fontSize: 22,
    fontWeight: 'bold',
    background: 'none',
  });

  await delay(650);
  assert.ok(deletedTextIds.includes('txt_empty'), 'Expected empty text box to be auto-deleted by server');
  assert.ok(!deletedTextIds.includes('txt_keep'), 'Expected non-empty text box to be preserved');

  // Verify room snapshot on fresh joiner confirms Bob's stroke, Alice's bar_a3, and txt_keep remain
  const d = await connectAndJoin(baseUrl, roomCode, 'cli_d', 'Dana');
  sockets.push(d.socket);
  assert.deepEqual(
    d.state.snapshot.strokes.map((s: StrokeItem) => s.id),
    ['st_b1']
  );
  assert.deepEqual(
    d.state.snapshot.barriers.map((bar: BarrierZoneItem) => bar.id),
    ['bar_a3']
  );
  assert.deepEqual(
    d.state.snapshot.texts.map((txt: TextItem) => txt.id),
    ['txt_keep']
  );
});
