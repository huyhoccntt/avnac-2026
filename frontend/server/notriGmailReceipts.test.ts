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

test('VCB parser handles multiple Authentication-Results headers, inline credit alerts, and rejects outgoing debits', () => {
  const inlineMsg = {
    id: 'gmail-inline-1',
    internalDate: String(Date.parse('2027-01-02T01:55:20.000Z')),
    payload: {
      headers: [
        { name: 'From', value: 'Vietcombank <vcbbanking@info.vietcombank.com.vn>' },
        { name: 'Subject', value: 'Biến động số dư tài khoản' },
        { name: 'Authentication-Results', value: 'mx.google.com; dkim=pass header.i=@info.vietcombank.com.vn; spf=pass' },
        { name: 'Authentication-Results', value: 'arc.internal; dmarc=pass' },
      ],
      body: {
        data: Buffer.from(
          'Tài khoản ghi có: 0000000000\nSố tiền ghi có: +19,000 VND\nThời gian giao dịch: 02/01/2027 08:55:12\nNội dung giao dịch: ANVA112233445566 ung ho',
        ).toString('base64url'),
        mimeType: 'text/plain',
      },
    },
  };
  const parsed = parseVcbReceipt(inlineMsg);
  assert.ok(parsed);
  assert.equal(parsed.authPass, true);
  assert.equal(parsed.amount, 19_000);
  assert.equal(parsed.beneficiaryAccount, '0000000000');
  assert.equal(parsed.bookedAt, Date.parse('2027-01-02T01:55:12.000Z'));
  assert.equal(parsed.transactionId, 'gmail-gmail-inline-1');

  const smsMsg = {
    id: 'gmail-sms-1',
    internalDate: String(Date.parse('2027-01-02T01:55:20.000Z')),
    payload: {
      headers: [
        { name: 'From', value: 'vcbdigibank@info.vietcombank.com.vn' },
        { name: 'Subject', value: 'Thông báo biến động số dư' },
        { name: 'Authentication-Results', value: 'mx.google.com; dkim=pass; spf=pass' },
      ],
      body: {
        data: Buffer.from(
          'Số dư TK VCB 0000000000 +19,000 VND lúc 02-01-2027 08:55:12. Số dư 500,000 VND. Ref MBVCB.998877. ANVA112233445566',
        ).toString('base64url'),
        mimeType: 'text/plain',
      },
    },
  };
  const smsParsed = parseVcbReceipt(smsMsg);
  assert.ok(smsParsed);
  assert.equal(smsParsed.amount, 19_000);
  assert.equal(smsParsed.beneficiaryAccount, '0000000000');
  assert.equal(smsParsed.transactionId, 'MBVCB.998877.');
  assert.equal(smsParsed.bookedAt, Date.parse('2027-01-02T01:55:12.000Z'));

  const debitMsg = {
    id: 'gmail-debit-1',
    internalDate: String(Date.parse('2027-01-02T01:55:20.000Z')),
    payload: {
      headers: [
        { name: 'From', value: 'vcbdigibank@info.vietcombank.com.vn' },
        { name: 'Subject', value: 'Thông báo biến động số dư' },
        { name: 'Authentication-Results', value: 'mx.google.com; dkim=pass; spf=pass' },
      ],
      body: {
        data: Buffer.from(
          'Số dư TK VCB 0000000000 -19,000 VND lúc 02-01-2027 08:55:12. Nội dung: ANVA112233445566',
        ).toString('base64url'),
        mimeType: 'text/plain',
      },
    },
  };
  assert.equal(parseVcbReceipt(debitMsg), null);

  const structuredDebitMsg = {
    id: 'gmail-debit-2',
    internalDate: String(Date.parse('2027-01-02T01:55:20.000Z')),
    payload: {
      headers: [
        { name: 'From', value: 'vcbdigibank@info.vietcombank.com.vn' },
        { name: 'Subject', value: 'Thông báo biến động số dư' },
        { name: 'Authentication-Results', value: 'mx.google.com; dkim=pass; spf=pass' },
      ],
      body: {
        data: Buffer.from(
          'Tài khoản ghi có: 0000000000\nSố tiền: -19,000 VND\nNội dung: ANVA112233445566',
        ).toString('base64url'),
        mimeType: 'text/plain',
      },
    },
  };
  assert.equal(parseVcbReceipt(structuredDebitMsg), null);
});

test('pollNowIfStale throttles rapid calls and invokes onPaid even when transactionId falls back to gmail-id', async () => {
  const db = new AccountDatabase({ dbPath: ':memory:' });
  try {
    const customer = db.registerUser({ username: 'fastbuyer', email: 'fastbuyer@example.com',
      password: 'LongPassword!123', displayName: 'Fast Buyer' });
    db.provisionAdmin('fastadmin', 'LongPassword!123');
    const order = db.notriPayments.create(customer.user.id, bank, Date.now() - 60_000)!;
    const key = Buffer.from(settings.GMAIL_TOKEN_ENCRYPTION_KEY!, 'hex');
    const encrypted = encryptGmailRefreshToken('refresh-token-for-fast-test-123456', key);
    db.notriGmail.saveConnection({ email: 'gmail-owner@example.test', refreshTokenCiphertext: encrypted.ciphertext,
      refreshTokenIv: encrypted.iv, refreshTokenTag: encrypted.tag, connectedAt: Date.now() - 10_000 });
    const now = Date.now();
    const message = {
      id: 'mail-no-ref-1',
      internalDate: String(now),
      payload: {
        headers: [
          { name: 'From', value: 'Vietcombank <vcbdigibank@info.vietcombank.com.vn>' },
          { name: 'Subject', value: 'Biến động số dư' },
          { name: 'Authentication-Results', value: 'mx.google.com; dkim=pass; spf=pass' },
        ],
        body: {
          data: Buffer.from(`Tài khoản ghi có: ${bank.accountNumber}\nSố tiền ghi có: +19,000 VND\nNội dung: ${order.code}`).toString('base64url'),
          mimeType: 'text/plain',
        },
      },
    };
    const fetcher: typeof fetch = async input => {
      const url = String(input);
      if (url.includes('oauth2.googleapis.com/token')) return new Response(JSON.stringify({ access_token: 'access', expires_in: 3600 }), { status: 200 });
      if (url.includes('/messages?')) return new Response(JSON.stringify({ messages: [{ id: 'mail-no-ref-1' }] }), { status: 200 });
      return new Response(JSON.stringify(message), { status: 200 });
    };
    const paidUsers: string[] = [];
    const service = new NotriGmailReceiptService(db, () => {}, settings, fetcher, user => paidUsers.push(user.id));
    const first = await service.pollNowIfStale(10_000);
    assert.deepEqual(first, { scanned: 1, throttled: false });
    assert.deepEqual(paidUsers, [customer.user.id]);
    assert.equal(db.getUserById(customer.user.id)?.isNotri, true);
    const second = await service.pollNowIfStale(10_000);
    assert.deepEqual(second, { scanned: 0, throttled: true });
  } finally {
    db.close();
  }
});

test('Cake by VPBank MJML table receipt parses incoming credits, auto-approves BIN 546034, and rejects outgoing debits', async () => {
  const cakeSettings: NodeJS.ProcessEnv = {
    ...settings,
    NOTRI_BANK_BIN: '546034',
    NOTRI_ACCOUNT_NUMBER: '0849210620',
    NOTRI_ACCOUNT_NAME: 'TEST CAKE OWNER',
  };
  const cakeBank = bankConfig(cakeSettings)!;
  assert.equal(cakeBank.bankName, 'Cake by VPBank');

  const buildCakeHtml = (amountText: string, orderCode: string) => `
    <table>
      <tr><td></td><td><div>Thông tin tài khoản</div></td></tr>
      <tr><td></td><td> Tài khoản chuyển </td><td></td><td> 0999888777 </td><td></td></tr>
      <tr><td></td><td> Tài khoản nhận </td><td></td><td> 0849210620 - Tài khoản thanh toán </td><td></td></tr>
      <tr><td></td><td><div>Thông tin giao dịch</div></td></tr>
      <tr><td></td><td> Mã giao dịch </td><td></td><td> 550588690 </td><td></td></tr>
      <tr><td></td><td> Ngày giờ giao dịch </td><td></td><td> 02/01/2027, 09:07:46 </td><td></td></tr>
      <tr><td></td><td> Số tiền </td><td></td><td> ${amountText}</td><td></td></tr>
      <tr><td></td><td> Phí giao dịch </td><td></td><td> 0 đ </td><td></td></tr>
      <tr><td></td><td> Nội dung giao dịch </td><td></td><td> ${orderCode} </td><td></td></tr>
    </table>`;

  const makeCakeMessage = (id: string, amountText: string, orderCode: string, internalDate: number) => ({
    id,
    internalDate: String(internalDate),
    payload: {
      headers: [
        { name: 'From', value: 'Ngân hàng số Cake by VPBank <no-reply@cake.vn>' },
        { name: 'Subject', value: '[CAKE] Thông báo giao dịch thành công' },
        {
          name: 'Authentication-Results',
          value: 'mx.google.com; dkim=pass header.i=@cake.vn; spf=pass smtp.mailfrom=mailman.cake.vn; dmarc=pass header.from=cake.vn',
        },
      ],
      body: {
        data: Buffer.from(buildCakeHtml(amountText, orderCode)).toString('base64url'),
        mimeType: 'text/html',
      },
    },
  });

  // Outgoing transfer (-19.000 đ) must be strictly rejected
  assert.equal(parseVcbReceipt(makeCakeMessage('cake-out-1', '-19.000 đ', 'ANVA56F4769E6435', Date.parse('2027-01-02T02:07:49.000Z'))), null);

  // Incoming credit (+19.000 đ) parses accurately
  const parsed = parseVcbReceipt(makeCakeMessage('cake-in-1', '+19.000 đ', 'ANVA56F4769E6435', Date.parse('2027-01-02T02:07:49.000Z')));
  assert.ok(parsed);
  assert.equal(parsed.sender, 'no-reply@cake.vn');
  assert.equal(parsed.beneficiaryAccount, '0849210620');
  assert.equal(parsed.amount, 19_000);
  assert.equal(parsed.transactionId, '550588690');
  assert.equal(parsed.bookedAt, Date.parse('2027-01-02T02:07:46.000Z'));
  assert.equal(parsed.authPass, true);

  // End-to-end poll with BIN 546034 queries from:no-reply@cake.vn and auto-approves
  const db = new AccountDatabase({ dbPath: ':memory:' });
  try {
    const customer = db.registerUser({ username: 'cakebuyer', email: 'cakebuyer@example.com',
      password: 'LongPassword!123', displayName: 'Cake Buyer' });
    const now = Date.now();
    const order = db.notriPayments.create(customer.user.id, cakeBank, now - 60_000)!;
    const key = Buffer.from(cakeSettings.GMAIL_TOKEN_ENCRYPTION_KEY!, 'hex');
    const encrypted = encryptGmailRefreshToken('refresh-token-for-cake-test-123456', key);
    db.notriGmail.saveConnection({ email: 'gmail-owner@example.test', refreshTokenCiphertext: encrypted.ciphertext,
      refreshTokenIv: encrypted.iv, refreshTokenTag: encrypted.tag, connectedAt: now - 10_000 });
    const queries: string[] = [];
    const fetcher: typeof fetch = async input => {
      const url = String(input);
      if (url.includes('oauth2.googleapis.com/token')) return new Response(JSON.stringify({ access_token: 'access', expires_in: 3600 }), { status: 200 });
      if (url.includes('/messages?')) {
        queries.push(new URL(url).searchParams.get('q') ?? '');
        return new Response(JSON.stringify({ messages: [{ id: 'cake-mail-1' }] }), { status: 200 });
      }
      const local = new Date(now + 7 * 60 * 60 * 1000);
      const two = (v: number) => String(v).padStart(2, '0');
      const cakeDate = `${two(local.getUTCDate())}/${two(local.getUTCMonth() + 1)}/${local.getUTCFullYear()}, ${two(local.getUTCHours())}:${two(local.getUTCMinutes())}:${two(local.getUTCSeconds())}`;
      const html = buildCakeHtml('+19.000 đ', order.code).replace('02/01/2027, 09:07:46', cakeDate);
      return new Response(JSON.stringify({
        id: 'cake-mail-1',
        internalDate: String(now),
        payload: {
          headers: [
            { name: 'From', value: 'Ngân hàng số Cake by VPBank <no-reply@cake.vn>' },
            { name: 'Subject', value: '[CAKE] Thông báo giao dịch thành công' },
            { name: 'Authentication-Results', value: 'mx.google.com; dkim=pass header.i=@cake.vn; spf=pass' },
          ],
          body: { data: Buffer.from(html).toString('base64url'), mimeType: 'text/html' },
        },
      }), { status: 200 });
    };
    const paidUsers: string[] = [];
    const service = new NotriGmailReceiptService(db, () => {}, cakeSettings, fetcher, user => paidUsers.push(user.id));
    assert.equal(await service.pollOnce(), 1);
    assert.equal(queries[0], 'from:no-reply@cake.vn newer_than:7d');
    assert.deepEqual(paidUsers, [customer.user.id]);
    assert.equal(db.getUserById(customer.user.id)?.isNotri, true);
    assert.equal(db.notriPayments.find(customer.user.id, order.code, cakeBank)?.status, 'paid');
  } finally {
    db.close();
  }
});

test('Cake MJML multipart/alternative email with line-wrapped td cells parses and auto-approves cleanly with poll summary', async () => {
  const cakeSettings: NodeJS.ProcessEnv = {
    ...settings,
    NOTRI_BANK_BIN: '546034',
    NOTRI_ACCOUNT_NUMBER: '0900001234',
    NOTRI_ACCOUNT_NAME: 'TEST CAKE OWNER',
  };
  const cakeBank = bankConfig(cakeSettings)!;
  const db = new AccountDatabase({ dbPath: ':memory:' });
  try {
    const customer = db.registerUser({ username: 'mjmlbuyer', email: 'mjmlbuyer@example.com',
      password: 'LongPassword!123', displayName: 'MJML Buyer' });
    const now = Date.now();
    const order = db.notriPayments.create(customer.user.id, cakeBank, now - 60_000)!;
    const local = new Date(now + 7 * 60 * 60 * 1000);
    const two = (v: number) => String(v).padStart(2, '0');
    const cakeDate = `${two(local.getUTCDate())}/${two(local.getUTCMonth() + 1)}/${local.getUTCFullYear()}, ${two(local.getUTCHours())}:${two(local.getUTCMinutes())}:${two(local.getUTCSeconds())}`;
    const wrappedHtml = `
      <table>
        <tr><td></td><td><div>Thông tin tài khoản</div></td></tr>
        <tr>
          <td></td>
          <td style="width: 30%;">\n Tài khoản nhận \n</td>
          <td></td>
          <td style="color: #071a38;">\n 0900001234 -\n Tài khoản thanh toán \n</td>
          <td></td>
        </tr>
        <tr>
          <td></td><td> Tài khoản chuyển </td><td></td><td> 012100***9999 </td><td></td>
        </tr>
        <tr><td></td><td><div>Thông tin giao dịch</div></td></tr>
        <tr>
          <td></td><td> Mã giao dịch </td><td></td><td>\n 550594844 \n</td><td></td>
        </tr>
        <tr>
          <td></td><td> Ngày giờ giao dịch </td><td></td><td>\n ${cakeDate} \n</td><td></td>
        </tr>
        <tr>
          <td></td><td> Số tiền </td><td></td><td style="color: #188126;">\n +19.000 đ\n</td><td></td>
        </tr>
        <tr>
          <td></td><td> Phí giao dịch </td><td></td><td> 0 đ </td><td></td>
        </tr>
        <tr>
          <td></td>
          <td> Nội dung giao dịch </td>
          <td></td>
          <td>\n MBVCB.17828782631.7002BFTVGLUNQTFL.${order.code}.CT tu\n 0121000000000 TEST USER toi 0900001234 TEST USER tai CAKE \n</td>
          <td></td>
        </tr>
      </table>`;

    const encodedHtml = Buffer.from(wrappedHtml).toString('base64url');
    const multipartMsg = {
      id: 'cake-mjml-wrapped-1',
      internalDate: String(now),
      payload: {
        mimeType: 'multipart/alternative',
        body: { size: 0 },
        headers: [
          { name: 'From', value: 'Ngân hàng số Cake by VPBank <no-reply@cake.vn>' },
          { name: 'Subject', value: '[CAKE] Thông báo giao dịch thành công' },
          {
            name: 'Authentication-Results',
            value: 'mx.google.com; dkim=pass header.i=@cake.vn; spf=pass smtp.mailfrom=mailman.cake.vn; dmarc=pass header.from=cake.vn',
          },
        ],
        parts: [
          { mimeType: 'text/plain', body: { size: 0 } },
          { mimeType: 'text/html', body: { size: encodedHtml.length, data: encodedHtml } },
        ],
      },
    };

    const parsed = parseVcbReceipt(multipartMsg);
    assert.ok(parsed);
    assert.equal(parsed.beneficiaryAccount, '0900001234');
    assert.equal(parsed.amount, 19_000);
    assert.equal(parsed.transactionId, '550594844');
    assert.ok(parsed.description.includes(order.code));
    assert.equal(parsed.authPass, true);

    // Nested multipart/mixed -> multipart/alternative -> text/html (real Gmail API v1 MessagePart tree)
    const nestedMultipartMsg = {
      id: 'cake-mjml-nested-1',
      internalDate: String(now),
      payload: {
        mimeType: 'multipart/mixed',
        body: { size: 0 },
        headers: multipartMsg.payload.headers,
        parts: [
          {
            mimeType: 'multipart/alternative',
            body: { size: 0 },
            parts: [
              { mimeType: 'text/plain', body: { size: 0 } },
              { mimeType: 'text/html', body: { size: encodedHtml.length, data: encodedHtml } },
            ],
          },
        ],
      },
    };
    const nestedParsed = parseVcbReceipt(nestedMultipartMsg);
    assert.ok(nestedParsed);
    assert.equal(nestedParsed.transactionId, '550594844');
    assert.equal(nestedParsed.amount, 19_000);

    const key = Buffer.from(cakeSettings.GMAIL_TOKEN_ENCRYPTION_KEY!, 'hex');
    const encrypted = encryptGmailRefreshToken('refresh-token-for-mjml-test-123456', key);
    // Simulate reconnecting Gmail 5 minutes AFTER the incoming email arrived (covered by 15m lookback)
    db.notriGmail.saveConnection({
      email: 'gmail-owner@example.test',
      refreshTokenCiphertext: encrypted.ciphertext,
      refreshTokenIv: encrypted.iv,
      refreshTokenTag: encrypted.tag,
      connectedAt: now + 5 * 60_000,
    });
    const fetcher: typeof fetch = async input => {
      const url = String(input);
      if (url.includes('oauth2.googleapis.com/token')) return new Response(JSON.stringify({ access_token: 'access', expires_in: 3600 }), { status: 200 });
      if (url.includes('/messages?')) return new Response(JSON.stringify({ messages: [{ id: 'cake-mjml-wrapped-1' }] }), { status: 200 });
      return new Response(JSON.stringify(multipartMsg), { status: 200 });
    };
    const service = new NotriGmailReceiptService(db, () => {}, cakeSettings, fetcher);
    assert.equal(await service.pollOnce(), 1);
    assert.equal(db.getUserById(customer.user.id)?.isNotri, true);
    assert.match(service.status().lastPollSummary ?? '', /tự duyệt 1/);
  } finally {
    db.close();
  }
});

test('pollIfPendingOrders makes zero Gmail API calls when idle and stops again once order is paid', async () => {
  const cakeSettings: NodeJS.ProcessEnv = {
    ...settings,
    NOTRI_BANK_BIN: '546034',
    NOTRI_ACCOUNT_NUMBER: '0900001234',
    NOTRI_ACCOUNT_NAME: 'TEST CAKE OWNER',
  };
  const cakeBank = bankConfig(cakeSettings)!;
  const db = new AccountDatabase({ dbPath: ':memory:' });
  try {
    const customer = db.registerUser({ username: 'idlebuyer', email: 'idlebuyer@example.com',
      password: 'LongPassword!123', displayName: 'Idle Buyer' });
    const now = Date.now();
    const key = Buffer.from(cakeSettings.GMAIL_TOKEN_ENCRYPTION_KEY!, 'hex');
    const encrypted = encryptGmailRefreshToken('refresh-token-for-idle-test-123456', key);
    db.notriGmail.saveConnection({
      email: 'gmail-owner@example.test',
      refreshTokenCiphertext: encrypted.ciphertext,
      refreshTokenIv: encrypted.iv,
      refreshTokenTag: encrypted.tag,
      connectedAt: now - 10_000,
    });
    let fetchCalls = 0;
    let activeOrderCode = '';
    const fetcher: typeof fetch = async input => {
      fetchCalls += 1;
      const url = String(input);
      if (url.includes('oauth2.googleapis.com/token')) return new Response(JSON.stringify({ access_token: 'access', expires_in: 3600 }), { status: 200 });
      if (url.includes('/messages?')) return new Response(JSON.stringify({ messages: [{ id: 'idle-mail-1' }] }), { status: 200 });
      const html = `<table><tr><td>Tài khoản nhận</td><td>0900001234</td></tr><tr><td>Số tiền</td><td>+19.000 đ</td></tr><tr><td>Nội dung giao dịch</td><td>${activeOrderCode}</td></tr></table>`;
      return new Response(JSON.stringify({
        id: 'idle-mail-1',
        internalDate: String(now),
        payload: {
          mimeType: 'multipart/alternative',
          body: { size: 0 },
          headers: [
            { name: 'From', value: 'Ngân hàng số Cake by VPBank <no-reply@cake.vn>' },
            { name: 'Subject', value: '[CAKE] Thông báo giao dịch thành công' },
            { name: 'Authentication-Results', value: 'mx.google.com; dkim=pass header.i=@cake.vn; spf=pass' },
          ],
          parts: [
            { mimeType: 'text/plain', body: { size: 0 } },
            { mimeType: 'text/html', body: { data: Buffer.from(html).toString('base64url') } },
          ],
        },
      }), { status: 200 });
    };

    const service = new NotriGmailReceiptService(db, () => {}, cakeSettings, fetcher);
    // No pending orders -> 0 API calls
    assert.equal(await service.pollIfPendingOrders(), 0);
    assert.equal(fetchCalls, 0);

    // Create a pending order -> polls and auto-approves
    const order = db.notriPayments.create(customer.user.id, cakeBank, now - 1_000)!;
    activeOrderCode = order.code;
    assert.equal(await service.pollIfPendingOrders(), 1);
    assert.ok(fetchCalls > 0);
    assert.equal(db.getUserById(customer.user.id)?.isNotri, true);

    // Order is now paid -> back to 0 API calls
    const callsAfterPaid = fetchCalls;
    assert.equal(await service.pollIfPendingOrders(), 0);
    assert.equal(fetchCalls, callsAfterPaid);
  } finally {
    db.close();
  }
});
