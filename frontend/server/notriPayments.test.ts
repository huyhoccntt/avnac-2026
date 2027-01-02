import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { test, type TestContext } from 'node:test';
import express from 'express';
import { hasNotriAccess } from '../src/utils/notriLogic.ts';
import { createAccountApiRouter } from './accountAuthRoutes.ts';
import { AccountDatabase } from './accountDatabase.ts';
import { createNotriCreditRouter } from './notriCreditRoute.ts';
import { bankConfig, transferPayload, type BankCredit } from './notriPayments.ts';
import { createApiBotGuardMiddleware } from './scannerDefense.ts';

const settings = {
  NOTRI_PAYMENTS_ENABLED: 'true', NOTRI_BANK_BIN: '970436',
  NOTRI_ACCOUNT_NAME: 'TEST ONLY', NOTRI_ACCOUNT_NUMBER: '0000000000',
  NOTRI_CREDIT_SECRET: randomBytes(32).toString('hex'),
};
const bank = bankConfig(settings)!;
const days30 = 30 * 86_400_000;

function setup(t: TestContext) {
  const db = new AccountDatabase({ dbPath: ':memory:' });
  t.after(() => db.close());
  const register = (username: string) => db.registerUser({
    username, email: username + '@example.com', password: 'LongPassword!123', displayName: 'Same name',
  });
  const owner = register('customer');
  return { db, owner, register, store: db.notriPayments };
}

function credit(code: string, bookedAt: number, transactionId = 'T001', amount = 19000): BankCredit {
  return {
    bin: bank.bin, accountNumber: bank.accountNumber, direction: 'credit', status: 'booked',
    currency: 'VND', amount, description: 'IBFT ' + code + ' TT', bookedAt, transactionId,
  };
}

test('local bank QR is scoped to one account, repeats reuse the code, and no scan grants NOTRI', t => {
  const { db, owner, register, store } = setup(t);
  const other = register('another');
  const id = owner.user.id;
  const a = store.create(id, bank)!;
  assert.equal(a.transfer?.bankName, 'Vietcombank');
  assert.match(a.transfer!.qrImage, /^data:image\/gif;base64,/);
  assert.equal(store.create(id, bank)?.code, a.code);
  assert.equal(store.find(other.user.id, a.code, bank), null);
  assert.notEqual(store.create(other.user.id, bank)?.code, a.code);
  assert.equal(transferPayload(bank, 'ANVA1234567890AB', 19000),
    '00020101021238540010A00000072701240006970436011000000000000208QRIBFTTA53037045405190005802VN62200816ANVA1234567890AB6304525A');
  assert.match(transferPayload(bank, a.code, a.amount), /62200816ANVA[A-F0-9]{12}6304[A-F0-9]{4}$/);
  assert.equal(db.getUserById(id)?.isNotri, false);
});

test('only exact settled credits grant access, replay is harmless, renewal stacks once, PRO is protected', t => {
  const { db, owner, store } = setup(t);
  const id = owner.user.id;
  const now = Date.now();
  const a = store.create(id, bank, now)!;
  const paid = credit(a.code, now);
  for (const mismatch of [
    { direction: 'debit' }, { status: 'pending' }, { currency: 'USD' }, { accountNumber: '1111111111' },
    { bin: '970000' }, { description: 'no reference' }, { description: a.code + ' ' + a.code },
    { bookedAt: now + 123 }, { transactionId: '' }, { amount: 19.5 },
  ]) {
    assert.notEqual(store.settle(bank, { ...paid, ...mismatch } as BankCredit, now).outcome, 'paid');
  }
  assert.equal(db.getUserById(id)?.isNotri, false);
  assert.equal(store.settle(bank, paid, now).outcome, 'paid');
  assert.equal(store.settle(bank, paid, now).outcome, 'duplicate');
  assert.equal(store.settle(bank, credit(a.code, now, 'T002'), now).outcome, 'already-paid');
  assert.equal(Date.parse(db.getUserById(id)!.notriExpiresAt!), now + days30);
  const renewal = store.create(id, bank, now)!;
  assert.notEqual(renewal.code, a.code);
  assert.equal(store.settle(bank, credit(renewal.code, now), now).outcome, 'duplicate');
  assert.equal(store.settle(bank, credit(renewal.code, now, 'T003'), now).outcome, 'paid');
  assert.equal(Date.parse(db.getUserById(id)!.notriExpiresAt!), now + 2 * days30);
  db.grantNotriSubscription(id, 1, 'notri_pro');
  assert.equal(store.create(id, bank), null);
});

test('NOTRI PRO creates an annual order with the annual amount and activates the full year after exact payment', t => {
  const { db, owner, store } = setup(t);
  const now = Date.now();
  const order = store.create(owner.user.id, bank, now, 'notri_pro')!;
  assert.equal(order.tier, 'notri_pro');
  assert.equal(order.durationDays, 365);
  assert.equal(order.amount, 109_000);
  assert.equal(store.settle(bank, credit(order.code, now, 'PRO-YEAR-1', order.amount), now).outcome, 'paid');
  assert.equal(db.getUserById(owner.user.id)?.isNotriPro, true);
  assert.equal(Date.parse(db.getUserById(owner.user.id)!.notriExpiresAt!), now + 365 * 86_400_000);
  assert.equal(store.create(owner.user.id, bank, now, 'notri'), null);
});

test('wrong amount or late booking requires review, delayed notification uses bank booking time', t => {
  const { db, owner, store } = setup(t);
  const id = owner.user.id;
  const now = Date.now();
  const a = store.create(id, bank, now)!;
  assert.equal(store.settle(bank, { ...credit(a.code, now), amount: 1900 }, now).outcome, 'amount');
  assert.equal(store.find(id, a.code, bank)?.status, 'review');
  const b = store.create(id, bank, a.expiresAt)!;
  assert.equal(store.find(id, b.code, bank, b.expiresAt)?.status, 'expired');
  assert.equal(store.settle(bank, credit(b.code, b.expiresAt, 'T002'), b.expiresAt).outcome, 'outside-window');
  assert.equal(db.getUserById(id)?.isNotri, false);
  const c = store.create(id, bank, b.expiresAt)!;
  assert.equal(store.settle(bank, credit(c.code, c.expiresAt - 10, 'T003'), c.expiresAt + 5000).outcome, 'paid');
  assert.equal(store.find(id, c.code, bank)?.status, 'paid');
});

test('HTTP only grants on authenticated bank message, closes by default, hides other users’ orders', async t => {
  const original = { ...process.env };
  t.after(() => {
    for (const k of Object.keys(settings)) {
      if (original[k] === undefined) delete process.env[k];
      else process.env[k] = original[k];
    }
  });
  assert.equal(bankConfig({}), null);
  assert.equal(bankConfig({ ...settings, NOTRI_CREDIT_SECRET: 'invalid' }), null);
  Object.assign(process.env, settings);
  assert.equal(hasNotriAccess('Min'), false);
  const { db, owner, register } = setup(t);
  const other = register('someone');
  const activated: string[] = [];
  const app = express();
  app.use(createNotriCreditRouter(db, user => activated.push(user.id)));
  app.use('/api', createApiBotGuardMiddleware(), createAccountApiRouter(db));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => { server.close(); });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const url = 'http://127.0.0.1:' + address.port + '/api/notri';
  const headers = { authorization: 'Bearer ' + owner.token, 'user-agent': 'Mozilla/5.0', origin: url.split('/api')[0] };
  assert.equal((await fetch(url + '/orders', { method: 'POST', headers: { ...headers, authorization: '' } })).status, 401);
  const order = await fetch(url + '/orders', { method: 'POST', headers });
  assert.equal(order.status, 200);
  const { code } = await order.json();
  const statusUrl = url + '/orders/' + code;
  assert.equal((await fetch(statusUrl, { headers: { ...headers, authorization: 'Bearer ' + other.token } })).status, 404);
  const body = JSON.stringify(credit(code, Date.now()));
  const notify = (time: number, raw = body) => {
    const signature = createHmac('sha256', Buffer.from(bank.secret, 'hex')).update(time + '.' + body).digest('hex');
    return fetch(url + '/bank-credit', { method: 'POST', body: raw, headers: {
      'content-type': 'application/json', 'X-Anva-Time': String(time), 'X-Anva-Signature': signature,
    } });
  };
  assert.equal((await notify(Date.now(), body + ' ')).status, 401);
  assert.equal((await notify(Date.now() - 310_000)).status, 401);
  assert.equal(db.getUserById(owner.user.id)?.isNotri, false);
  const results = await Promise.all([notify(Date.now()), notify(Date.now())]);
  assert.deepEqual((await Promise.all(results.map(r => r.json()))).map(r => r.outcome).sort(), ['duplicate', 'paid']);
  assert.deepEqual(activated, [owner.user.id]);
  const settled = await (await fetch(statusUrl, { headers })).json();
  assert.equal(settled.status, 'paid');
  assert.equal(settled.validUntil, db.getUserById(owner.user.id)?.notriExpiresAt);
  assert.equal(db.getUserById(other.user.id)?.isNotri, false);
});

test('Cake by VPBank BIN 546034 resolves bank name and generates valid EMVCo VietQR payload', t => {
  const cakeBank = bankConfig({
    ...settings,
    NOTRI_BANK_BIN: '546034',
    NOTRI_ACCOUNT_NUMBER: '0849210620',
    NOTRI_ACCOUNT_NAME: 'TEST CAKE OWNER',
  });
  assert.ok(cakeBank);
  assert.equal(cakeBank.bin, '546034');
  assert.equal(cakeBank.bankName, 'Cake by VPBank');
  const { db, owner, store } = setup(t);
  const order = store.create(owner.user.id, cakeBank)!;
  assert.equal(order.transfer?.bankName, 'Cake by VPBank');
  assert.match(order.transfer!.qrImage, /^data:image\/gif;base64,/);
  const payload = transferPayload(cakeBank, order.code, order.amount);
  assert.ok(payload.includes('000654603401100849210620'));
  assert.match(payload, /6304[A-F0-9]{4}$/);
  assert.equal(db.getUserById(owner.user.id)?.isNotri, false);
});

test('switching bank destination creates a fresh order instead of reusing old unpaid bank order', t => {
  const { db, owner, store } = setup(t);
  const cakeBank = bankConfig({
    ...settings,
    NOTRI_BANK_BIN: '546034',
    NOTRI_ACCOUNT_NUMBER: '0900001234',
    NOTRI_ACCOUNT_NAME: 'TEST CAKE OWNER',
  })!;
  const now = Date.now();
  const vcbOrder = store.create(owner.user.id, bank, now)!;
  const cakeOrder = store.create(owner.user.id, cakeBank, now + 1000)!;
  assert.notEqual(cakeOrder.code, vcbOrder.code);
  assert.equal(cakeOrder.transfer?.bankName, 'Cake by VPBank');
  assert.equal(cakeOrder.status, 'pending');
});
