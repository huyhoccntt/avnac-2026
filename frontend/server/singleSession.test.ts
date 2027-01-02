import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { io as ioClient, type Socket } from 'socket.io-client';
import { AccountDatabase } from './accountDatabase.ts';
import {
  normalizeClientDeviceId,
  resolveGuestDeviceUserId,
} from './singleSession.ts';

function waitEvent<T>(socket: Socket, event: string, timeoutMs = 6000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timeout waiting for socket event "${event}"`)),
      timeoutMs
    );
    socket.once(event, (data: T) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

test('singleSession helpers validate deviceId and derive stable guest IDs', () => {
  assert.equal(normalizeClientDeviceId('dev_abc123456789'), 'dev_abc123456789');
  assert.equal(normalizeClientDeviceId('  dev_valid_id_01  '), 'dev_valid_id_01');
  assert.equal(normalizeClientDeviceId('bad'), null);
  assert.equal(normalizeClientDeviceId('dev_../evil'), null);
  assert.equal(normalizeClientDeviceId(undefined), null);

  assert.equal(resolveGuestDeviceUserId(null, '1.2.3.4', 'salt'), null);
  const g1 = resolveGuestDeviceUserId('dev_abc123456789', '1.2.3.4', 'salt');
  const g2 = resolveGuestDeviceUserId('dev_abc123456789', '1.2.3.4', 'salt');
  const gOtherDevice = resolveGuestDeviceUserId('dev_xyz987654321', '1.2.3.4', 'salt');
  const gOtherIp = resolveGuestDeviceUserId('dev_abc123456789', '5.6.7.8', 'salt');

  assert.ok(g1 && g1.startsWith('guest_'));
  assert.equal(g1, g2);
  assert.notEqual(g1, gOtherDevice);
  assert.notEqual(g1, gOtherIp);
});

test(
  'live server keeps strictly 1 character across duplicate guest/account tabs while allowing different guests on same IP',
  { timeout: 25000 },
  async () => {
    const probe = net.createServer().listen(0, '127.0.0.1');
    await once(probe, 'listening');
    const pAddr = probe.address();
    assert.ok(pAddr && typeof pAddr !== 'string');
    const port = pAddr.port;
    await new Promise<void>((resolve) => probe.close(() => resolve()));

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-single-session-'));
    const dbPath = path.join(tmpDir, 'single-session.db');
    const pepper = 'test-pepper-single-session-0123456789';
    const seedDb = new AccountDatabase({ dbPath, tokenPepper: pepper });
    const acct = seedDb.registerUser({
      username: 'singletester',
      email: 'singletester@example.com',
      password: 'Password123!',
      displayName: 'Single Tester',
    });
    seedDb.close();

    const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
      env: {
        ...process.env,
        NODE_ENV: 'production',
        PORT: String(port),
        HOST: '127.0.0.1',
        APP_DB_PATH: dbPath,
        APP_AUTH_SECRET: pepper,
        ANVA_MAX_SOCKETS_PER_IP: '10',
        ANVA_MAX_SOCKETS_PER_USER: '4',
        ANVA_MAX_JOINS_PER_WINDOW: '30',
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

      const makeSocket = async (token?: string) => {
        const s = ioClient(baseUrl, {
          auth: token ? { token } : undefined,
          transports: ['websocket'],
          forceNew: true,
          reconnection: false,
          extraHeaders: { Origin: baseUrl },
        });
        sockets.push(s);
        await waitEvent(s, 'connect');
        return s;
      };

      const joinPayload = (roomId: string, name: string, deviceId?: string) => ({
        roomId,
        deviceId,
        user: {
          name,
          role: 'student',
          avatarId: 'nian',
          x: 2420,
          y: 2560,
          facing: 'right',
          isMoving: false,
          isFollowingTeacher: false,
          isMicOn: false,
          audioLevel: 0,
          cursorX: null,
          cursorY: null,
          color: '#2563EB',
        },
      });

      // 1) Two guest tabs with SAME deviceId in ANVA-PUBLIC -> Tab 1 superseded, strictly 1 user
      const guestDev1 = 'dev_sameguest_tab12345';
      const gTab1 = await makeSocket();
      const gState1P = waitEvent<{ selfId: string; snapshot: { users: Array<{ id: string }> } }>(
        gTab1,
        'room:state'
      );
      gTab1.emit('room:join', joinPayload('ANVA-PUBLIC', 'GuestOne', guestDev1));
      const gState1 = await gState1P;
      assert.equal(gState1.snapshot.users.length, 1);

      const gTab2 = await makeSocket();
      const g1ReplacedP = waitEvent<{ reason?: string }>(gTab1, 'server:session-replaced');
      const gState2P = waitEvent<{ selfId: string; snapshot: { users: Array<{ id: string }> } }>(
        gTab2,
        'room:state'
      );
      gTab2.emit('room:join', joinPayload('ANVA-PUBLIC', 'GuestOne', guestDev1));
      const [g1Replaced, gState2] = await Promise.all([g1ReplacedP, gState2P]);
      assert.equal(g1Replaced.reason, 'session_replaced');
      assert.equal(gState2.selfId, gState1.selfId);
      assert.equal(gState2.snapshot.users.length, 1);

      // 2) Guest Tab 3 with SAME deviceId enters ANVA-STUDY -> Tab 2 replaced & ANVA-PUBLIC drops to 0
      const gTab3 = await makeSocket();
      const g2ReplacedP = waitEvent<{ reason?: string }>(gTab2, 'server:session-replaced');
      const gState3P = waitEvent<{ selfId: string; snapshot: { users: Array<{ id: string }> } }>(
        gTab3,
        'room:state'
      );
      gTab3.emit('room:join', joinPayload('ANVA-STUDY', 'GuestOne', guestDev1));
      const [g2Replaced, gState3] = await Promise.all([g2ReplacedP, gState3P]);
      assert.equal(g2Replaced.reason, 'session_replaced');
      assert.equal(gState3.snapshot.users.length, 1);

      const pubStatusRes = await fetch(`${baseUrl}/api/rooms/public-status`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
      });
      const pubStatus = (await pubStatusRes.json()) as {
        rooms: Array<{ roomId: string; userCount: number }>;
      };
      const pubRoom = pubStatus.rooms.find((r) => r.roomId === 'ANVA-PUBLIC');
      const studyRoom = pubStatus.rooms.find((r) => r.roomId === 'ANVA-STUDY');
      assert.equal(pubRoom?.userCount, 0);
      assert.equal(studyRoom?.userCount, 1);

      // 3) Two DIFFERENT guests on SAME IP with DIFFERENT deviceIds stay connected together
      const gOther = await makeSocket();
      const gOtherStateP = waitEvent<{ selfId: string; snapshot: { users: Array<{ id: string }> } }>(
        gOther,
        'room:state'
      );
      gOther.emit('room:join', joinPayload('ANVA-STUDY', 'GuestTwo', 'dev_otherguest_67890'));
      const gOtherState = await gOtherStateP;
      assert.notEqual(gOtherState.selfId, gState3.selfId);
      assert.equal(gOtherState.snapshot.users.length, 2);

      // 4) Two sockets for the SAME logged-in account (no deviceId) -> old tab replaced, strictly 1 account user
      const aTab1 = await makeSocket(acct.token);
      const aState1P = waitEvent<{ selfId: string; snapshot: { users: Array<{ id: string }> } }>(
        aTab1,
        'room:state'
      );
      aTab1.emit('room:join', joinPayload('ANVA-PUBLIC', 'Single Tester'));
      const aState1 = await aState1P;
      assert.equal(aState1.selfId, acct.user.id);
      assert.equal(aState1.snapshot.users.length, 1);

      const aTab2 = await makeSocket(acct.token);
      const a1ReplacedP = waitEvent<{ reason?: string }>(aTab1, 'server:session-replaced');
      const aState2P = waitEvent<{ selfId: string; snapshot: { users: Array<{ id: string }> } }>(
        aTab2,
        'room:state'
      );
      aTab2.emit('room:join', joinPayload('ANVA-PUBLIC', 'Single Tester'));
      const [a1Replaced, aState2] = await Promise.all([a1ReplacedP, aState2P]);
      assert.equal(a1Replaced.reason, 'session_replaced');
      assert.equal(aState2.selfId, acct.user.id);
      assert.equal(aState2.snapshot.users.length, 1);
    } finally {
      for (const s of sockets) s.disconnect();
      if (child.exitCode === null) {
        child.kill();
        await once(child, 'exit');
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
);
