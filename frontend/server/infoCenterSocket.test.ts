import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { io, type Socket } from 'socket.io-client';
import type { InfoCenterNotice, RoomSnapshot } from '../src/types/board.ts';
import { AccountDatabase } from './accountDatabase.ts';

const nextEvent = <T>(socket: Socket, name: string) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${name}`)), 5000);
    socket.once(name, (value: T) => {
      clearTimeout(timer);
      resolve(value);
    });
  });

test(
  'Live Server: Admin & Private Room Host can edit INFO CENTER billboard; regular members are blocked',
  { timeout: 25000 },
  async () => {
    const dir = mkdtempSync(join(tmpdir(), 'anva-infocenter-test-'));
    const dbPath = join(dir, 'test.db');
    const pepper = randomBytes(32).toString('hex');
    const password = randomBytes(20).toString('hex');
    const db = new AccountDatabase({ dbPath, tokenPepper: pepper });
    db.provisionAdmin('ic_admin', password);
    const admin = db.loginUser({ identifier: 'ic_admin', password });
    const member = db.registerUser({
      username: 'ic_member',
      email: 'ic_member@example.test',
      password,
    });
    db.close();

    const probe = createServer().listen(0, '127.0.0.1');
    await once(probe, 'listening');
    const address = probe.address();
    assert.ok(address && typeof address !== 'string');
    const port = address.port;
    await new Promise<void>((resolve) => probe.close(() => resolve()));

    const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
      env: {
        ...process.env,
        NODE_ENV: 'production',
        PORT: String(port),
        APP_DB_PATH: dbPath,
        APP_AUTH_SECRET: pepper,
        ANVA_DISABLE_PRIVATE_ROOM_CAPTCHA: 'true',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const sockets: Socket[] = [];
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Server startup timed out')), 10000);
        child.stdout.on('data', (data) => {
          if (String(data).includes('server listening')) {
            clearTimeout(timer);
            resolve();
          }
        });
        child.once('exit', (code) => {
          clearTimeout(timer);
          reject(new Error(`Server exited early with code ${code}`));
        });
      });

      const join = async (roomId: string, name: string, token?: string) => {
        const socket = io(`http://127.0.0.1:${port}`, {
          auth: { token },
          transports: ['websocket'],
          forceNew: true,
        });
        sockets.push(socket);
        await nextEvent(socket, 'connect');
        const statePromise = nextEvent<{ selfId: string; snapshot: RoomSnapshot }>(
          socket,
          'room:state'
        );
        socket.emit('room:join', {
          roomId,
          user: { name, role: 'student', avatarId: 'nian', x: 2500, y: 2500, facing: 'left' },
        });
        return { socket, state: await statePromise };
      };

      // 1) PUBLIC ROOM: Regular member MUST be rejected; verified Admin CAN edit and broadcast live
      const pubMember = await join('ANVA-PUBLIC', 'Regular Member', member.token);
      const pubAdmin = await join('ANVA-PUBLIC', 'Site Admin', admin.token);

      const errPromise = nextEvent<{ error: string }>(pubMember.socket, 'info-center:error');
      pubMember.socket.emit('info-center:update', {
        layout: 'banner',
        stationLabel: 'HACKED',
        leftTitle: 'Unauthorized',
      });
      const denied = await errPromise;
      assert.ok(denied.error.includes('Admin'));

      const memberReceived = nextEvent<InfoCenterNotice | null>(
        pubMember.socket,
        'info-center:updated'
      );
      pubAdmin.socket.emit('info-center:update', {
        layout: 'banner',
        stationLabel: 'THÔNG BÁO CHUNG',
        leftTitle: 'Chào mừng tới ANCAV 2026',
        leftBody: 'Mọi người học tập vui vẻ nhé!',
        tickerItems: ['Sự kiện vẽ cuối tuần bắt đầu lúc 20:00.'],
      });
      const syncedPublic = await memberReceived;
      assert.equal(syncedPublic?.layout, 'banner');
      assert.equal(syncedPublic?.stationLabel, 'THÔNG BÁO CHUNG');
      assert.equal(syncedPublic?.leftTitle, 'Chào mừng tới ANCAV 2026');
      assert.deepEqual(syncedPublic?.tickerItems, ['Sự kiện vẽ cuối tuần bắt đầu lúc 20:00.']);
      assert.equal(syncedPublic?.updatedByName, 'Site Admin');

      // Late joiner to ANVA-PUBLIC immediately receives the updated Info Center in room:state
      const latePublic = await join('ANVA-PUBLIC', 'Late Joiner');
      assert.equal(latePublic.state.snapshot.infoCenter?.stationLabel, 'THÔNG BÁO CHUNG');

      // 2) PRIVATE ROOM: Room Host (creator) CAN edit & reset; guest in same room MUST be blocked
      const privHost = await join('PRIV-INFO1', 'Host Teacher', member.token);
      const privGuest = await join('PRIV-INFO1', 'Guest Student');
      assert.equal(privHost.state.snapshot.hostId, privHost.state.selfId);

      const guestErr = nextEvent<{ error: string }>(privGuest.socket, 'info-center:error');
      privGuest.socket.emit('info-center:update', {
        layout: 'two-column',
        leftTitle: 'Guest override attempt',
      });
      await guestErr;

      const guestReceived = nextEvent<InfoCenterNotice | null>(
        privGuest.socket,
        'info-center:updated'
      );
      privHost.socket.emit('info-center:update', {
        layout: 'two-column',
        stationLabel: 'LỚP TOÁN 12A',
        leftTitle: 'Bài tập',
        leftBody: 'Giải câu 1-5 trang 42.',
        rightTitle: 'Nội quy',
        rightBody: 'Giơ tay bằng Emoji khi muốn hỏi.',
      });
      const hostNotice = await guestReceived;
      assert.equal(hostNotice?.stationLabel, 'LỚP TOÁN 12A');
      assert.equal(hostNotice?.leftTitle, 'Bài tập');
      assert.equal(hostNotice?.rightTitle, 'Nội quy');

      // Host resets back to default (null)
      const resetReceived = nextEvent<InfoCenterNotice | null>(
        privGuest.socket,
        'info-center:updated'
      );
      privHost.socket.emit('info-center:update', null);
      assert.equal(await resetReceived, null);
    } finally {
      for (const s of sockets) s.disconnect();
      child.kill('SIGTERM');
      await once(child, 'exit').catch(() => {});
      rmSync(dir, { recursive: true, force: true });
    }
  }
);
