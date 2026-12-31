import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import express from 'express';
import { AccountDatabase } from './accountDatabase.ts';
import { createAccountApiRouter } from './accountAuthRoutes.ts';
import { createApiBotGuardMiddleware } from './scannerDefense.ts';

const password = 'LongPassword!123';

function setup() {
  const db = new AccountDatabase({ dbPath: ':memory:' });
  const createUser = (username: string) => db.registerUser({
    username,
    email: username + '@example.com',
    password,
    displayName: username,
  });
  return { db, createUser };
}

test('ARTISTCLUBLHU is one redemption per account, starts with 10 total slots, and admin can expand it', t => {
  const { db, createUser } = setup();
  t.after(() => db.close());
  const users = Array.from({ length: 11 }, (_, index) => createUser('artist' + index));

  const redeemed = users.slice(0, 10).map(entry => db.notriCoupons.redeem(entry.user.id, 'artistclublhu'));
  assert.ok(redeemed.every(result => result.outcome === 'redeemed'));
  const firstExpiry = Date.parse(db.getUserById(users[0].user.id)!.notriExpiresAt!);
  assert.ok(firstExpiry >= Date.now() + 364 * 86_400_000);
  assert.ok(firstExpiry <= Date.now() + 366 * 86_400_000);
  assert.equal(db.notriCoupons.redeem(users[0].user.id, 'ARTISTCLUBLHU').outcome, 'already-used');
  assert.equal(db.notriCoupons.redeem(users[10].user.id, 'ARTISTCLUBLHU').outcome, 'exhausted');

  assert.equal(db.notriCoupons.setMaxRedemptions('ARTISTCLUBLHU', 11), true);
  assert.equal(db.notriCoupons.redeem(users[10].user.id, 'ARTISTCLUBLHU').outcome, 'redeemed');
  assert.equal(db.notriCoupons.setActive('ARTISTCLUBLHU', false), true);
  const extra = createUser('artist11');
  assert.equal(db.notriCoupons.redeem(extra.user.id, 'ARTISTCLUBLHU').outcome, 'inactive');
  const coupon = db.notriCoupons.adminOverview().coupons.find(item => item.code === 'ARTISTCLUBLHU');
  assert.deepEqual(
    coupon && { active: coupon.active, maxRedemptions: coupon.maxRedemptions, redemptionCount: coupon.redemptionCount },
    { active: false, maxRedemptions: 11, redemptionCount: 11 },
  );
});

test('coupon HTTP redeem activates immediately, notifies the account and admins, and protects admin actions', async t => {
  const { db, createUser } = setup();
  t.after(() => db.close());
  const customer = createUser('couponuser');
  db.provisionAdmin('couponadmin', password);
  const admin = db.loginUser({ identifier: 'couponadmin', password });
  const notifications: Array<{ recipient: string | null; kind: string; message: string }> = [];
  const app = express();
  app.use('/api', createApiBotGuardMiddleware(), createAccountApiRouter(
    db,
    undefined,
    undefined,
    (recipient, kind, message) => { notifications.push({ recipient, kind, message }); },
  ));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => { server.close(); });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  const headers = (token: string) => ({
    authorization: 'Bearer ' + token,
    'content-type': 'application/json',
    'user-agent': 'Mozilla/5.0',
    origin,
  });

  const regularAdminView = await fetch(origin + '/api/admin/notri', { headers: headers(customer.token) });
  assert.equal(regularAdminView.status, 403);

  const response = await fetch(origin + '/api/notri/coupons/redeem', {
    method: 'POST', headers: headers(customer.token), body: JSON.stringify({ code: 'artistclublhu' }),
  });
  assert.equal(response.status, 200);
  const result = await response.json() as { tier: string; validUntil: string };
  assert.equal(result.tier, 'notri_pro');
  assert.equal(result.validUntil, db.getUserById(customer.user.id)?.notriExpiresAt);
  assert.equal(db.getUserById(customer.user.id)?.isNotriPro, true);
  assert.equal((await fetch(origin + '/api/notri/coupons/redeem', {
    method: 'POST', headers: headers(customer.token), body: JSON.stringify({ code: 'ARTISTCLUBLHU' }),
  })).status, 409);
  assert.ok(notifications.some(item => item.recipient === customer.user.id && item.kind === 'notri'));
  assert.ok(notifications.some(item => item.recipient === admin.user.id && item.message.includes('@couponuser')));

  const overviewResponse = await fetch(origin + '/api/admin/notri', { headers: headers(admin.token) });
  assert.equal(overviewResponse.status, 200);
  const overview = await overviewResponse.json() as { coupons: Array<{ code: string; maxRedemptions: number; redemptionCount: number }>; members: Array<{ id: string }> };
  const coupon = overview.coupons.find(item => item.code === 'ARTISTCLUBLHU');
  assert.deepEqual(coupon && { maxRedemptions: coupon.maxRedemptions, redemptionCount: coupon.redemptionCount }, {
    maxRedemptions: 10, redemptionCount: 1,
  });
  assert.ok(overview.members.some(member => member.id === customer.user.id));

  const updateLimit = await fetch(origin + '/api/admin/notri/coupons/ARTISTCLUBLHU', {
    method: 'PATCH', headers: headers(admin.token), body: JSON.stringify({ maxRedemptions: 15 }),
  });
  assert.equal(updateLimit.status, 200);
  const revoke = await fetch(origin + '/api/admin/notri/members/' + customer.user.id, {
    method: 'DELETE', headers: headers(admin.token),
  });
  assert.equal(revoke.status, 200);
  assert.equal(db.getUserById(customer.user.id)?.isNotriPro, false);
  assert.ok(notifications.some(item => item.recipient === customer.user.id && item.message.includes('gỡ')));
});
