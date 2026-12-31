import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readdirSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { io, type Socket } from 'socket.io-client';
import { AccountDatabase } from './accountDatabase.ts';

const event = <T>(socket: Socket, name: string) => new Promise<T>((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`Timed out: ${name}`)), 5000);
  socket.once(name, (value: T) => { clearTimeout(timer); resolve(value); });
});

test('room succession and confirmed moderation use server identities', { timeout: 25000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'anva-room-test-'));
  const dbPath = join(dir, 'test.db');
  const pepper = randomBytes(32).toString('hex');
  const password = randomBytes(20).toString('hex');
  const db = new AccountDatabase({ dbPath, tokenPepper: pepper });
  db.provisionAdmin('test_operator', password);
  const admin = db.loginUser({ identifier: 'test_operator', password });
  assert.equal(admin.user.isAdmin, true);
  const ordinary = db.registerUser({ username: 'test_member', email: 'member@example.test', password });
  assert.equal(ordinary.user.isAdmin, false);
  assert.throws(() => db.provisionAdmin('test_member', password));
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
        if (String(data).includes('server listening')) { clearTimeout(timer); resolve(); }
      });
      child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`Server exited: ${code}`)); });
    });
    const enter = async (token?: string) => {
      const socket = io(`http://127.0.0.1:${port}`, { auth: { token }, transports: ['websocket'], forceNew: true });
      sockets.push(socket);
      await event(socket, 'connect');
      const state = event<{ selfId: string; snapshot: { hostId: string; shapes: Array<{ id: string; authorId: string }> } }>(socket, 'room:state');
      socket.emit('room:join', { roomId: 'TEST', clientId: 'ignored', user: { name: 'Member', role: 'teacher', isAdmin: true, x: 100, y: 100, facing: 'right' } });
      return { socket, state: await state };
    };
    // Private room creator (first) stays host when second joins
    const first = await enter(ordinary.token);
    assert.equal(first.state.selfId, ordinary.user.id);
    assert.equal(first.state.snapshot.hostId, first.state.selfId);
    const second = await enter();
    assert.equal(second.state.snapshot.hostId, first.state.selfId);
    const added = event<{ id: string; authorId: string }>(first.socket, 'shape:upsert');
    second.socket.emit('shape:upsert', { id: 'shape1', kind: 'rect', x: 100, y: 100, width: 80, height: 80, color: '#000000' });
    assert.equal((await added).authorId, second.state.selfId);
    const authorize = (socket: Socket, confirmed: boolean) => new Promise<boolean>((resolve) =>
      socket.emit('board:authorize-edit', { kind: 'shape', id: 'shape1', confirmed }, resolve));
    // Unconfirmed delete by host is ignored; confirmed authorization lets private room host edit
    first.socket.emit('shape:delete', 'shape1');
    assert.equal(await authorize(first.socket, false), false);
    assert.equal(await authorize(first.socket, true), true);
    const changed = event<{ authorId: string; x: number }>(second.socket, 'shape:upsert');
    first.socket.emit('shape:upsert', { id: 'shape1', kind: 'rect', x: 120, y: 100, width: 80, height: 80, color: '#000000' });
    const update = await changed;
    assert.equal(update.authorId, second.state.selfId);
    assert.equal(update.x, 120);
    const strokeAdded = event<{ id: string }>(first.socket, 'stroke:add');
    const points = [{ x: 200, y: 200, pressure: 0.5, timestamp: 0 }];
    second.socket.emit('stroke:add', { id: 'stroke1', tool: 'pen', color: '#000000', baseWidth: 5, opacity: 1, isPenInput: false, points });
    assert.equal((await strokeAdded).id, 'stroke1');
    const strokeGrant = await new Promise<boolean>((resolve) => first.socket.emit('board:authorize-edit', { kind: 'stroke', id: 'stroke1', confirmed: true }, resolve));
    assert.equal(strokeGrant, true);
    const strokeMoved = event<{ authorId: string; points: typeof points }>(second.socket, 'stroke:update');
    first.socket.emit('stroke:update', { id: 'stroke1', points: [{ ...points[0], x: 220 }] });
    const moved = await strokeMoved;
    assert.equal(moved.authorId, second.state.selfId);
    assert.equal(moved.points[0].x, 220);
    // Verified Admin can directly delete objects without being room host
    const operator = await enter(admin.token);
    const removed = event<string>(second.socket, 'shape:delete');
    operator.socket.emit('shape:delete', 'shape1');
    assert.equal(await removed, 'shape1');
    // When private room creator (first) leaves, host cleanly transfers to next earliest member (second)
    const succession = event<{ hostId: string }>(second.socket, 'user:left');
    first.socket.disconnect();
    assert.equal((await succession).hostId, second.state.selfId);
  } finally {
    for (const socket of sockets) socket.disconnect();
    if (child.exitCode === null) { child.kill(); await once(child, 'exit'); }
    for (const name of readdirSync(dir)) unlinkSync(join(dir, name));
    rmdirSync(dir);
  }
});
