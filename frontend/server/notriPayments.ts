import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import qrcode from 'qrcode-generator';
import {
  NOTRI_DAYS, NOTRI_PRICE_VND, NOTRI_PRO_DAYS, NOTRI_PRO_PRICE_VND,
  type NotriOrder, type NotriPlan,
} from '../src/types/notriPayment.ts';

const ORDER_TTL_MS = 15 * 60_000;
const DAY_MS = 86_400_000;
const CODE = /\bANVA[A-F0-9]{12}\b/g;

const SUPPORTED_BANKS: Record<string, string> = {
  '546034': 'Cake by VPBank',
  '970436': 'Vietcombank',
};

export function bankConfig(env: NodeJS.ProcessEnv = process.env) {
  if (env.NOTRI_PAYMENTS_ENABLED !== 'true') return null;
  const bin = env.NOTRI_BANK_BIN?.trim() ?? '';
  const bankName = SUPPORTED_BANKS[bin];
  if (!bankName) return null;
  const accountNumber = env.NOTRI_ACCOUNT_NUMBER?.trim();
  const accountName = env.NOTRI_ACCOUNT_NAME?.trim();
  const secret = env.NOTRI_CREDIT_SECRET?.trim();
  if (!accountNumber || !/^\d{6,19}$/.test(accountNumber) ||
      !accountName || accountName.length > 100 || !secret || !/^[0-9a-f]{64}$/i.test(secret)) return null;
  const destination = createHash('sha256').update(bin + '/' + accountNumber).digest('hex');
  return { bin, bankName, accountNumber, accountName, secret, destination };
}

type Bank = NonNullable<ReturnType<typeof bankConfig>>;
type StoredOrder = {
  code: string; user_id: string; destination: string; amount: number;
  tier: NotriPlan; duration_days: number;
  created_at: number; expires_at: number; valid_until: number | null; review: number;
};

/** Normalized by the trusted server-side bank connector after bank verification. */
export interface BankCredit {
  transactionId: string;
  bin: string;
  accountNumber: string;
  direction: 'credit';
  status: 'booked';
  currency: 'VND';
  amount: number;
  description: string;
  bookedAt: number;
}

export function transferPayload(bank: Bank, code: string, amount: number) {
  const field = (id: string, value: string) => id + String(value.length).padStart(2, '0') + value;
  const accountInfo = field('00', 'A000000727') + field('01', field('00', bank.bin) + field('01', bank.accountNumber)) + field('02', 'QRIBFTTA');
  const additionalData = field('08', code);
  const payload = field('00', '01') + field('01', '12') + field('38', accountInfo) +
    field('53', '704') + field('54', String(amount)) + field('58', 'VN') + field('62', additionalData) + '6304';
  let crc = 0xffff;
  for (const byte of Buffer.from(payload, 'ascii')) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return payload + crc.toString(16).toUpperCase().padStart(4, '0');
}

function renderOrder(order: StoredOrder, bank: Bank, now: number, includeQr = false): NotriOrder {
  const base = { code: order.code, amount: order.amount, tier: order.tier, durationDays: order.duration_days,
    expiresAt: order.expires_at, serverTime: now };
  if (order.valid_until) return { ...base, status: 'paid', validUntil: new Date(order.valid_until).toISOString() };
  if (order.review || order.destination !== bank.destination) return { ...base, status: 'review' };
  if (now >= order.expires_at) return { ...base, status: 'expired' };
  if (!includeQr) return { ...base, status: 'pending' };
  const qr = qrcode(0, 'M');
  qr.addData(transferPayload(bank, order.code, order.amount));
  qr.make();
  return {
    ...base, status: 'pending',
    transfer: {
      bankName: bank.bankName, accountNumber: bank.accountNumber,
      accountName: bank.accountName, qrImage: qr.createDataURL(8, 32),
    },
  };
}

export class NotriPayments {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
    db.exec(`
      CREATE TABLE IF NOT EXISTS notri_orders (
        code TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id),
        destination TEXT NOT NULL,
        amount INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        valid_until INTEGER,
        review INTEGER NOT NULL DEFAULT 0,
        tier TEXT NOT NULL DEFAULT 'notri',
        duration_days INTEGER NOT NULL DEFAULT 30
      );
      CREATE INDEX IF NOT EXISTS idx_notri_owner ON notri_orders(user_id, expires_at DESC);
      CREATE TABLE IF NOT EXISTS notri_receipts (
        destination TEXT NOT NULL,
        transaction_id TEXT NOT NULL,
        code TEXT NOT NULL REFERENCES notri_orders(code),
        amount INTEGER NOT NULL,
        booked_at INTEGER NOT NULL,
        outcome TEXT NOT NULL,
        PRIMARY KEY(destination, transaction_id)
      );
    `);
    const columns = this.db.prepare('PRAGMA table_info(notri_orders)').all() as Array<{ name: string }>;
    if (!columns.some(column => column.name === 'tier')) this.db.exec("ALTER TABLE notri_orders ADD COLUMN tier TEXT NOT NULL DEFAULT 'notri'");
    if (!columns.some(column => column.name === 'duration_days')) this.db.exec('ALTER TABLE notri_orders ADD COLUMN duration_days INTEGER NOT NULL DEFAULT 30');
  }

  private atomic<T>(action: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = action();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  create(userId: string, bank: Bank, now = Date.now(), tier: NotriPlan = 'notri'): NotriOrder | null {
    const durationDays = tier === 'notri_pro' ? NOTRI_PRO_DAYS : NOTRI_DAYS;
    const amount = tier === 'notri_pro' ? NOTRI_PRO_PRICE_VND : NOTRI_PRICE_VND;
    const order = this.atomic(() => {
      const pro = this.db.prepare("SELECT 1 FROM users WHERE id=? AND notri_tier='notri_pro' AND notri_expires_at>?").get(userId, now);
      if (pro && tier !== 'notri_pro') return null;
      const current = this.db.prepare(`SELECT * FROM notri_orders WHERE user_id=? AND destination=? AND expires_at>?
        AND valid_until IS NULL AND tier=? ORDER BY expires_at DESC LIMIT 1`).get(userId, bank.destination, now, tier) as StoredOrder | undefined;
      if (current) return current;
      const code = 'ANVA' + randomBytes(6).toString('hex').toUpperCase();
      this.db.prepare(`INSERT INTO notri_orders(code,user_id,destination,amount,created_at,expires_at,tier,duration_days)
        VALUES(?,?,?,?,?,?,?,?)`).run(code, userId, bank.destination, amount, now, now + ORDER_TTL_MS, tier, durationDays);
      return this.db.prepare('SELECT * FROM notri_orders WHERE code=?').get(code) as StoredOrder;
    });
    return order ? renderOrder(order, bank, now, true) : null;
  }

  find(userId: string, code: string, bank: Bank, now = Date.now()) {
    const order = this.db.prepare('SELECT * FROM notri_orders WHERE code=? AND user_id=?')
      .get(code, userId) as StoredOrder | undefined;
    return order ? renderOrder(order, bank, now) : null;
  }

  hasActivePendingOrder(destination: string, now = Date.now(), graceMs = 15 * 60_000): boolean {
    const row = this.db.prepare(
      'SELECT 1 FROM notri_orders WHERE destination=? AND valid_until IS NULL AND review=0 AND expires_at>? LIMIT 1'
    ).get(destination, now - graceMs);
    return Boolean(row);
  }

  /** Only called after authenticating the credit. Never match on display name or on amount alone. */
  settle(bank: Bank, credit: BankCredit, now = Date.now()) {
    if (!credit || credit.bin !== bank.bin || credit.accountNumber !== bank.accountNumber ||
        credit.direction !== 'credit' || credit.status !== 'booked' || credit.currency !== 'VND' ||
        !Number.isSafeInteger(credit.amount) || credit.amount <= 0 ||
        !Number.isSafeInteger(credit.bookedAt) || credit.bookedAt > now ||
        typeof credit.transactionId !== 'string' || !/^[A-Za-z0-9._:/-]{1,128}$/.test(credit.transactionId) ||
        typeof credit.description !== 'string' || credit.description.length > 1024) return { outcome: 'invalid' };
    const codes = credit.description.toUpperCase().match(CODE);
    if (codes?.length !== 1) return { outcome: 'unmatched' };
    const code = codes[0];
    return this.atomic(() => this.applyCredit(bank, credit, code, now));
  }

  private applyCredit(bank: Bank, credit: BankCredit, code: string, now: number) {
      const receipt = this.db.prepare('SELECT 1 FROM notri_receipts WHERE destination=? AND transaction_id=?')
        .get(bank.destination, credit.transactionId);
      if (receipt) return { outcome: 'duplicate' };
      const order = this.db.prepare('SELECT * FROM notri_orders WHERE code=? AND destination=?')
        .get(code, bank.destination) as StoredOrder | undefined;
      if (!order) return { outcome: 'unmatched' };
      const user = this.db.prepare('SELECT notri_tier, notri_expires_at FROM users WHERE id=?')
        .get(order.user_id) as { notri_tier: string | null; notri_expires_at: number | null };
      const expires = user.notri_expires_at ?? 0;
      const outcome = order.valid_until ? 'already-paid'
        : credit.amount !== order.amount ? 'amount'
        : credit.bookedAt < order.created_at || credit.bookedAt >= order.expires_at ? 'outside-window'
        : order.tier === 'notri' && user.notri_tier === 'notri_pro' && expires > now ? 'pro'
        : 'paid';
      this.db.prepare('INSERT INTO notri_receipts(destination,transaction_id,code,amount,booked_at,outcome) VALUES(?,?,?,?,?,?)')
        .run(bank.destination, credit.transactionId, code, credit.amount, credit.bookedAt, outcome);
      if (outcome !== 'paid') {
        if (!order.valid_until) this.db.prepare('UPDATE notri_orders SET review=1 WHERE code=?').run(code);
        return { outcome };
      }
      const until = Math.max(now, expires) + order.duration_days * DAY_MS;
      this.db.prepare('UPDATE users SET notri_tier=?, notri_expires_at=?, updated_at=? WHERE id=?')
        .run(order.tier, until, new Date(now).toISOString(), order.user_id);
      this.db.prepare('UPDATE notri_orders SET valid_until=?, review=0 WHERE code=?').run(until, code);
      return { outcome, userId: order.user_id };
  }
}
