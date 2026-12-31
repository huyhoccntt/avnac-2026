import test from 'node:test';
import assert from 'node:assert/strict';
import { AccountDatabase } from './accountDatabase.ts';

test('friend requests require the recipient to accept and can be removed', () => {
  const db = new AccountDatabase({ dbPath: ':memory:' });
  try {
    const a = db.registerUser({ username: 'alice', email: 'alice@example.com', password: 'Password123!', displayName: 'Alice' }).user.id;
    const b = db.registerUser({ username: 'bob', email: 'bob@example.com', password: 'Password123!', displayName: 'Bob' }).user.id;
    assert.equal(db.changeFriendRelation(a, a, 'request'), false);
    assert.equal(db.changeFriendRelation(a, b, 'request'), true);
    assert.equal(db.getFriendRelation(a, b), 'outgoing');
    assert.equal(db.getFriendRelation(b, a), 'incoming');
    assert.equal(db.changeFriendRelation(a, b, 'accept'), false);
    assert.equal(db.changeFriendRelation(b, a, 'accept'), true);
    assert.equal(db.getFriendRelation(a, b), 'friends');
    assert.equal(db.listFriendRelations(b)[0]?.user.id, a);
    assert.equal(db.changeFriendRelation(a, b, 'remove'), true);
    assert.equal(db.getFriendRelation(b, a), 'none');
  } finally { db.close(); }
});
