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

test('admin can create and users can redeem NOTRI 30-day and custom-duration coupons without downgrading PRO', async t => {
  const { db, createUser } = setup();
  t.after(() => db.close());
  const buyer = createUser('stdcouponuser');
  const proBuyer = createUser('probuyer');
  db.provisionAdmin('tieradmin', password);
  const admin = db.loginUser({ identifier: 'tieradmin', password });

  assert.equal(db.notriCoupons.create('NOTRI30TEST', admin.user.id, 5, 'notri', 30).outcome, 'created');
  assert.equal(db.notriCoupons.create('NOTRI7VIP', admin.user.id, 2, 'notri', 7).outcome, 'created');
  assert.equal(db.notriCoupons.create('BADTIER', admin.user.id, 2, 'enterprise', 30).outcome, 'invalid');
  assert.equal(db.notriCoupons.create('BADDAYS', admin.user.id, 2, 'notri', 0).outcome, 'invalid');

  const overview = db.notriCoupons.adminOverview();
  const c30 = overview.coupons.find(item => item.code === 'NOTRI30TEST');
  const c7 = overview.coupons.find(item => item.code === 'NOTRI7VIP');
  assert.equal(c30?.tier, 'notri');
  assert.equal(c30?.durationDays, 30);
  assert.equal(c7?.tier, 'notri');
  assert.equal(c7?.durationDays, 7);

  const now = Date.now();
  const redeemed = db.notriCoupons.redeem(buyer.user.id, 'notri30test', now);
  assert.equal(redeemed.outcome, 'redeemed');
  if (redeemed.outcome === 'redeemed') {
    assert.equal(redeemed.tier, 'notri');
    assert.equal(redeemed.durationDays, 30);
  }
  const freshBuyer = db.getUserById(buyer.user.id)!;
  assert.equal(freshBuyer.isNotri, true);
  assert.equal(freshBuyer.isNotriPro, false);
  assert.ok(Date.parse(freshBuyer.notriExpiresAt!) >= now + 29 * 86_400_000);
  assert.ok(Date.parse(freshBuyer.notriExpiresAt!) <= now + 31 * 86_400_000);

  // Active PRO user cannot redeem a NOTRI coupon (no downgrade)
  db.grantNotriSubscription(proBuyer.user.id, 1, 'notri_pro');
  assert.equal(db.notriCoupons.redeem(proBuyer.user.id, 'NOTRI30TEST', now).outcome, 'already-pro');
});

test('legacy single-tier notri_coupons table migrates safely preserving existing rows and redemptions', async t => {
  const { DatabaseSync } = await import('node:sqlite');
  const { NotriCoupons } = await import('./notriCoupons.ts');
  const rawDb = new DatabaseSync(':memory:');
  t.after(() => rawDb.close());
  rawDb.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      username TEXT,
      display_name TEXT,
      notri_tier TEXT,
      notri_expires_at INTEGER,
      updated_at TEXT,
      is_admin INTEGER DEFAULT 0
    );
    INSERT INTO users(id, username, display_name) VALUES('u1', 'legacyuser', 'Legacy User');
    CREATE TABLE notri_coupons (
      code TEXT PRIMARY KEY,
      tier TEXT NOT NULL CHECK(tier='notri_pro'),
      duration_days INTEGER NOT NULL CHECK(duration_days=365),
      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
      max_redemptions INTEGER NOT NULL DEFAULT 10,
      created_at TEXT NOT NULL,
      created_by TEXT
    );
    CREATE TABLE notri_coupon_redemptions (
      coupon_code TEXT NOT NULL REFERENCES notri_coupons(code),
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      redeemed_at TEXT NOT NULL,
      PRIMARY KEY(coupon_code,user_id)
    );
    INSERT INTO notri_coupons VALUES('LEGACYPRO','notri_pro',365,1,10,'2026-01-01T00:00:00.000Z',NULL);
    INSERT INTO notri_coupon_redemptions VALUES('LEGACYPRO','u1','2026-01-02T00:00:00.000Z');
  `);
  rawDb.exec('PRAGMA foreign_keys = ON');
  const store = new NotriCoupons(rawDb);
  assert.equal(store.create('NEWNOTRI30', 'admin1', 5, 'notri', 30).outcome, 'created');
  const legacyRow = store.adminOverview().coupons.find(item => item.code === 'LEGACYPRO');
  assert.equal(legacyRow?.tier, 'notri_pro');
  assert.equal(legacyRow?.durationDays, 365);
  assert.equal(legacyRow?.redemptionCount, 1);
  const fkState = rawDb.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number };
  assert.equal(fkState.foreign_keys, 1);
});
