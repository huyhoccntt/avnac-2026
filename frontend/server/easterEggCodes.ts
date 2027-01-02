import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { getEasterEgg, normalizeEasterCode } from '../src/data/easterEggs.ts';

export const EASTER_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const EASTER_MAX_XP_REWARD = 1000;
export const EASTER_MAX_REDEMPTIONS = 100_000;
export const EASTER_FAILED_ATTEMPT_LIMIT = 5;
export const EASTER_FAILED_ATTEMPT_WINDOW_MS = 10 * 60 * 1000;

export type EasterRedeemResult =
  | { outcome: 'redeemed'; eggId: string; xpReward: number; unlockedEggIds: string[] }
  | { outcome: 'rate-limited'; retryAfterMs: number }
  | { outcome: 'invalid' | 'inactive' | 'expired' | 'exhausted' | 'already-used' | 'already-owned'; eggId?: string };

export interface EasterCodeInput {
  code?: unknown;
  eggId?: unknown;
  xpReward?: unknown;
  maxRedemptions?: unknown;
  expiresAt?: unknown;
  note?: unknown;
}

export type EasterCreateResult =
  | { outcome: 'created'; code: string }
  | { outcome: 'exists' | 'invalid' };

export interface EasterAdminCodeRow {
  code: string;
  eggId: string;
  xpReward: number;
  maxRedemptions: number;
  redemptionCount: number;
  active: boolean;
  expiresAt: string | null;
  note: string | null;
  createdAt: string;
  recentRedeemers: Array<{ username: string; displayName: string; redeemedAt: string }>;
}

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return Number.isInteger(value) && Number(value) >= min && Number(value) <= max;
}

export function generateEasterCode(prefix = 'ANVA', length = 6): string {
  let suffix = '';
  for (let i = 0; i < length; i += 1) {
    suffix += EASTER_CODE_ALPHABET[crypto.randomInt(EASTER_CODE_ALPHABET.length)];
  }
  return `${prefix}-${suffix}`;
}

/**
 * Admin-issued Easter egg giftcodes. Each account may redeem a given code once,
 * and each Easter egg (badge) can only be unlocked once per account.
 */
export class EasterEggCodes {
  private readonly db: DatabaseSync;
  private readonly failedAttempts = new Map<string, { count: number; windowStart: number }>();

  constructor(db: DatabaseSync) {
    this.db = db;
    db.exec(`CREATE TABLE IF NOT EXISTS easter_egg_codes (
        code TEXT PRIMARY KEY,
        egg_id TEXT NOT NULL,
        xp_reward INTEGER NOT NULL DEFAULT 0,
        max_redemptions INTEGER NOT NULL DEFAULT 1,
        active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
        expires_at INTEGER,
        note TEXT,
        created_at TEXT NOT NULL,
        created_by TEXT
      );
      CREATE TABLE IF NOT EXISTS easter_egg_redemptions (
        code TEXT NOT NULL REFERENCES easter_egg_codes(code) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        egg_id TEXT NOT NULL,
        xp_awarded INTEGER NOT NULL DEFAULT 0,
        redeemed_at TEXT NOT NULL,
        PRIMARY KEY(code,user_id)
      );
      CREATE INDEX IF NOT EXISTS idx_easter_redemptions_code ON easter_egg_redemptions(code,redeemed_at DESC);
      CREATE TABLE IF NOT EXISTS user_easter_eggs (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        egg_id TEXT NOT NULL,
        unlocked_at TEXT NOT NULL,
        source_code TEXT,
        PRIMARY KEY(user_id,egg_id)
      );`);
  }

  private registerFailure(userId: string, now: number): void {
    const entry = this.failedAttempts.get(userId);
    if (!entry || now - entry.windowStart >= EASTER_FAILED_ATTEMPT_WINDOW_MS) {
      this.failedAttempts.set(userId, { count: 1, windowStart: now });
    } else {
      entry.count += 1;
    }
    if (this.failedAttempts.size > 5000) {
      for (const [key, value] of this.failedAttempts) {
        if (now - value.windowStart >= EASTER_FAILED_ATTEMPT_WINDOW_MS) this.failedAttempts.delete(key);
      }
    }
  }

  private lockedFor(userId: string, now: number): number {
    const entry = this.failedAttempts.get(userId);
    if (!entry) return 0;
    const elapsed = now - entry.windowStart;
    if (elapsed >= EASTER_FAILED_ATTEMPT_WINDOW_MS) {
      this.failedAttempts.delete(userId);
      return 0;
    }
    return entry.count >= EASTER_FAILED_ATTEMPT_LIMIT ? EASTER_FAILED_ATTEMPT_WINDOW_MS - elapsed : 0;
  }

  redeem(userId: string, rawCode: unknown, now = Date.now()): EasterRedeemResult {
    const retryAfterMs = this.lockedFor(userId, now);
    if (retryAfterMs > 0) return { outcome: 'rate-limited', retryAfterMs };

    const code = normalizeEasterCode(rawCode);
    if (!code || !userId) {
      this.registerFailure(userId, now);
      return { outcome: 'invalid' };
    }

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const row = this.db
        .prepare('SELECT egg_id,xp_reward,max_redemptions,active,expires_at FROM easter_egg_codes WHERE code=?')
        .get(code) as
        | { egg_id: string; xp_reward: number; max_redemptions: number; active: number; expires_at: number | null }
        | undefined;
      const egg = row ? getEasterEgg(row.egg_id) : null;
      if (!row || !egg) {
        this.db.exec('COMMIT');
        this.registerFailure(userId, now);
        return { outcome: 'invalid' };
      }
      if (!row.active) { this.db.exec('COMMIT'); return { outcome: 'inactive', eggId: egg.id }; }
      if (row.expires_at !== null && row.expires_at <= now) {
        this.db.exec('COMMIT'); return { outcome: 'expired', eggId: egg.id };
      }
      if (this.db.prepare('SELECT 1 FROM easter_egg_redemptions WHERE code=? AND user_id=? LIMIT 1').get(code, userId)) {
        this.db.exec('COMMIT'); return { outcome: 'already-used', eggId: egg.id };
      }
      if (this.db.prepare('SELECT 1 FROM user_easter_eggs WHERE user_id=? AND egg_id=? LIMIT 1').get(userId, egg.id)) {
        this.db.exec('COMMIT'); return { outcome: 'already-owned', eggId: egg.id };
      }
      const used = Number(
        (this.db.prepare('SELECT COUNT(*) AS count FROM easter_egg_redemptions WHERE code=?').get(code) as { count: number }).count
      );
      if (used >= row.max_redemptions) { this.db.exec('COMMIT'); return { outcome: 'exhausted', eggId: egg.id }; }
      if (!this.db.prepare('SELECT 1 FROM users WHERE id=?').get(userId)) {
        this.db.exec('COMMIT'); return { outcome: 'invalid' };
      }

      const at = new Date(now).toISOString();
      const xpReward = Math.max(0, Math.min(EASTER_MAX_XP_REWARD, Math.floor(row.xp_reward)));
      this.db
        .prepare('INSERT INTO easter_egg_redemptions(code,user_id,egg_id,xp_awarded,redeemed_at) VALUES(?,?,?,?,?)')
        .run(code, userId, egg.id, xpReward, at);
      this.db
        .prepare('INSERT INTO user_easter_eggs(user_id,egg_id,unlocked_at,source_code) VALUES(?,?,?,?)')
        .run(userId, egg.id, at, code);
      if (xpReward > 0) {
        this.db.prepare('UPDATE users SET xp = ROUND(COALESCE(xp, 0) + ?, 2) WHERE id = ?').run(xpReward, userId);
      }
      this.db.exec('COMMIT');
      this.failedAttempts.delete(userId);
      return { outcome: 'redeemed', eggId: egg.id, xpReward, unlockedEggIds: this.listUserEggIds(userId) };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  listUserEggs(userId: string): Array<{ eggId: string; unlockedAt: string }> {
    if (!userId) return [];
    const rows = this.db
      .prepare('SELECT egg_id AS eggId, unlocked_at AS unlockedAt FROM user_easter_eggs WHERE user_id=? ORDER BY unlocked_at ASC')
      .all(userId) as Array<{ eggId: string; unlockedAt: string }>;
    return rows.filter((row) => getEasterEgg(row.eggId) !== null);
  }

  listUserEggIds(userId: string): string[] {
    return this.listUserEggs(userId).map((row) => row.eggId);
  }

  create(input: EasterCodeInput, creatorId: string, now = Date.now()): EasterCreateResult {
    const egg = getEasterEgg(input.eggId);
    const requested = typeof input.code === 'string' && input.code.trim() ? normalizeEasterCode(input.code) : null;
    if (typeof input.code === 'string' && input.code.trim() && !requested) return { outcome: 'invalid' };
    const xpReward = input.xpReward === undefined ? egg?.defaultXp ?? 0 : input.xpReward;
    const maxRedemptions = input.maxRedemptions === undefined ? 1 : input.maxRedemptions;
    if (!egg || !isIntInRange(xpReward, 0, EASTER_MAX_XP_REWARD) || !isIntInRange(maxRedemptions, 1, EASTER_MAX_REDEMPTIONS)) {
      return { outcome: 'invalid' };
    }
    let expiresAt: number | null = null;
    if (input.expiresAt !== undefined && input.expiresAt !== null && input.expiresAt !== '') {
      const parsed = typeof input.expiresAt === 'number' ? input.expiresAt : Date.parse(String(input.expiresAt));
      if (!Number.isFinite(parsed) || parsed <= now) return { outcome: 'invalid' };
      expiresAt = Math.floor(parsed);
    }
    const note = typeof input.note === 'string' ? input.note.trim().slice(0, 120) || null : null;
    const insert = this.db.prepare(
      'INSERT INTO easter_egg_codes(code,egg_id,xp_reward,max_redemptions,active,expires_at,note,created_at,created_by) VALUES(?,?,?,?,1,?,?,?,?)'
    );
    const createdAt = new Date(now).toISOString();
    if (requested) {
      try {
        insert.run(requested, egg.id, xpReward, maxRedemptions, expiresAt, note, createdAt, creatorId);
        return { outcome: 'created', code: requested };
      } catch {
        return { outcome: 'exists' };
      }
    }
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const generated = generateEasterCode();
      try {
        insert.run(generated, egg.id, xpReward, maxRedemptions, expiresAt, note, createdAt, creatorId);
        return { outcome: 'created', code: generated };
      } catch {
        // collision — retry with a fresh random code
      }
    }
    return { outcome: 'exists' };
  }

  setActive(rawCode: unknown, active: unknown): boolean {
    const code = normalizeEasterCode(rawCode);
    if (!code || typeof active !== 'boolean') return false;
    return Number(this.db.prepare('UPDATE easter_egg_codes SET active=? WHERE code=?').run(active ? 1 : 0, code).changes) === 1;
  }

  setMaxRedemptions(rawCode: unknown, maxRedemptions: unknown): boolean {
    const code = normalizeEasterCode(rawCode);
    if (!code || !isIntInRange(maxRedemptions, 1, EASTER_MAX_REDEMPTIONS)) return false;
    return Number(this.db.prepare('UPDATE easter_egg_codes SET max_redemptions=? WHERE code=?').run(maxRedemptions, code).changes) === 1;
  }

  adminOverview(): { codes: EasterAdminCodeRow[]; unlockCounts: Record<string, number> } {
    const rows = this.db.prepare(`SELECT c.code, c.egg_id AS eggId, c.xp_reward AS xpReward, c.max_redemptions AS maxRedemptions,
        c.active, c.expires_at AS expiresAt, c.note, c.created_at AS createdAt, COUNT(r.user_id) AS redemptionCount
      FROM easter_egg_codes c LEFT JOIN easter_egg_redemptions r ON r.code=c.code
      GROUP BY c.code ORDER BY c.created_at DESC LIMIT 500`).all() as Array<{
        code: string; eggId: string; xpReward: number; maxRedemptions: number; active: number;
        expiresAt: number | null; note: string | null; createdAt: string; redemptionCount: number;
      }>;
    const recentStmt = this.db.prepare(`SELECT u.username, u.display_name AS displayName, r.redeemed_at AS redeemedAt
      FROM easter_egg_redemptions r JOIN users u ON u.id=r.user_id WHERE r.code=? ORDER BY r.redeemed_at DESC LIMIT 5`);
    const codes = rows.map((row) => ({
      code: row.code,
      eggId: row.eggId,
      xpReward: Number(row.xpReward),
      maxRedemptions: Number(row.maxRedemptions),
      redemptionCount: Number(row.redemptionCount),
      active: Boolean(row.active),
      expiresAt: row.expiresAt === null ? null : new Date(Number(row.expiresAt)).toISOString(),
      note: row.note,
      createdAt: row.createdAt,
      recentRedeemers: recentStmt.all(row.code) as Array<{ username: string; displayName: string; redeemedAt: string }>,
    }));
    const unlockRows = this.db.prepare('SELECT egg_id AS eggId, COUNT(*) AS count FROM user_easter_eggs GROUP BY egg_id').all() as Array<{
      eggId: string; count: number;
    }>;
    const unlockCounts: Record<string, number> = {};
    for (const row of unlockRows) unlockCounts[row.eggId] = Number(row.count);
    return { codes, unlockCounts };
  }
}
