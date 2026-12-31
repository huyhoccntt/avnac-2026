import type { DatabaseSync } from 'node:sqlite';

export const NOTRI_PRO_YEAR_DAYS = 365;
export const ARTISTCLUBLHU_CODE = 'ARTISTCLUBLHU';
export const DEFAULT_COUPON_MAX_REDEMPTIONS = 10;
export type CouponResult = { outcome: 'redeemed'; validUntil: string } | { outcome: 'invalid' | 'inactive' | 'exhausted' | 'already-used' | 'already-pro' };

export class NotriCoupons {
  private readonly db: DatabaseSync;
  constructor(db: DatabaseSync) {
    this.db = db;
    db.exec(`CREATE TABLE IF NOT EXISTS notri_coupons (
        code TEXT PRIMARY KEY,
        tier TEXT NOT NULL CHECK(tier='notri_pro'),
        duration_days INTEGER NOT NULL CHECK(duration_days=365),
        active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
        max_redemptions INTEGER NOT NULL DEFAULT 10,
        created_at TEXT NOT NULL,
        created_by TEXT
      );
      CREATE TABLE IF NOT EXISTS notri_coupon_redemptions (
        coupon_code TEXT NOT NULL REFERENCES notri_coupons(code),
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        redeemed_at TEXT NOT NULL,
        PRIMARY KEY(coupon_code,user_id)
      );
      CREATE INDEX IF NOT EXISTS idx_notri_redemptions_user ON notri_coupon_redemptions(user_id,redeemed_at DESC);`);
    const columns = db.prepare('PRAGMA table_info(notri_coupons)').all() as Array<{ name: string }>;
    if (!columns.some(column => column.name === 'max_redemptions')) {
      db.exec('ALTER TABLE notri_coupons ADD COLUMN max_redemptions INTEGER NOT NULL DEFAULT 10');
    }
    db.exec("INSERT OR IGNORE INTO notri_coupons(code,tier,duration_days,active,max_redemptions,created_at) VALUES('ARTISTCLUBLHU','notri_pro',365,1,10,datetime('now'))");
  }

  redeem(userId: string, rawCode: unknown, now = Date.now()): CouponResult {
    const code = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
    if (!/^[A-Z0-9][A-Z0-9_-]{3,31}$/.test(code)) return { outcome: 'invalid' };
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const coupon = this.db.prepare('SELECT duration_days,active,max_redemptions FROM notri_coupons WHERE code=?')
        .get(code) as { duration_days: number; active: number; max_redemptions: number } | undefined;
      if (!coupon) { this.db.exec('COMMIT'); return { outcome: 'invalid' }; }
      if (!coupon.active) { this.db.exec('COMMIT'); return { outcome: 'inactive' }; }
      if (this.db.prepare('SELECT 1 FROM notri_coupon_redemptions WHERE coupon_code=? AND user_id=? LIMIT 1').get(code, userId)) {
        this.db.exec('COMMIT'); return { outcome: 'already-used' };
      }
      const used = Number((this.db.prepare('SELECT COUNT(*) AS count FROM notri_coupon_redemptions WHERE coupon_code=?').get(code) as { count: number }).count);
      if (used >= coupon.max_redemptions) { this.db.exec('COMMIT'); return { outcome: 'exhausted' }; }
      const user = this.db.prepare('SELECT notri_tier,notri_expires_at FROM users WHERE id=?').get(userId) as
        { notri_tier: string | null; notri_expires_at: number | null } | undefined;
      if (!user) { this.db.exec('COMMIT'); return { outcome: 'invalid' }; }
      if (user.notri_tier === 'notri_pro' && (user.notri_expires_at ?? 0) > now) {
        this.db.exec('COMMIT'); return { outcome: 'already-pro' };
      }
      const until = Math.max(now, user.notri_expires_at ?? 0) + coupon.duration_days * 86_400_000;
      const at = new Date(now).toISOString();
      this.db.prepare('INSERT INTO notri_coupon_redemptions(coupon_code,user_id,redeemed_at) VALUES(?,?,?)').run(code, userId, at);
      this.db.prepare("UPDATE users SET notri_tier='notri_pro',notri_expires_at=?,updated_at=? WHERE id=?").run(until, at, userId);
      this.db.exec('COMMIT');
      return { outcome: 'redeemed', validUntil: new Date(until).toISOString() };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  adminOverview() {
    const couponRows = this.db.prepare(`SELECT c.code,c.active,c.max_redemptions AS maxRedemptions,c.created_at AS createdAt,
      COUNT(r.user_id) AS redemptionCount FROM notri_coupons c LEFT JOIN notri_coupon_redemptions r ON r.coupon_code=c.code
      GROUP BY c.code ORDER BY c.created_at DESC`).all() as Array<{
        code: string; active: number; maxRedemptions: number; createdAt: string; redemptionCount: number;
      }>;
    const coupons = couponRows.map(row => ({
        ...row, active: Boolean(row.active), redemptionCount: Number(row.redemptionCount), maxRedemptions: Number(row.maxRedemptions),
      }));
    const memberRows = this.db.prepare(`SELECT id,username,display_name AS displayName,notri_tier AS tier,notri_expires_at AS expiresAt
      FROM users WHERE notri_tier IN ('notri','notri_pro') AND notri_expires_at>? ORDER BY notri_expires_at DESC LIMIT 1000`)
      .all(Date.now()) as Array<{ id: string; username: string; displayName: string; tier: string; expiresAt: number }>;
    const members = memberRows.map(row => ({ ...row, expiresAt: new Date(Number(row.expiresAt)).toISOString() }));
    return { coupons, members };
  }

  create(input: unknown, creatorId: string, maxRedemptions: unknown = DEFAULT_COUPON_MAX_REDEMPTIONS): { outcome: 'created' | 'exists' | 'invalid' } {
    const code = typeof input === 'string' ? input.trim().toUpperCase() : '';
    if (!/^[A-Z0-9][A-Z0-9_-]{3,31}$/.test(code) || !Number.isInteger(maxRedemptions) || Number(maxRedemptions) < 1 || Number(maxRedemptions) > 100_000) return { outcome: 'invalid' };
    try {
      this.db.prepare("INSERT INTO notri_coupons(code,tier,duration_days,active,max_redemptions,created_at,created_by) VALUES(?,'notri_pro',365,1,?,?,?)")
        .run(code, Number(maxRedemptions), new Date().toISOString(), creatorId);
      return { outcome: 'created' };
    } catch { return { outcome: 'exists' }; }
  }

  setActive(input: unknown, active: unknown): boolean {
    const code = typeof input === 'string' ? input.trim().toUpperCase() : '';
    if (!/^[A-Z0-9][A-Z0-9_-]{3,31}$/.test(code) || typeof active !== 'boolean') return false;
    return Number(this.db.prepare('UPDATE notri_coupons SET active=? WHERE code=?').run(active ? 1 : 0, code).changes) === 1;
  }

  setMaxRedemptions(input: unknown, maxRedemptions: unknown): boolean {
    const code = typeof input === 'string' ? input.trim().toUpperCase() : '';
    if (!/^[A-Z0-9][A-Z0-9_-]{3,31}$/.test(code) || !Number.isInteger(maxRedemptions) || Number(maxRedemptions) < 1 || Number(maxRedemptions) > 100_000) return false;
    return Number(this.db.prepare('UPDATE notri_coupons SET max_redemptions=? WHERE code=?').run(Number(maxRedemptions), code).changes) === 1;
  }

  adminUserIds(): string[] {
    return (this.db.prepare('SELECT id FROM users WHERE is_admin=1').all() as Array<{ id: string }>).map(row => row.id);
  }

  revokeMembership(userId: unknown): boolean {
    if (typeof userId !== 'string' || !userId) return false;
    return Number(this.db.prepare('UPDATE users SET notri_tier=NULL,notri_expires_at=NULL,updated_at=? WHERE id=? AND notri_tier IS NOT NULL')
      .run(new Date().toISOString(), userId).changes) === 1;
  }
}
