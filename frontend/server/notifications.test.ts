import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import express from 'express';
import { AccountDatabase } from './accountDatabase.ts';
import { createAccountApiRouter } from './accountAuthRoutes.ts';
import { createInbox } from '../src/utils/notifications.ts';
import { INBOX_LIMIT } from '../src/types/notification.ts';

test('announcement requires an administrator, an explicit audience and non-empty text', async t => {
  const db = new AccountDatabase({ dbPath: ':memory:' });
  t.after(() => db.close());
  db.provisionAdmin('manager', 'LongPassword1!');
  const admin = db.loginUser({ identifier: 'manager', password: 'LongPassword1!' });
  const register = (username: string) => db.registerUser({
    username, email: username + '@example.com', displayName: username, password: 'LongPassword1!',
  });
  const alice = register('alice');
  const bob = register('bob');
  const app = express();
  app.use('/api', createAccountApiRouter(db));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); });
  const addr = server.address();
  assert(addr && typeof addr !== 'string');
  const post = async (token: string, body: object, route = '/notifications') => {
    const response = await fetch('http://127.0.0.1:' + addr.port + '/api' + route, {
      method: 'POST', body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    });
    return response.status;
  };
  const message = 'Cập nhật hệ thống';
  assert.equal(await post('', { message, audience: 'all' }), 401);
  assert.equal(await post(alice.token, { message, audience: 'all' }), 403);
  assert.equal(await post(admin.token, { message }), 400);
  assert.equal(await post(admin.token, { message, recipientId: 'not-a-user' }), 400);
  assert.equal(await post(admin.token, { message, audience: 'all', recipientId: bob.user.id }), 400);
  assert.equal(await post(admin.token, { message: ' ', audience: 'all' }), 400);
  assert.equal(await post(admin.token, { message, audience: 'all' }), 204);
  assert.equal(await post(admin.token, { message: 'Riêng', recipientId: bob.user.id }), 204);
  assert.equal(await post(alice.token, { action: 'request' }, '/friends/' + bob.user.id), 200);
  assert.deepEqual(db.notificationHistory(null).map(n => n.message), [message]);
  assert.deepEqual(db.notificationHistory(alice.user.id).map(n => n.message), [message]);
  assert.deepEqual(db.notificationHistory(bob.user.id).map(n => n.message), ['alice đã gửi lời mời kết bạn.', 'Riêng', message]);
  assert.equal(await post(bob.token, { action: 'accept' }, '/friends/' + alice.user.id), 200);
  assert.equal(db.notificationHistory(alice.user.id)[0].kind, 'friends');
});

test('history is bounded, ignores duplicates on reconnect and never mixes accounts', t => {
  const db = new AccountDatabase({ dbPath: ':memory:' });
  t.after(() => db.close());
  for (let i = 0; i <= INBOX_LIMIT; i++) db.addNotification(null, 'system', 'Message ' + i);
  const items = db.notificationHistory(null);
  assert.equal(items.length, INBOX_LIMIT);
  assert.equal(items[0].message, 'Message ' + INBOX_LIMIT);
  const inbox = createInbox('alice');
  assert.equal(inbox.receive({ recipientId: 'bob', items, live: true }), undefined);
  assert.equal(inbox.snapshot().length, 0);
  assert.equal(inbox.receive({ recipientId: 'alice', items, live: false }), undefined);
  inbox.markRead(items[0].id);
  assert.equal(inbox.receive({ recipientId: null, items, live: true }), undefined);
  assert.equal(inbox.snapshot().filter(n => n.read).length, 1);
  inbox.markRead();
  const fresh = db.addNotification(null, 'system', 'Live');
  assert.equal(inbox.receive({ recipientId: null, items: [fresh], live: true }), 'Live');
  assert.equal(inbox.snapshot().length, INBOX_LIMIT);
  assert.equal(inbox.snapshot().filter(n => !n.read).length, 1);
});
