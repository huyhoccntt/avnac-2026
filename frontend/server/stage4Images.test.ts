import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { spawn, type ChildProcess } from 'node:child_process';
import { io as ioClient, type Socket } from 'socket.io-client';
import { AccountDatabase } from './accountDatabase.ts';
import type { BoardImageItem, ImageInteractionState } from '../src/types/board.ts';
import {
  createImageModerationRecord,
  evaluateImageModeration,
  getHeartBlueHex,
  isChibiNearImage,
  reconcileImageOnMemberJoin,
  reconcileImageOnMemberLeave,
  resolveHeartBlueTier,
  toggleImageDeleteVote,
  toggleImageHeart,
} from '../src/utils/stage4ImageLogic.ts';

// ---------- 1. Pure Unit Tests: Stage 4 State Machine & Helpers ----------

test('Stage 4 Hearts: 3-shade Anva Blue tier mapping resolves base, active, and immune shades', () => {
  assert.equal(resolveHeartBlueTier(0, false, false), 'base');
  assert.equal(getHeartBlueHex('base'), '#60A5FA');

  assert.equal(resolveHeartBlueTier(1, false, false), 'active');
  assert.equal(resolveHeartBlueTier(1, true, false), 'active');
  assert.equal(getHeartBlueHex('active'), '#2563EB');

  assert.equal(resolveHeartBlueTier(2, true, true), 'immune');
  assert.equal(resolveHeartBlueTier(2, false, true), 'immune');
  assert.equal(getHeartBlueHex('immune'), '#1D4ED8');
});

test('Stage 4 Moderation: delete votes require >=3 members, strict >70% threshold, and mutual exclusion', () => {
  const rec = createImageModerationRecord('img_1');
  const cfg = { deleteCountdownMs: 60_000 };

  // 2 members -> delete vote blocked
  const tooFew = toggleImageDeleteVote(rec, 'u1', 2, 1_000, cfg);
  assert.equal(tooFew.ok, false);
  assert.equal(tooFew.reason, 'min-members');
  assert.equal(tooFew.evaluation.state.deleteVoterIds.length, 0);

  // 3 members: u1 hearts first, then votes delete -> heart must be withdrawn (mutual exclusion)
  toggleImageHeart(rec, 'u1', 'Alice', 3, 1_100, cfg);
  assert.equal(rec.hearts.size, 1);
  const vote1 = toggleImageDeleteVote(rec, 'u1', 3, 1_200, cfg);
  assert.equal(vote1.ok, true);
  assert.equal(rec.hearts.size, 0);
  assert.deepEqual(vote1.evaluation.state.deleteVoterIds, ['u1']);
  assert.equal(vote1.evaluation.state.deleteCountdownEndsAt, null);

  // 2/3 = 66.7% <= 70% -> still no countdown
  const vote2 = toggleImageDeleteVote(rec, 'u2', 3, 1_300, cfg);
  assert.equal(vote2.ok, true);
  assert.equal(vote2.evaluation.state.deleteCountdownEndsAt, null);

  // 3/3 = 100% > 70% -> countdown starts for 60s
  const vote3 = toggleImageDeleteVote(rec, 'u3', 3, 2_000, cfg);
  assert.equal(vote3.ok, true);
  assert.equal(vote3.evaluation.countdownStarted, true);
  assert.equal(vote3.evaluation.state.deleteCountdownEndsAt, 62_000);

  // u3 withdraws vote -> drops to 2/3 <= 70% -> countdown cancels immediately
  const withdraw3 = toggleImageDeleteVote(rec, 'u3', 3, 3_000, cfg);
  assert.equal(withdraw3.ok, true);
  assert.equal(withdraw3.evaluation.countdownCancelled, true);
  assert.equal(withdraw3.evaluation.state.deleteCountdownEndsAt, null);

  // Strict > 70% check at 10 members: 7/10 = 70.0% does NOT start; 8/10 = 80% DOES start
  const rec10 = createImageModerationRecord('img_10');
  for (let i = 1; i <= 7; i += 1) {
    toggleImageDeleteVote(rec10, `u${i}`, 10, 4_000 + i, cfg);
  }
  assert.equal(rec10.deleteCountdownEndsAt, null);
  const eighth = toggleImageDeleteVote(rec10, 'u8', 10, 5_000, cfg);
  assert.equal(eighth.evaluation.countdownStarted, true);
  assert.equal(eighth.evaluation.state.deleteCountdownEndsAt, 65_000);
});

test('Stage 4 Immunity: >=50% hearts grants immunity, blocks delete votes, and cancels running countdown', () => {
  const rec = createImageModerationRecord('img_immune');
  const cfg = { deleteCountdownMs: 60_000 };

  // 4 members: 3/4 = 75% > 70% starts countdown
  toggleImageDeleteVote(rec, 'u1', 4, 1_000, cfg);
  toggleImageDeleteVote(rec, 'u2', 4, 1_100, cfg);
  const start = toggleImageDeleteVote(rec, 'u3', 4, 1_200, cfg);
  assert.equal(start.evaluation.countdownStarted, true);
  assert.equal(start.evaluation.state.deleteCountdownEndsAt, 61_200);

  // u4 hearts (1/4 = 25%, not yet immune, delete ratio still 3/4 = 75%)
  const h1 = toggleImageHeart(rec, 'u4', 'Dora', 4, 2_000, cfg);
  assert.equal(h1.state.isImmune, false);
  assert.equal(h1.state.deleteCountdownEndsAt, 61_200);

  // u3 switches from delete vote to heart (mutual exclusion -> 2/4 = 50% immune, delete drops to 2/4)
  const h2 = toggleImageHeart(rec, 'u3', 'Charlie', 4, 3_000, cfg);
  assert.equal(h2.state.isImmune, true);
  assert.equal(h2.countdownCancelled, true);
  assert.equal(h2.state.deleteCountdownEndsAt, null);
  assert.equal(rec.deleteVoters.has('u3'), false);

  // New delete vote by u4 while image is immune is blocked
  const blocked = toggleImageDeleteVote(rec, 'u4', 4, 4_000, cfg);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'immune');
});

test('Stage 4 Reconciliation: member join dilutes ratio and member leave cleans ghost votes', () => {
  const rec = createImageModerationRecord('img_rec');
  const cfg = { deleteCountdownMs: 60_000 };

  // 3/3 members vote delete -> countdown running
  toggleImageDeleteVote(rec, 'u1', 3, 1_000, cfg);
  toggleImageDeleteVote(rec, 'u2', 3, 1_000, cfg);
  toggleImageDeleteVote(rec, 'u3', 3, 1_000, cfg);
  assert.equal(rec.deleteCountdownEndsAt, 61_000);

  // 2 new members join -> 3/5 = 60% <= 70% -> countdown cancelled
  const onJoin = reconcileImageOnMemberJoin(rec, 5, 2_000, cfg);
  assert.equal(onJoin.countdownCancelled, true);
  assert.equal(onJoin.state.deleteCountdownEndsAt, null);

  // Re-trigger with 3/3 then one member leaves -> drops to 2 members (< min 3) -> ghost vote removed & cancelled
  const rec2 = createImageModerationRecord('img_rec2');
  toggleImageDeleteVote(rec2, 'u1', 3, 5_000, cfg);
  toggleImageDeleteVote(rec2, 'u2', 3, 5_000, cfg);
  toggleImageDeleteVote(rec2, 'u3', 3, 5_000, cfg);
  assert.equal(rec2.deleteCountdownEndsAt, 65_000);

  const onLeave = reconcileImageOnMemberLeave(rec2, 'u3', 2, 6_000, cfg);
  assert.equal(rec2.deleteVoters.has('u3'), false);
  assert.equal(onLeave.countdownCancelled, true);
  assert.equal(onLeave.state.deleteCountdownEndsAt, null);
  assert.equal(evaluateImageModeration(rec2, 2, 7_000, cfg).state.deleteCountdownEndsAt, null);
});

test('Stage 4 Weighted Votes: NOTRI member counts as 2 delete votes and toggles cleanly', () => {
  const rec = createImageModerationRecord('img_notri_weight');
  const cfg = { deleteCountdownMs: 60_000 };

  // 4-member room (>70% = >2.8): 1 NOTRI (2 votes -> 50%) + 1 regular (1 vote -> 75% > 70%) starts countdown
  const v1 = toggleImageDeleteVote(rec, 'u_notri', 4, 1_000, cfg, 2);
  assert.equal(v1.ok, true);
  assert.equal(v1.evaluation.state.deleteVoterIds.length, 1);
  assert.equal(v1.evaluation.state.deleteVoteCount, 2);
  assert.equal(v1.evaluation.state.deleteVoteRatio, 0.5);
  assert.equal(v1.evaluation.state.deleteCountdownEndsAt, null);

  const v2 = toggleImageDeleteVote(rec, 'u_reg', 4, 1_100, cfg, 1);
  assert.equal(v2.ok, true);
  assert.equal(v2.evaluation.state.deleteVoterIds.length, 2);
  assert.equal(v2.evaluation.state.deleteVoteCount, 3);
  assert.equal(v2.evaluation.state.deleteVoteRatio, 0.75);
  assert.equal(v2.evaluation.countdownStarted, true);
  assert.equal(v2.evaluation.state.deleteCountdownEndsAt, 61_100);

  // NOTRI withdraws vote -> drops by 2 votes (from 3 to 1 = 25%) and cancels countdown
  const withdraw = toggleImageDeleteVote(rec, 'u_notri', 4, 2_000, cfg, 2);
  assert.equal(withdraw.ok, true);
  assert.equal(withdraw.evaluation.state.deleteVoteCount, 1);
  assert.equal(withdraw.evaluation.state.deleteVoteRatio, 0.25);
  assert.equal(withdraw.evaluation.countdownCancelled, true);
  assert.equal(withdraw.evaluation.state.deleteCountdownEndsAt, null);

  // Leaving room clears departed NOTRI voter's weight
  toggleImageDeleteVote(rec, 'u_notri', 4, 3_000, cfg, 2);
  assert.equal(rec.deleteVoterWeights?.get('u_notri'), 2);
  const afterLeave = reconcileImageOnMemberLeave(rec, 'u_notri', 3, 4_000, cfg);
  assert.equal(rec.deleteVoterWeights?.has('u_notri'), false);
  assert.equal(afterLeave.state.deleteVoteCount, 1);
});

test('Stage 4 Proximity: chibi near image within 95px triggers interaction prompt', () => {
  const img = { x: 1000, y: 1000, width: 300, height: 200 };
  // Inside image
  assert.equal(isChibiNearImage(1150, 1100, img), true);
  // 80px to the left of image edge
  assert.equal(isChibiNearImage(920, 1100, img), true);
  // Exactly 95px below bottom edge
  assert.equal(isChibiNearImage(1150, 1295, img), true);
  // 120px away -> outside
  assert.equal(isChibiNearImage(1150, 1320, img), false);
});

// ---------- 2. SQLite Migration Backup & Abuse Reports Persistence Tests ----------

test('Stage 4 DB Migration: backs up existing SQLite DB before creating image_reports and enforces 1 report/user/image', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-s4-db-'));
  const dbPath = path.join(tmpDir, 'anva.sqlite');

  try {
    // Seed a pre-Stage-4 SQLite database without image_reports
    const legacyDb = new DatabaseSync(dbPath);
    legacyDb.exec(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        display_name TEXT NOT NULL,
        avatar_id TEXT NOT NULL DEFAULT 'nian',
        role TEXT NOT NULL DEFAULT 'student',
        firebase_uid TEXT UNIQUE,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE public_room_boards (
        room_id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        snapshot_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE private_room_passwords (
        room_id TEXT PRIMARY KEY,
        password_hash TEXT NOT NULL,
        created_by TEXT,
        updated_at TEXT NOT NULL
      );
    `);
    legacyDb.close();

    // Opening AccountDatabase should create a backup (.bak.*) and migrate image_reports cleanly
    const db = new AccountDatabase({ dbPath });
    const filesAfterMigration = fs.readdirSync(tmpDir);
    const backups = filesAfterMigration.filter((f) => f.startsWith('anva.sqlite.bak.'));
    assert.ok(backups.length >= 1, 'Expected automatic pre-migration SQLite backup file');
    assert.ok(db.lastBackupPath && fs.existsSync(db.lastBackupPath));

    // First report succeeds
    const r1 = db.createImageReport({
      roomId: 'PUBLIC-1',
      imageId: 'img_bad_01',
      imageAuthorId: 'u_author',
      reporterKey: 'guest:u_rep_1',
      reporterName: 'Alice',
      reason: "Spam <script>alert('xss')</script> '; DROP TABLE image_reports; --",
      imageSnapshotMeta: { name: 'bad.png', width: 240, height: 180 },
    });
    assert.equal(r1.created, true);
    assert.equal(r1.duplicate, false);
    assert.equal(r1.reportCount, 1);

    // Duplicate report by same user on same image is rejected cleanly
    const r1Dup = db.createImageReport({
      roomId: 'PUBLIC-1',
      imageId: 'img_bad_01',
      imageAuthorId: 'u_author',
      reporterKey: 'guest:u_rep_1',
      reporterName: 'Alice',
      reason: 'Second attempt',
    });
    assert.equal(r1Dup.created, false);
    assert.equal(r1Dup.duplicate, true);
    assert.equal(r1Dup.reportCount, 1);

    // Different reporter on same image succeeds -> reportCount becomes 2
    const r2 = db.createImageReport({
      roomId: 'PUBLIC-1',
      imageId: 'img_bad_01',
      imageAuthorId: 'u_author',
      reporterKey: 'acct:usr_2',
      reporterName: 'Bob',
      reason: 'Nội dung không phù hợp',
    });
    assert.equal(r2.created, true);
    assert.equal(r2.reportCount, 2);

    const listed = db.listImageReports(20);
    assert.equal(listed.length, 2);
    assert.ok(listed.some((row) => row.reporterName === 'Alice' && row.reason.includes('DROP TABLE')));
    assert.equal(db.countImageReports('PUBLIC-1', 'img_bad_01'), 2);

    db.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ---------- 3. Live Multi-Socket Integration Tests ----------

async function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
    srv.on('error', reject);
  });
}

async function waitForHealth(baseUrl: string, timeoutMs = 15_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Server did not become healthy at ${baseUrl} within ${timeoutMs}ms`);
}

function connectClient(baseUrl: string, token?: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const sock = ioClient(baseUrl, {
      transports: ['websocket'],
      auth: token ? { token } : undefined,
      forceNew: true,
    });
    const timer = setTimeout(() => {
      sock.disconnect();
      reject(new Error('Socket connection timed out'));
    }, 8_000);
    sock.once('connect', () => {
      clearTimeout(timer);
      resolve(sock);
    });
    sock.once('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function joinRoom(sock: Socket, roomId: string, name: string): Promise<{ selfId: string }> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`room:join timeout for ${name}`)), 6_000);
    sock.once('room:state', (payload: { selfId: string }) => {
      clearTimeout(timer);
      resolve(payload);
    });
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
  });
}

function emitWithAck<T>(sock: Socket, event: string, payload: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Ack timeout for ${event}`)), 5_000);
    sock.emit(event, payload, (res: T) => {
      clearTimeout(timer);
      resolve(res);
    });
  });
}

test('Stage 4 Live Server: hearts, immunity, 60s delete countdown cancellation & execution, abuse reports & admin route', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-s4-live-'));
  const dbPath = path.join(tmpDir, 'live.sqlite');
  const port = await findFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  const tokenPepper = 'stage4-test-pepper-fixed';

  // Pre-seed 1 admin & 1 regular user in SQLite so we can test GET /api/admin/image-reports auth
  const seedDb = new AccountDatabase({ dbPath, tokenPepper });
  seedDb.provisionAdmin('s4admin', 'StrongPassword123!');
  const adminReg = seedDb.loginUser({
    identifier: 's4admin',
    password: 'StrongPassword123!',
  });
  const memberReg = seedDb.registerUser({
    username: 's4member',
    email: 's4member@anva.test',
    password: 'StrongPassword123!',
    displayName: 'Member S4',
    avatarId: 'dusk',
  });
  seedDb.close();

  const child: ChildProcess = spawn('node', ['server.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      APP_DB_PATH: dbPath,
      APP_AUTH_SECRET: tokenPepper,
      ANVA_IMAGE_DELETE_COUNTDOWN_MS: '380',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const sockets: Socket[] = [];
  try {
    await waitForHealth(baseUrl);

    const roomId = 'STAGE4-LIVE-1';
    const c1 = await connectClient(baseUrl);
    const c2 = await connectClient(baseUrl);
    sockets.push(c1, c2);

    const j1 = await joinRoom(c1, roomId, 'Alice');
    await joinRoom(c2, roomId, 'Bob');

    // Add an image onto the board
    const testImg: BoardImageItem = {
      id: 'img_live_01',
      authorId: j1.selfId,
      authorName: 'Alice',
      name: 'sketch.png',
      src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      x: 2200,
      y: 2300,
      width: 240,
      height: 180,
    };
    const imgAdded = new Promise<BoardImageItem>((resolve) => c2.once('image:upsert', resolve));
    c1.emit('image:upsert', testImg);
    await imgAdded;

    // With only 2 members, delete vote MUST be rejected
    const vote2Members = await emitWithAck<{ ok: boolean; reason?: string }>(c2, 'image:vote-delete', {
      imageId: testImg.id,
    });
    assert.equal(vote2Members.ok, false);
    assert.equal(vote2Members.reason, 'min-members');

    // 3rd client joins -> now 3 members
    const c3 = await connectClient(baseUrl);
    sockets.push(c3);
    await joinRoom(c3, roomId, 'Charlie');

    // 2/3 members heart -> image becomes immune (>=50%)
    const h1 = await emitWithAck<{ ok: boolean; state?: ImageInteractionState }>(c1, 'image:heart', {
      imageId: testImg.id,
    });
    assert.equal(h1.ok, true);
    assert.equal(h1.state?.hearts.length, 1);
    assert.equal(h1.state?.isImmune, false);

    const h2 = await emitWithAck<{ ok: boolean; state?: ImageInteractionState }>(c2, 'image:heart', {
      imageId: testImg.id,
    });
    assert.equal(h2.ok, true);
    assert.equal(h2.state?.hearts.length, 2);
    assert.equal(h2.state?.isImmune, true);

    // Delete vote by c3 is blocked while immune
    const blockedVote = await emitWithAck<{ ok: boolean; reason?: string }>(c3, 'image:vote-delete', {
      imageId: testImg.id,
    });
    assert.equal(blockedVote.ok, false);
    assert.equal(blockedVote.reason, 'immune');

    // Remove c2's heart -> 1/3 = 33.3% (no longer immune)
    const unheart2 = await emitWithAck<{ ok: boolean; state?: ImageInteractionState }>(c2, 'image:heart', {
      imageId: testImg.id,
    });
    assert.equal(unheart2.state?.isImmune, false);

    // c1 (who still has a heart) votes to delete -> mutual exclusion clears c1's heart
    const v1 = await emitWithAck<{ ok: boolean; state?: ImageInteractionState }>(c1, 'image:vote-delete', {
      imageId: testImg.id,
    });
    assert.equal(v1.ok, true);
    assert.equal(v1.state?.hearts.length, 0);
    assert.equal(v1.state?.deleteVoterIds.length, 1);

    const v2 = await emitWithAck<{ ok: boolean; state?: ImageInteractionState }>(c2, 'image:vote-delete', {
      imageId: testImg.id,
    });
    assert.equal(v2.ok, true);
    assert.equal(v2.state?.deleteCountdownEndsAt, null);

    // 3rd delete vote -> 3/3 = 100% > 70% -> countdown starts!
    const v3 = await emitWithAck<{ ok: boolean; state?: ImageInteractionState }>(c3, 'image:vote-delete', {
      imageId: testImg.id,
    });
    assert.equal(v3.ok, true);
    assert.ok(v3.state?.deleteCountdownEndsAt !== null);

    // Withdraw immediately -> countdown cancels and image survives
    const cancelV3 = await emitWithAck<{ ok: boolean; state?: ImageInteractionState }>(
      c3,
      'image:vote-delete',
      { imageId: testImg.id }
    );
    assert.equal(cancelV3.ok, true);
    assert.equal(cancelV3.state?.deleteCountdownEndsAt, null);

    await new Promise((r) => setTimeout(r, 480));
    // Re-vote by c3 -> now wait for countdown expiry -> server deletes image & broadcasts image:delete
    const deletedEvent = new Promise<string>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Expected image:delete broadcast')), 2_500);
      c1.once('image:delete', (deletedId: string) => {
        clearTimeout(t);
        resolve(deletedId);
      });
    });
    const revote3 = await emitWithAck<{ ok: boolean; state?: ImageInteractionState }>(
      c3,
      'image:vote-delete',
      { imageId: testImg.id }
    );
    assert.equal(revote3.ok, true);
    assert.ok(revote3.state?.deleteCountdownEndsAt !== null);

    const deletedId = await deletedEvent;
    assert.equal(deletedId, testImg.id);

    // Add a 2nd image and test abuse reporting + SQLite persistence + admin route protection
    const reportImg: BoardImageItem = { ...testImg, id: 'img_live_report_02', name: 'flagged.png' };
    const img2Added = new Promise<BoardImageItem>((resolve) => c2.once('image:upsert', resolve));
    c1.emit('image:upsert', reportImg);
    await img2Added;

    const rep1 = await emitWithAck<{ ok: boolean; duplicate?: boolean; reportCount?: number }>(
      c2,
      'image:report',
      { imageId: reportImg.id, reason: 'Nội dung không phù hợp' }
    );
    assert.equal(rep1.ok, true);
    assert.equal(rep1.duplicate, false);
    assert.equal(rep1.reportCount, 1);

    // Duplicate report by same client is rejected
    const rep1Dup = await emitWithAck<{ ok: boolean; duplicate?: boolean; reportCount?: number }>(
      c2,
      'image:report',
      { imageId: reportImg.id, reason: 'Spam lại' }
    );
    assert.equal(rep1Dup.ok, false);
    assert.equal(rep1Dup.duplicate, true);
    assert.equal(rep1Dup.reportCount, 1);

    // Verify GET /api/admin/image-reports auth enforcement
    const unauthRes = await fetch(`${baseUrl}/api/admin/image-reports`);
    assert.equal(unauthRes.status, 401);

    const memberRes = await fetch(`${baseUrl}/api/admin/image-reports`, {
      headers: { Authorization: `Bearer ${memberReg.token}` },
    });
    assert.equal(memberRes.status, 403);

    const adminRes = await fetch(`${baseUrl}/api/admin/image-reports`, {
      headers: { Authorization: `Bearer ${adminReg.token}` },
    });
    assert.equal(adminRes.status, 200);
    const adminBody = (await adminRes.json()) as {
      reports: Array<{ roomId: string; imageId: string; reason: string; reporterName: string }>;
    };
    assert.equal(adminBody.reports.length, 1);
    assert.equal(adminBody.reports[0].imageId, reportImg.id);
    assert.equal(adminBody.reports[0].reason, 'Nội dung không phù hợp');
    assert.equal(adminBody.reports[0].reporterName, 'Bob');
  } finally {
    for (const s of sockets) s.disconnect();
    child.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 200));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
