import { createHmac, timingSafeEqual } from 'node:crypto';
import express from 'express';
import type { AccountDatabase, AccountUserRecord } from './accountDatabase.ts';
import { bankConfig } from './notriPayments.ts';

// Private contract with Anva's bank connector. This is NOT a generic format sent by Vietnamese banks.
export function createNotriCreditRouter(db: AccountDatabase, onPaid: (user: AccountUserRecord) => void) {
  const router = express.Router();
  const bank = bankConfig();
  if (!bank) return router;
  router.post('/api/notri/bank-credit', express.raw({ type: 'application/json', limit: '4kb', inflate: false }), (req, res) => {
    const timestamp = req.get('X-Anva-Time') ?? '';
    const signature = req.get('X-Anva-Signature') ?? '';
    if (!Buffer.isBuffer(req.body) || !/^\d{13}$/.test(timestamp) ||
        Math.abs(Date.now() - Number(timestamp)) > 300_000 || !/^[a-f0-9]{64}$/i.test(signature)) {
      res.sendStatus(401);
      return;
    }
    const expected = createHmac('sha256', Buffer.from(bank.secret, 'hex'))
      .update(timestamp + '.').update(req.body).digest();
    if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) {
      res.sendStatus(401);
      return;
    }
    let credit;
    try {
      credit = JSON.parse(req.body.toString('utf8'));
    } catch {
      res.sendStatus(400);
      return;
    }
    const result = db.notriPayments.settle(bank, credit);
    if ('userId' in result && result.userId) {
      const user = db.getUserById(result.userId);
      if (user) onPaid(user);
    }
    res.status(result.outcome === 'invalid' ? 422 : 200).json({ outcome: result.outcome });
  });
  return router;
}
