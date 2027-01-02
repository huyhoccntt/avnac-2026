import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import express from 'express';
import { AccountDatabase } from './accountDatabase.ts';
import { createAccountApiRouter } from './accountAuthRoutes.ts';
import { encryptGmailRefreshToken, NotriGmailReceiptService } from './notriGmailReceipts.ts';
import { bankConfig } from './notriPayments.ts';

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

test('order status check and admin manual poll trigger Gmail receipt auto-approval', async t => {
  const prevEnv = {
    NOTRI_PAYMENTS_ENABLED: process.env.NOTRI_PAYMENTS_ENABLED,
    NOTRI_BANK_BIN: process.env.NOTRI_BANK_BIN,
    NOTRI_ACCOUNT_NUMBER: process.env.NOTRI_ACCOUNT_NUMBER,
    NOTRI_ACCOUNT_NAME: process.env.NOTRI_ACCOUNT_NAME,
    NOTRI_CREDIT_SECRET: process.env.NOTRI_CREDIT_SECRET,
  };
  const routeEnv: NodeJS.ProcessEnv = {
    ...env,
    NOTRI_PAYMENTS_ENABLED: 'true',
    NOTRI_BANK_BIN: '970436',
    NOTRI_ACCOUNT_NUMBER: '0123456789',
    NOTRI_ACCOUNT_NAME: 'TEST ACCOUNT',
    NOTRI_CREDIT_SECRET: 'a'.repeat(64),
    GMAIL_AUTO_APPROVE: 'true',
  };
  process.env.NOTRI_PAYMENTS_ENABLED = routeEnv.NOTRI_PAYMENTS_ENABLED;
  process.env.NOTRI_BANK_BIN = routeEnv.NOTRI_BANK_BIN;
  process.env.NOTRI_ACCOUNT_NUMBER = routeEnv.NOTRI_ACCOUNT_NUMBER;
  process.env.NOTRI_ACCOUNT_NAME = routeEnv.NOTRI_ACCOUNT_NAME;
  process.env.NOTRI_CREDIT_SECRET = routeEnv.NOTRI_CREDIT_SECRET;
  t.after(() => {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  const db = new AccountDatabase({ dbPath: ':memory:' });
  t.after(() => db.close());
  const customer = db.registerUser({ username: 'qrbuyer', email: 'qrbuyer@example.com',
    password: 'LongPassword!123', displayName: 'QR Buyer' });
  db.provisionAdmin('qradmin', 'LongPassword!123');
  const admin = db.loginUser({ identifier: 'qradmin', password: 'LongPassword!123' });
  const bank = bankConfig(routeEnv)!;
  const order = db.notriPayments.create(customer.user.id, bank, Date.now() - 5_000)!;
  const key = Buffer.from(routeEnv.GMAIL_TOKEN_ENCRYPTION_KEY!, 'hex');
  const encrypted = encryptGmailRefreshToken('refresh-token-for-route-poll-test-123', key);
  db.notriGmail.saveConnection({
    email: 'gmail-owner@example.test',
    refreshTokenCiphertext: encrypted.ciphertext,
    refreshTokenIv: encrypted.iv,
    refreshTokenTag: encrypted.tag,
    connectedAt: Date.now() - 10_000,
  });

  let emitReceipt = false;
  const fetcher: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes('oauth2.googleapis.com/token')) {
      return new Response(JSON.stringify({ access_token: 'access-token', expires_in: 3600 }), { status: 200 });
    }
    if (url.includes('/messages?')) {
      return new Response(JSON.stringify({ messages: emitReceipt ? [{ id: 'route-mail-1' }] : [] }), { status: 200 });
    }
    return new Response(JSON.stringify({
      id: 'route-mail-1',
      internalDate: String(Date.now()),
      payload: {
        headers: [
          { name: 'From', value: 'vcbdigibank@info.vietcombank.com.vn' },
          { name: 'Subject', value: 'Biến động số dư' },
          { name: 'Authentication-Results', value: 'mx.google.com; dkim=pass; spf=pass' },
        ],
        body: {
          data: Buffer.from(`Tài khoản ghi có: ${bank.accountNumber}\nSố tiền ghi có: +19,000 VND\nNội dung: ${order.code}`).toString('base64url'),
          mimeType: 'text/plain',
        },
      },
    }), { status: 200 });
  };

  const paidIds: string[] = [];
  const gmail = new NotriGmailReceiptService(db, () => {}, routeEnv, fetcher, user => paidIds.push(user.id));
  const app = express();
  app.use('/api', createAccountApiRouter(db, undefined, undefined, () => {}, gmail));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => { server.close(); });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = `http://127.0.0.1:${address.port}`;

  const deniedPoll = await fetch(`${origin}/api/admin/notri/gmail/poll`, {
    method: 'POST', headers: { Authorization: `Bearer ${customer.token}`, 'Content-Type': 'application/json' }, body: '{}',
  });
  assert.equal(deniedPoll.status, 403);

  const adminPoll = await fetch(`${origin}/api/admin/notri/gmail/poll`, {
    method: 'POST', headers: { Authorization: `Bearer ${admin.token}`, 'Content-Type': 'application/json' }, body: '{}',
  });
  assert.equal(adminPoll.status, 200);
  const pollBody = await adminPoll.json() as { ok: boolean; scanned: number; gmail: { autoApprove: boolean } };
  assert.equal(pollBody.ok, true);
  assert.equal(pollBody.scanned, 0);
  assert.equal(pollBody.gmail.autoApprove, true);

  // Simulate email arriving, wait past the 5s throttle window by resetting lastPollAt via fresh service? Wait: test directly calls check=1 after setting lastPollAt=0
  emitReceipt = true;
  (gmail as unknown as { lastPollAt: number }).lastPollAt = 0;
  const orderRes = await fetch(`${origin}/api/notri/orders/${encodeURIComponent(order.code)}?check=1`, {
    headers: { Authorization: `Bearer ${customer.token}` },
  });
  assert.equal(orderRes.status, 200);
  const orderBody = await orderRes.json() as { status: string };
  assert.equal(orderBody.status, 'paid');
  assert.deepEqual(paidIds, [customer.user.id]);
});

test('Gmail OAuth callback reports actionable HTML-escaped diagnostics on API 403 or mailbox mismatch', async t => {
  const db = new AccountDatabase({ dbPath: ':memory:' });
  t.after(() => db.close());
  db.provisionAdmin('diagadmin', 'LongPassword!123');
  const admin = db.loginUser({ identifier: 'diagadmin', password: 'LongPassword!123' });

  let profileStatus = 403;
  let profileEmail = 'wrong<script>@example.test';
  const fetcher: typeof fetch = async (input) => {
    if (String(input).includes('oauth2.googleapis.com/token')) {
      return new Response(JSON.stringify({ access_token: 'access-token-for-test', refresh_token: 'refresh-token-for-test-length-123' }), { status: 200 });
    }
    return new Response(JSON.stringify({ emailAddress: profileEmail }), { status: profileStatus });
  };
  const gmail = new NotriGmailReceiptService(db, () => {}, env, fetcher);
  const app = express();
  app.use('/api', createAccountApiRouter(db, undefined, undefined, () => {}, gmail));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => { server.close(); });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = `http://127.0.0.1:${address.port}`;

  const connect1 = await fetch(`${origin}/api/admin/notri/gmail/connect`, {
    headers: { Authorization: `Bearer ${admin.token}` },
  });
  const url1 = new URL(((await connect1.json()) as { url: string }).url);
  assert.equal(url1.searchParams.get('prompt'), 'select_account consent');
  const state1 = url1.searchParams.get('state')!;
  const cb1 = await fetch(`${origin}/api/admin/notri/gmail/callback?state=${encodeURIComponent(state1)}&code=valid-test-code`);
  assert.equal(cb1.status, 400);
  const html1 = await cb1.text();
  assert.match(html1, /HTTP 403/);
  assert.match(html1, /Gmail API/);

  profileStatus = 200;
  const connect2 = await fetch(`${origin}/api/admin/notri/gmail/connect`, {
    headers: { Authorization: `Bearer ${admin.token}` },
  });
  const state2 = new URL(((await connect2.json()) as { url: string }).url).searchParams.get('state')!;
  const cb2 = await fetch(`${origin}/api/admin/notri/gmail/callback?state=${encodeURIComponent(state2)}&code=valid-test-code`);
  assert.equal(cb2.status, 400);
  const html2 = await cb2.text();
  assert.match(html2, /GMAIL_EXPECTED_USER/);
  assert.ok(!html2.includes('<script>'));
  assert.ok(html2.includes('&lt;script&gt;'));
});
