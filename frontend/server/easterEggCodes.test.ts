import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import express from 'express';
import { AccountDatabase } from './accountDatabase.ts';
import { createAccountApiRouter } from './accountAuthRoutes.ts';
import { parseEasterChatCommand } from '../src/data/easterEggs.ts';

const password = 'LongPassword!123';

function setup() {
  const db = new AccountDatabase({ dbPath: ':memory:' });
  const createUser = (username: string) =>
    db.registerUser({
      username,
      email: `${username}@example.com`,
      password,
      displayName: username,
    });
  return { db, createUser };
}

test('parseEasterChatCommand parses /code, /ma, /mã and ignores normal chat', () => {
  assert.deepEqual(parseEasterChatCommand('/code anva-7k2q'), { isCommand: true, code: 'ANVA-7K2Q' });
  assert.deepEqual(parseEasterChatCommand('/ma  EVENT_2027 '), { isCommand: true, code: 'EVENT_2027' });
  assert.deepEqual(parseEasterChatCommand('/mã bad!'), { isCommand: true, code: null });
  assert.deepEqual(parseEasterChatCommand('/code'), { isCommand: true, code: null });
  assert.deepEqual(parseEasterChatCommand('xin chào mọi người'), { isCommand: false, code: null });
});

test('EasterEggCodes enforces 1 redemption per ID, max slots, XP grant, and duplicate badge protection', (t) => {
  const { db, createUser } = setup();
  t.after(() => db.close());

  const admin = createUser('admin_egg');
  const alice = createUser('alice_egg');
  const bob = createUser('bob_egg');
  const carol = createUser('carol_egg');

  const created = db.easterEggs.create(
    { code: 'ANVA-GOLD', eggId: 'golden_egg', xpReward: 25, maxRedemptions: 2, note: 'Discord drop' },
    admin.user.id
  );
  assert.deepEqual(created, { outcome: 'created', code: 'ANVA-GOLD' });

  // Alice redeems successfully
  const r1 = db.easterEggs.redeem(alice.user.id, 'anva-gold');
  assert.equal(r1.outcome, 'redeemed');
  assert.equal(r1.eggId, 'golden_egg');
  assert.equal(r1.xpReward, 25);
  assert.deepEqual(r1.unlockedEggIds, ['golden_egg']);
  assert.equal(db.getUserById(alice.user.id)!.xp, 25);

  // Alice cannot reuse the same code
  assert.equal(db.easterEggs.redeem(alice.user.id, 'ANVA-GOLD').outcome, 'already-used');

  // Alice cannot unlock the same egg again with a different code
  const alt = db.easterEggs.create({ eggId: 'golden_egg', xpReward: 50, maxRedemptions: 5 }, admin.user.id);
  assert.equal(alt.outcome, 'created');
  assert.equal(db.easterEggs.redeem(alice.user.id, alt.code).outcome, 'already-owned');

  // Bob takes slot 2, Carol hits exhausted
  assert.equal(db.easterEggs.redeem(bob.user.id, 'ANVA-GOLD').outcome, 'redeemed');
  assert.equal(db.easterEggs.redeem(carol.user.id, 'ANVA-GOLD').outcome, 'exhausted');

  // Admin expands maxRedemptions -> Carol can redeem
  assert.equal(db.easterEggs.setMaxRedemptions('ANVA-GOLD', 3), true);
  assert.equal(db.easterEggs.redeem(carol.user.id, 'ANVA-GOLD').outcome, 'redeemed');

  // Admin deactivates code
  assert.equal(db.easterEggs.setActive('ANVA-GOLD', false), true);
  const dave = createUser('dave_egg');
  assert.equal(db.easterEggs.redeem(dave.user.id, 'ANVA-GOLD').outcome, 'inactive');
});

test('EasterEggCodes rate-limits repeated invalid guesses per account', (t) => {
  const { db, createUser } = setup();
  t.after(() => db.close());
  const user = createUser('guesser');
  const now = 1_700_000_000_000;

  for (let i = 0; i < 5; i += 1) {
    assert.equal(db.easterEggs.redeem(user.user.id, `WRONG-${i}000`, now + i * 1000).outcome, 'invalid');
  }
  const blocked = db.easterEggs.redeem(user.user.id, 'WRONG-9999', now + 6000);
  assert.equal(blocked.outcome, 'rate-limited');
});

test('Admin REST routes create/manage Easter egg codes and return easterEggIds on profiles', async (t) => {
  const { db, createUser } = setup();
  t.after(() => db.close());
  const admin = createUser('boss_admin');
  const player = createUser('hunter_one');
  // Promote boss_admin directly via sqlite
  const rawDb = (db as unknown as { db: { prepare: (sql: string) => { run: (...args: unknown[]) => void } } }).db;
  rawDb.prepare('UPDATE users SET is_admin=1 WHERE id=?').run(admin.user.id);

  const app = express();
  app.use('/api', createAccountApiRouter(db));
  const server = app.listen(0);
  t.after(() => server.close());
  await once(server, 'listening');
  const port = (server.address() as { port: number }).port;
  const base = `http://127.0.0.1:${port}/api`;

  // Non-admin rejected
  const denied = await fetch(`${base}/admin/easter-eggs`, {
    headers: { Authorization: `Bearer ${player.token}` },
  });
  assert.equal(denied.status, 403);

  // Admin creates auto-generated code
  const createRes = await fetch(`${base}/admin/easter-eggs/codes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
    body: JSON.stringify({ eggId: 'anva_dragon', xpReward: 100, maxRedemptions: 5 }),
  });
  assert.equal(createRes.status, 201);
  const { code } = (await createRes.json()) as { ok: true; code: string };
  assert.match(code, /^ANVA-[A-Z0-9]{6}$/);

  // Player redeems via REST
  const redeemRes = await fetch(`${base}/easter-eggs/redeem`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${player.token}` },
    body: JSON.stringify({ code }),
  });
  assert.equal(redeemRes.status, 200);
  const redeemed = (await redeemRes.json()) as { eggId: string; xpReward: number; unlockedEggIds: string[] };
  assert.equal(redeemed.eggId, 'anva_dragon');
  assert.equal(redeemed.xpReward, 100);
  assert.deepEqual(redeemed.unlockedEggIds, ['anva_dragon']);

  // /auth/me and /profiles/:id both include easterEggIds
  const meRes = await fetch(`${base}/auth/me`, {
    headers: { Authorization: `Bearer ${player.token}` },
  });
  const meJson = (await meRes.json()) as { user: { easterEggIds: string[]; xp: number } };
  assert.deepEqual(meJson.user.easterEggIds, ['anva_dragon']);
  assert.equal(meJson.user.xp, 100);

  const profRes = await fetch(`${base}/profiles/${encodeURIComponent(player.user.id)}`, {
    headers: { Authorization: `Bearer ${admin.token}` },
  });
  const profJson = (await profRes.json()) as { profile: { easterEggIds: string[] } };
  assert.deepEqual(profJson.profile.easterEggIds, ['anva_dragon']);
});
