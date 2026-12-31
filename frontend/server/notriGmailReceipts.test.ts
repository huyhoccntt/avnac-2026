import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AccountDatabase } from './accountDatabase.ts';
import { bankConfig } from './notriPayments.ts';
import { encryptGmailRefreshToken, NotriGmailReceiptService, parseVcbReceipt } from './notriGmailReceipts.ts';

const settings: NodeJS.ProcessEnv = {
  NOTRI_PAYMENTS_ENABLED: 'true', NOTRI_BANK_BIN: '970436', NOTRI_ACCOUNT_NAME: 'TEST ONLY',
  NOTRI_ACCOUNT_NUMBER: '0000000000', NOTRI_CREDIT_SECRET: 'a'.repeat(64),
  GMAIL_OAUTH_CLIENT_ID: 'test-client.apps.googleusercontent.com',
  GMAIL_OAUTH_CLIENT_SECRET: 'test-client-secret',
  GMAIL_OAUTH_REDIRECT_URI: 'https://anva.example/api/admin/notri/gmail/callback',
  GMAIL_EXPECTED_USER: 'gmail-owner@example.test', GMAIL_TOKEN_ENCRYPTION_KEY: 'b'.repeat(64),
  GMAIL_AUTO_APPROVE: 'true',
};
const bank = bankConfig(settings)!;

function receiptMessage(overrides: { sender?: string; recipient?: string; description?: string; amount?: string; authResults?: string } = {}) {
  const html = `<table>
    <tr><td>Ngày, giờ giao dịch<br>Trans. Date, Time</td><td>14:48 Thứ Ba 24/11/2026</td></tr>
    <tr><td>Số lệnh giao dịch<br>Order Number</td><td>17198180274</td></tr>
    <tr><td>Tài khoản người hưởng<br>Credit Account</td><td>${overrides.recipient ?? bank.accountNumber}</td></tr>
    <tr><td>Số tiền<br>Amount</td><td>${overrides.amount ?? '19,000 VND'}</td></tr>
    <tr><td>Nội dung chuyển tiền<br>Details of Payment</td><td>${overrides.description ?? 'ANVAABCDEF123456 thanh toan'}</td></tr>
  </table>`;
  return {
    id: 'gmail-msg-001', internalDate: String(Date.parse('2026-11-24T07:48:20.000Z')),
    payload: { headers: [
      { name: 'From', value: `Vietcombank <${overrides.sender ?? 'VCBDigibank@info.vietcombank.com.vn'}>` },
      { name: 'Subject', value: 'Biên lai chuyển tiền qua tài khoản' },
      { name: 'Authentication-Results', value: overrides.authResults ?? 'mx.google.com; dkim=pass; spf=pass' },
    ], body: { data: Buffer.from(html).toString('base64url'), mimeType: 'text/html' } },
  };
}

test('VCB parser requires the exact bank sender, recipient, ANVA code, and extracts payment fields', () => {
  const parsed = parseVcbReceipt(receiptMessage());
  assert.ok(parsed);
  assert.equal(parsed.sender, 'vcbdigibank@info.vietcombank.com.vn');
  assert.equal(parsed.amount, 19_000);
  assert.equal(parsed.beneficiaryAccount, bank.accountNumber);
  assert.equal(parsed.transactionId, '17198180274');
  assert.equal(parsed.description, 'ANVAABCDEF123456 thanh toan');
  assert.equal(parsed.bookedAt, Date.parse('2026-11-24T07:48:00.000Z'));
  assert.equal(parsed.authPass, true);
  assert.equal(parseVcbReceipt(receiptMessage({ authResults: 'mx.google.com; dkim=pass; spf=fail' }))?.authPass, false);
  assert.equal(parseVcbReceipt(receiptMessage({ sender: 'fake@example.com' })), null);
  assert.equal(parseVcbReceipt(receiptMessage({ description: 'chuyen tien' })), null);
});

test('Gmail refresh tokens are encrypted with authenticated encryption', () => {
  const key = Buffer.alloc(32, 7);
  const encrypted = encryptGmailRefreshToken('long-refresh-token-for-testing-only', key);
  assert.notEqual(encrypted.ciphertext, 'long-refresh-token-for-testing-only');
  assert.notEqual(encrypted.iv, encrypted.tag);
});

test('admin can review a queued receipt and duplicate bank reference cannot grant twice', () => {
  const db = new AccountDatabase({ dbPath: ':memory:' });
  try {
    const customer = db.registerUser({ username: 'gmailbuyer', email: 'gmailbuyer@example.com',
      password: 'LongPassword!123', displayName: 'Gmail Buyer' });
    db.provisionAdmin('gmailadmin', 'LongPassword!123');
    const order = db.notriPayments.create(customer.user.id, bank, Date.now() - 120_000)!;
    const notifications: string[] = [];
    const service = new NotriGmailReceiptService(db, (_recipient, _kind, message) => notifications.push(message), settings);
    const candidate = { messageId: 'mail-1', transactionId: '17198180274', sender: 'vcbdigibank@info.vietcombank.com.vn',
      subject: 'Biên lai VCB', receivedAt: Date.now(), bookedAt: Date.now() - 1_000, amount: order.amount,
      description: order.code, orderCode: order.code, authPass: false };
    assert.equal(db.notriGmail.queueReceipt(candidate, bank.destination), true);
    assert.equal(db.notriGmail.queueReceipt(candidate, bank.destination), false);
    assert.equal(db.notriGmail.pending().length, 1);
    assert.equal(db.getUserById(customer.user.id)?.isNotri, false);
    const approved = service.review('mail-1', true);
    assert.equal(approved.outcome, 'paid');
    assert.equal(approved.user?.id, customer.user.id);
    assert.equal(db.getUserById(customer.user.id)?.isNotri, true);
    assert.equal(service.review('mail-1', true).outcome, 'missing');
    assert.deepEqual(notifications, []);
  } finally {
    db.close();
  }
});

test('minute poll automatically grants a fully authenticated matching receipt once', async () => {
  const db = new AccountDatabase({ dbPath: ':memory:' });
  try {
    const customer = db.registerUser({ username: 'pollbuyer', email: 'pollbuyer@example.com',
      password: 'LongPassword!123', displayName: 'Poll Buyer' });
    db.provisionAdmin('polladmin', 'LongPassword!123');
    const order = db.notriPayments.create(customer.user.id, bank, Date.now() - 120_000)!;
    const key = Buffer.from(settings.GMAIL_TOKEN_ENCRYPTION_KEY!, 'hex');
    const encrypted = encryptGmailRefreshToken('refresh-token-for-poll-test-123456', key);
    db.notriGmail.saveConnection({ email: 'gmail-owner@example.test', refreshTokenCiphertext: encrypted.ciphertext,
      refreshTokenIv: encrypted.iv, refreshTokenTag: encrypted.tag, connectedAt: Date.now() - 5_000 });
    const now = Date.now();
    const local = new Date(now + 7 * 60 * 60 * 1000);
    const two = (value: number) => String(value).padStart(2, '0');
    const localDate = `${two(local.getUTCDate())}/${two(local.getUTCMonth() + 1)}/${local.getUTCFullYear()}`;
    const localTime = `${two(local.getUTCHours())}:${two(local.getUTCMinutes())}`;
    const html = `<table><tr><td>Ngày, giờ giao dịch<br>Trans. Date, Time</td><td>${localTime} ${localDate}</td></tr>
      <tr><td>Số lệnh giao dịch<br>Order Number</td><td>poll-17198180274</td></tr>
      <tr><td>Tài khoản người hưởng<br>Credit Account</td><td>${bank.accountNumber}</td></tr>
      <tr><td>Số tiền<br>Amount</td><td>19,000 VND</td></tr>
      <tr><td>Nội dung chuyển tiền<br>Details of Payment</td><td>${order.code}</td></tr></table>`;
    const message = { id: 'mail-poll-1', internalDate: String(now), payload: { headers: [
      { name: 'From', value: 'VCBDigibank <VCBDigibank@info.vietcombank.com.vn>' },
      { name: 'Subject', value: 'Biên lai chuyển tiền qua tài khoản' },
      { name: 'Authentication-Results', value: 'mx.google.com; dkim=pass; spf=pass' },
    ], body: { data: Buffer.from(html).toString('base64url'), mimeType: 'text/html' } } };
    const requests: string[] = [];
    const fetcher: typeof fetch = async input => {
      const url = String(input);
      requests.push(url);
      if (url.includes('oauth2.googleapis.com/token')) return new Response(JSON.stringify({ access_token: 'access', expires_in: 3600 }), { status: 200 });
      if (url.includes('/messages?')) return new Response(JSON.stringify({ messages: [{ id: 'mail-poll-1' }] }), { status: 200 });
      return new Response(JSON.stringify(message), { status: 200 });
    };
    const notices: string[] = [];
    const service = new NotriGmailReceiptService(db, (_recipient, _kind, messageText) => notices.push(messageText), settings, fetcher);
    assert.equal(service.status().autoApprove, true);
    assert.equal(await service.pollOnce(), 1);
    assert.equal(await service.pollOnce(), 0);
    assert.equal(db.notriGmail.pending().length, 0);
    assert.equal(db.getUserById(customer.user.id)?.isNotri, true);
    assert.equal(notices.length, 2);
    assert.ok(notices.some(messageText => messageText.includes('Thanh toán thành công')));
    assert.ok(notices.some(messageText => messageText.includes(order.code) && messageText.includes('tự xác nhận')));
    assert.equal(requests.filter(url => url.includes('oauth2.googleapis.com/token')).length, 1);
  } finally {
    db.close();
  }
});
