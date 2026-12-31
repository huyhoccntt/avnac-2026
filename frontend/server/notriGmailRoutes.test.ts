import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import express from 'express';
import { AccountDatabase } from './accountDatabase.ts';
import { createAccountApiRouter } from './accountAuthRoutes.ts';
import { NotriGmailReceiptService } from './notriGmailReceipts.ts';

const env: NodeJS.ProcessEnv = {
  GMAIL_OAUTH_CLIENT_ID: 'test-client.apps.googleusercontent.com',
  GMAIL_OAUTH_CLIENT_SECRET: 'test-client-secret',
  GMAIL_OAUTH_REDIRECT_URI: 'https://anva.example/api/admin/notri/gmail/callback',
  GMAIL_EXPECTED_USER: 'gmail-owner@example.test',
  GMAIL_TOKEN_ENCRYPTION_KEY: 'b'.repeat(64),
};

test('Gmail OAuth is admin-only, verifies the mailbox, and disconnect clears the stored token', async t => {
  const db = new AccountDatabase({ dbPath: ':memory:' });
  t.after(() => db.close());
  const customer = db.registerUser({ username: 'gmailcustomer', email: 'customer@example.com',
    password: 'LongPassword!123', displayName: 'Customer' });
  db.provisionAdmin('gmailowner', 'LongPassword!123');
  const admin = db.loginUser({ identifier: 'gmailowner', password: 'LongPassword!123' });
  const notices: string[] = [];
  const fetcher: typeof fetch = async (input) => {
    if (String(input).includes('oauth2.googleapis.com/token')) {
      return new Response(JSON.stringify({ access_token: 'access-token-for-test', refresh_token: 'refresh-token-for-test-length-123' }), { status: 200 });
    }
    return new Response(JSON.stringify({ emailAddress: 'gmail-owner@example.test' }), { status: 200 });
  };
  const gmail = new NotriGmailReceiptService(db, (_recipient, _kind, message) => notices.push(message), env, fetcher);
  const app = express();
  app.use('/api', createAccountApiRouter(db, undefined, undefined,
    (_recipient, _kind, message) => notices.push(message), gmail));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => { server.close(); });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = `http://127.0.0.1:${address.port}`;
  const get = (path: string, token = '') => fetch(origin + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const post = (path: string, token: string) => fetch(origin + path, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}' });

  assert.equal((await get('/api/admin/notri/gmail/connect')).status, 401);
  assert.equal((await get('/api/admin/notri/gmail/connect', customer.token)).status, 403);
  const connect = await get('/api/admin/notri/gmail/connect', admin.token);
  assert.equal(connect.status, 200);
  const { url } = await connect.json() as { url: string };
  const state = new URL(url).searchParams.get('state');
  assert.ok(state);
  assert.equal(new URL(url).searchParams.get('scope'), 'https://www.googleapis.com/auth/gmail.readonly');

  const callback = await get(`/api/admin/notri/gmail/callback?state=${encodeURIComponent(state)}&code=valid-test-code`);
  assert.equal(callback.status, 200);
  assert.match(await callback.text(), /Đã kết nối Gmail/);
  const connection = db.notriGmail.connection();
  assert.equal(connection?.email, 'gmail-owner@example.test');
  assert.notEqual(connection?.refreshTokenCiphertext, 'refresh-token-for-test-length-123');
  assert.equal(notices.length, 1);

  const overview = await get('/api/admin/notri', admin.token);
  assert.equal(overview.status, 200);
  assert.equal((await overview.json() as { gmail: { connected: boolean } }).gmail.connected, true);
  assert.equal((await post('/api/admin/notri/gmail/disconnect', customer.token)).status, 403);
  assert.equal((await post('/api/admin/notri/gmail/disconnect', admin.token)).status, 200);
  assert.equal(db.notriGmail.connection(), null);
});
