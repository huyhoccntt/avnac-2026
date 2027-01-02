import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { NotriPayments } from './notriPayments.ts';
import { NotriCoupons } from './notriCoupons.ts';
import { EasterEggCodes } from './easterEggCodes.ts';
import { NotriGmailStore } from './notriGmailStore.ts';
import { INBOX_LIMIT, type WorldNotice } from '../src/types/notification.ts';
import type { NotriStyleConfig, PresenceStatus } from '../src/types/board.ts';
import { ANVA_CONFIG, isPublicRoom, normalizeRoomCode } from '../src/config/anvaConfig.ts';
import {
  getDailyQuotaDayKey,
  IMAGE_QUOTA_WINDOW_MS,
  normalizeNotriStyle,
} from '../src/utils/notriLogic.ts';
import {
  sanitizeBoardTitle,
  sanitizeColor,
  sanitizeDisplayName,
  sanitizeIdentifierId,
  sanitizePlainText,
  sanitizeReportReason,
} from './inputSanitizer.ts';

export interface AccountUserRecord {
  id: string;
  isAdmin: boolean;
  isNotri: boolean;
  isNotriPro: boolean;
  notriExpiresAt: string | null;
  username: string;
  email: string;
  displayName: string;
  avatarId: string;
  customAvatarUrl: string | null;
  birthday: string | null;
  bioStatus: string | null;
  presenceStatus: PresenceStatus;
  profileBannerColor: string | null;
  profileBorderId: string | null;
  notriStyle: NotriStyleConfig | null;
  xp: number;
  role: 'teacher' | 'student';
  firebaseUid: string | null;
  authProvider: 'firebase' | 'local';
  hasLocalPassword?: boolean;
  createdAt: string;
  updatedAt: string;
}

import type { RiftSessionResultPayload } from './riftCloudAuth.ts';

export interface RiftSessionRecord {
  sessionId: string;
  userId: string;
  roomId: string;
  playerName: string;
  peakMass: number;
  finalMass: number;
  gameXp: number;
  gameTier: number;
  kills: number;
  deaths: number;
  durationSec: number;
  endedAt: string;
}

export interface RiftPlayerStatsRecord {
  userId: string;
  bestPeakMass: number;
  bestGameTier: number;
  totalGames: number;
  totalGameXp: number;
  totalKills: number;
  totalDurationSec: number;
  lastPlayedAt: string;
}

export interface AccountBoardSummary {
  id: string;
  roomId: string;
  title: string;
  updatedAt: string;
}

export interface AccountBoardDetail extends AccountBoardSummary {
  ownerId: string;
  documentJson: string;
}

export interface PublicRoomBoardRecord {
  roomId: string;
  title: string;
  payloadJson: string;
  updatedAt: string;
}

export interface SavedPrivateRoomSummary {
  id: string;
  roomId: string;
  title: string;
  updatedAt: string;
}

export interface SavedPrivateRoomDetail extends SavedPrivateRoomSummary {
  userId: string;
  payloadJson: string;
}

export interface ImageReportRecord {
  id: string;
  roomId: string;
  imageId: string;
  imageAuthorId: string | null;
  reporterKey: string;
  reporterName: string;
  reason: string;
  imageSnapshotMeta: string;
  createdAt: string;
}

export class PrivateRoomQuotaError extends Error {
  public readonly code = 'PRIVATE_ROOM_QUOTA_REACHED' as const;
  public readonly quota: number;
  public readonly existingRooms: SavedPrivateRoomSummary[];

  constructor(quota: number, existingRooms: SavedPrivateRoomSummary[]) {
    super(`Tài khoản chỉ được lưu tối đa ${quota} phòng riêng tư.`);
    this.name = 'PrivateRoomQuotaError';
    this.quota = quota;
    this.existingRooms = existingRooms;
  }
}

export class SavedBoardQuotaError extends Error {
  public readonly code = 'SAVED_BOARD_QUOTA_REACHED' as const;
  public readonly maxBoards: number;
  public readonly maxTotalBytes: number;

  constructor(message: string, maxBoards: number, maxTotalBytes: number) {
    super(message);
    this.name = 'SavedBoardQuotaError';
    this.maxBoards = maxBoards;
    this.maxTotalBytes = maxTotalBytes;
  }
}

interface RawUserRow {
  id: string;
  is_admin?: number;
  notri_tier?: string | null;
  notri_expires_at?: number | null;
  username: string;
  email: string;
  password_hash: string;
  display_name: string;
  avatar_id: string;
  custom_avatar_url?: string | null;
  birthday?: string | null;
  bio_status?: string | null;
  presence_status?: string | null;
  profile_banner_color?: string | null;
  profile_border_id?: string | null;
  notri_style_json?: string | null;
  xp?: number | null;
  role: string;
  firebase_uid?: string | null;
  created_at: string;
  updated_at: string;
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const REMEMBER_SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days when "Lưu đăng nhập" is checked
const REMEMBER_TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 90; // 90 days rotating quick-login token
const PASSWORD_RESET_TTL_MS = 1000 * 60 * 15; // 15 minutes
const PASSWORD_RESET_MAX_ATTEMPTS = 5;
const PASSWORD_KEYLEN = 64;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, PASSWORD_KEYLEN).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(password, salt, PASSWORD_KEYLEN);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function hashSessionToken(rawToken: string, pepper: string): string {
  return crypto.createHmac('sha256', pepper).update(rawToken).digest('hex');
}

function normalizeUserRow(row: RawUserRow): AccountUserRecord {
  const firebaseUid = row.firebase_uid ?? null;
  const expiresMs =
    typeof row.notri_expires_at === 'number' && Number.isFinite(row.notri_expires_at)
      ? row.notri_expires_at
      : null;
  const rawTier = typeof row.notri_tier === 'string' ? row.notri_tier.trim().toLowerCase() : '';
  const hasActiveNotri = Boolean(
    (rawTier === 'notri' || rawTier === 'notri_pro') && expiresMs !== null && expiresMs > Date.now()
  );
  const isNotriPro = hasActiveNotri && rawTier === 'notri_pro';
  const isNotri = hasActiveNotri;
  const rawPresence = typeof row.presence_status === 'string' ? row.presence_status.trim().toLowerCase() : 'online';
  const presenceStatus: PresenceStatus =
    rawPresence === 'idle' || rawPresence === 'dnd' || rawPresence === 'invisible'
      ? rawPresence
      : 'online';

  let parsedNotriStyle: NotriStyleConfig | null = null;
  if (typeof row.notri_style_json === 'string' && row.notri_style_json.trim().length > 0) {
    try {
      const parsed = JSON.parse(row.notri_style_json);
      if (parsed && typeof parsed === 'object') {
        parsedNotriStyle = normalizeNotriStyle(parsed as Partial<NotriStyleConfig>);
      }
    } catch {
      parsedNotriStyle = null;
    }
  }

  return {
    id: row.id,
    isAdmin: Boolean(row.is_admin),
    isNotri,
    isNotriPro,
    notriExpiresAt: hasActiveNotri && expiresMs ? new Date(expiresMs).toISOString() : null,
    username: row.username,
    email: row.email,
    displayName: row.display_name,
    avatarId: row.avatar_id,
    customAvatarUrl:
      typeof row.custom_avatar_url === 'string' && row.custom_avatar_url.trim().length > 0
        ? row.custom_avatar_url
        : null,
    birthday:
      typeof row.birthday === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.birthday.trim())
        ? row.birthday.trim()
        : null,
    bioStatus:
      typeof row.bio_status === 'string' && row.bio_status.trim().length > 0
        ? row.bio_status.trim()
        : null,
    presenceStatus,
    profileBannerColor:
      typeof row.profile_banner_color === 'string' && /^#[0-9a-fA-F]{6}$/.test(row.profile_banner_color.trim())
        ? row.profile_banner_color.trim().toUpperCase()
        : null,
    profileBorderId:
      typeof row.profile_border_id === 'string' && row.profile_border_id.trim().length > 0
        ? row.profile_border_id.trim()
        : null,
    notriStyle: parsedNotriStyle,
    xp:
      typeof row.xp === 'number' && Number.isFinite(row.xp) && row.xp > 0
        ? Math.round(row.xp * 100) / 100
        : 0,
    role: row.role === 'teacher' ? 'teacher' : 'student',
    firebaseUid,
    authProvider: firebaseUid ? 'firebase' : 'local',
    hasLocalPassword:
      typeof row.password_hash === 'string' && row.password_hash.startsWith('scrypt$'),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function validateUsername(raw: string): string | null {
  const clean = raw.trim().toLowerCase();
  if (clean.length < 3 || clean.length > 24) return null;
  if (!/^[a-z0-9_.-]+$/.test(clean)) return null;
  return clean;
}

export function validateEmail(raw: string): string | null {
  const clean = raw.trim().toLowerCase();
  if (clean.length < 5 || clean.length > 120) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return null;
  return clean;
}

export class AccountDatabase {
  readonly notriPayments: NotriPayments;
  readonly notriCoupons: NotriCoupons;
  readonly notriGmail: NotriGmailStore;
  readonly easterEggs: EasterEggCodes;
  private db: DatabaseSync;
  private dbPath: string;
  private tokenPepper: string;
  public lastBackupPath: string | null = null;

  constructor(options?: { dbPath?: string; tokenPepper?: string }) {
    const resolvedPath =
      options?.dbPath === ':memory:'
        ? ':memory:'
        : path.resolve(
            options?.dbPath ||
              process.env.APP_DB_PATH ||
              process.env.VPS_DB_PATH ||
              './data/anva-world.db'
          );

    if (resolvedPath !== ':memory:') {
      fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    }

    this.dbPath = resolvedPath;
    this.tokenPepper =
      options?.tokenPepper ||
      process.env.APP_AUTH_SECRET ||
      process.env.VPS_AUTH_SECRET ||
      crypto.randomBytes(32).toString('hex');

    this.db = new DatabaseSync(resolvedPath);
    this.initSchema();
    this.notriPayments = new NotriPayments(this.db);
    this.notriCoupons = new NotriCoupons(this.db);
    this.notriGmail = new NotriGmailStore(this.db);
    this.easterEggs = new EasterEggCodes(this.db);
  }

  public getDbPath(): string {
    return this.dbPath;
  }

  private backupBeforeMigration(): void {
    if (this.dbPath === ':memory:' || !fs.existsSync(this.dbPath)) return;
    try {
      const stat = fs.statSync(this.dbPath);
      if (stat.size === 0) return;
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupFile = `${this.dbPath}.bak.${stamp}`;
      fs.copyFileSync(this.dbPath, backupFile);
      this.lastBackupPath = backupFile;
    } catch {
      // Non-fatal if filesystem is read-only during tests
    }
  }

  private initSchema(): void {
    const existingTables = new Set(
      (
        this.db
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
          .all() as Array<{ name: string }>
      ).map((r) => r.name)
    );
    const needsMigration =
      existingTables.size > 0 &&
      (!existingTables.has('private_room_passwords') ||
        !existingTables.has('public_room_boards') ||
        !existingTables.has('saved_private_rooms') ||
        !existingTables.has('image_reports') ||
        !existingTables.has('image_hearts'));
    if (needsMigration) {
      this.backupBeforeMigration();
    }

    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        display_name TEXT NOT NULL,
        avatar_id TEXT NOT NULL DEFAULT 'nian',
        custom_avatar_url TEXT,
        birthday TEXT,
        bio_status TEXT,
        presence_status TEXT NOT NULL DEFAULT 'online',
        profile_banner_color TEXT,
        profile_border_id TEXT,
        notri_style_json TEXT,
        xp REAL NOT NULL DEFAULT 0,
        role TEXT NOT NULL DEFAULT 'student',
        is_admin INTEGER NOT NULL DEFAULT 0,
        notri_tier TEXT,
        notri_expires_at INTEGER,
        firebase_uid TEXT,
        max_saved_private_rooms INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

      CREATE TABLE IF NOT EXISTS friendships (
        user_low TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        user_high TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status TEXT NOT NULL CHECK(status IN ('pending', 'accepted')),
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_low, user_high)
      );
      CREATE INDEX IF NOT EXISTS idx_friendships_high ON friendships(user_high);
      CREATE TABLE IF NOT EXISTS world_notifications (
        id TEXT PRIMARY KEY,
        recipient TEXT REFERENCES users(id) ON DELETE CASCADE,
        kind TEXT NOT NULL,
        message TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_notice_inbox ON world_notifications(recipient, created_at DESC);
      CREATE TABLE IF NOT EXISTS profile_decorations (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        decoration_id TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS saved_boards (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        room_id TEXT NOT NULL DEFAULT 'ANVA-PUBLIC',
        title TEXT NOT NULL,
        document_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_saved_boards_owner ON saved_boards(owner_id, updated_at DESC);

      CREATE TABLE IF NOT EXISTS private_room_passwords (
        room_id TEXT PRIMARY KEY,
        password_hash TEXT NOT NULL,
        owner_client_id TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS public_room_boards (
        room_id TEXT PRIMARY KEY,
        title TEXT NOT NULL DEFAULT 'Anva World',
        payload_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS saved_private_rooms (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        room_id TEXT NOT NULL,
        title TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_saved_private_rooms_user
        ON saved_private_rooms(user_id, updated_at DESC);

      CREATE TABLE IF NOT EXISTS image_reports (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        image_id TEXT NOT NULL,
        image_author_id TEXT,
        reporter_key TEXT NOT NULL,
        reporter_name TEXT NOT NULL DEFAULT 'Thành viên',
        reason TEXT NOT NULL DEFAULT '',
        image_snapshot_meta TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        UNIQUE(room_id, image_id, reporter_key)
      );

      CREATE INDEX IF NOT EXISTS idx_image_reports_room_image
        ON image_reports(room_id, image_id);

      CREATE INDEX IF NOT EXISTS idx_image_reports_created
        ON image_reports(created_at DESC);

      CREATE TABLE IF NOT EXISTS image_hearts (
        room_id TEXT NOT NULL,
        image_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        user_name TEXT NOT NULL DEFAULT 'Thành viên',
        created_at TEXT NOT NULL,
        PRIMARY KEY (room_id, image_id, user_id)
      );

      CREATE INDEX IF NOT EXISTS idx_image_hearts_room
        ON image_hearts(room_id);

      CREATE TABLE IF NOT EXISTS protected_media (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        payload BLOB NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS rift_sessions (
        session_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        room_id TEXT NOT NULL,
        player_name TEXT NOT NULL,
        peak_mass INTEGER NOT NULL DEFAULT 0,
        final_mass INTEGER NOT NULL DEFAULT 0,
        game_xp INTEGER NOT NULL DEFAULT 0,
        game_tier INTEGER NOT NULL DEFAULT 1,
        kills INTEGER NOT NULL DEFAULT 0,
        deaths INTEGER NOT NULL DEFAULT 0,
        duration_sec INTEGER NOT NULL DEFAULT 0,
        ended_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_rift_sessions_user_ended
        ON rift_sessions(user_id, ended_at DESC);

      CREATE TABLE IF NOT EXISTS rift_player_stats (
        user_id TEXT PRIMARY KEY,
        best_peak_mass INTEGER NOT NULL DEFAULT 0,
        best_game_tier INTEGER NOT NULL DEFAULT 1,
        total_games INTEGER NOT NULL DEFAULT 0,
        total_game_xp INTEGER NOT NULL DEFAULT 0,
        total_kills INTEGER NOT NULL DEFAULT 0,
        total_duration_sec INTEGER NOT NULL DEFAULT 0,
        last_played_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_rift_player_stats_best
        ON rift_player_stats(best_peak_mass DESC, total_game_xp DESC);

      CREATE INDEX IF NOT EXISTS idx_protected_media_room
        ON protected_media(room_id);

      CREATE TABLE IF NOT EXISTS daily_image_uploads (
        owner_key TEXT NOT NULL,
        day_key TEXT NOT NULL,
        upload_count INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (owner_key, day_key)
      );

      CREATE TABLE IF NOT EXISTS image_upload_windows (
        owner_key TEXT PRIMARY KEY,
        window_start INTEGER NOT NULL,
        upload_count INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notri_avatar_cooldowns (
        owner_key TEXT PRIMARY KEY,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS remember_tokens (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_remember_tokens_user
        ON remember_tokens(user_id);

      CREATE TABLE IF NOT EXISTS password_reset_codes (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        email TEXT NOT NULL,
        code_hash TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        expires_at INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_password_reset_email
        ON password_reset_codes(email);

      CREATE TABLE IF NOT EXISTS applied_migrations (
        id TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
    `);

    const cols = this.db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === 'firebase_uid')) {
      this.db.exec('ALTER TABLE users ADD COLUMN firebase_uid TEXT');
    }
    if (!cols.some((c) => c.name === 'max_saved_private_rooms')) {
      if (!needsMigration && existingTables.size > 0) {
        this.backupBeforeMigration();
      }
      this.db.exec('ALTER TABLE users ADD COLUMN max_saved_private_rooms INTEGER NOT NULL DEFAULT 1');
    }
    if (!cols.some((c) => c.name === 'is_admin')) {
      if (!needsMigration && existingTables.size > 0) {
        this.backupBeforeMigration();
      }
      this.db.exec('ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0');
    }
    if (!cols.some((c) => c.name === 'notri_tier')) {
      if (!needsMigration && existingTables.size > 0) {
        this.backupBeforeMigration();
      }
      this.db.exec('ALTER TABLE users ADD COLUMN notri_tier TEXT');
    }
    if (!cols.some((c) => c.name === 'notri_expires_at')) {
      this.db.exec('ALTER TABLE users ADD COLUMN notri_expires_at INTEGER');
    }
    const profileCols: Array<[string, string]> = [
      ['custom_avatar_url', 'TEXT'],
      ['birthday', 'TEXT'],
      ['bio_status', 'TEXT'],
      ['presence_status', "TEXT NOT NULL DEFAULT 'online'"],
      ['profile_banner_color', 'TEXT'],
      ['profile_border_id', 'TEXT'],
      ['notri_style_json', 'TEXT'],
      ['xp', 'REAL NOT NULL DEFAULT 0'],
    ];
    let backedUpForProfile = false;
    for (const [colName, colDef] of profileCols) {
      if (!cols.some((c) => c.name === colName)) {
        if (!backedUpForProfile && !needsMigration && existingTables.size > 0) {
          this.backupBeforeMigration();
          backedUpForProfile = true;
        }
        this.db.exec(`ALTER TABLE users ADD COLUMN ${colName} ${colDef}`);
      }
    }
    this.db.exec(
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase_uid ON users(firebase_uid) WHERE firebase_uid IS NOT NULL'
    );

    if (process.env.NOTRI_PAYMENTS_ENABLED !== 'true') this.applyBuiltInTrialGrants();
  }

  private applyBuiltInTrialGrants(): void {
    const trialGrants: ReadonlyArray<{
      migrationId: string;
      identifier: string;
      days: number;
      tier: 'notri' | 'notri_pro';
    }> = [
      {
        migrationId: 'trial_notri_30d_tiendung10_v1',
        identifier: 'tiendung10',
        days: 30,
        tier: 'notri',
      },
    ];

    for (const grant of trialGrants) {
      const alreadyApplied = this.db
        .prepare('SELECT id FROM applied_migrations WHERE id = ? LIMIT 1')
        .get(grant.migrationId) as { id: string } | undefined;
      if (alreadyApplied) continue;

      const updated = this.grantNotriSubscription(grant.identifier, grant.days, grant.tier);
      if (updated) {
        this.db
          .prepare('INSERT OR IGNORE INTO applied_migrations (id, applied_at) VALUES (?, ?)')
          .run(grant.migrationId, new Date().toISOString());
      }
    }
  }

  public grantNotriSubscription(
    identifier: string,
    days: number,
    tier: 'notri' | 'notri_pro' = 'notri'
  ): AccountUserRecord | null {
    const clean = (identifier || '').trim().toLowerCase();
    if (!clean || !Number.isFinite(days) || days <= 0) return null;

    const row = this.db
      .prepare(
        'SELECT * FROM users WHERE LOWER(username) = ? OR LOWER(id) = ? OR LOWER(email) = ? LIMIT 1'
      )
      .get(clean, clean, clean) as RawUserRow | undefined;
    if (!row) return null;

    const nowMs = Date.now();
    const durationMs = Math.round(days * 24 * 60 * 60 * 1000);
    const currentExpires =
      typeof row.notri_expires_at === 'number' && Number.isFinite(row.notri_expires_at)
        ? row.notri_expires_at
        : 0;
    const baseMs = currentExpires > nowMs ? currentExpires : nowMs;
    const nextExpiresAt = baseMs + durationMs;
    const nextTier =
      row.notri_tier === 'notri_pro' && currentExpires > nowMs ? 'notri_pro' : tier;

    this.db
      .prepare(
        'UPDATE users SET notri_tier = ?, notri_expires_at = ?, updated_at = ? WHERE id = ?'
      )
      .run(nextTier, nextExpiresAt, new Date(nowMs).toISOString(), row.id);

    return this.getUserById(row.id);
  }

  public getStatus(): { engine: string; dbPath: string; userCount: number; boardCount: number } {
    const userRow = this.db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
    const boardRow = this.db.prepare('SELECT COUNT(*) AS cnt FROM saved_boards').get() as {
      cnt: number;
    };
    return {
      engine: 'sqlite',
      dbPath: this.dbPath === ':memory:' ? ':memory:' : path.basename(this.dbPath),
      userCount: Number(userRow?.cnt ?? 0),
      boardCount: Number(boardRow?.cnt ?? 0),
    };
  }

  public setPrivateRoomPassword(
    roomId: string,
    rawPassword: string | null,
    ownerClientId?: string | null
  ): { protected: boolean } {
    const cleanRoomId = normalizeRoomCode(roomId);
    if (isPublicRoom(cleanRoomId)) {
      throw new Error('Không thể đặt mật khẩu cho phòng công khai.');
    }

    if (rawPassword === null || rawPassword === '') {
      this.db.prepare('DELETE FROM private_room_passwords WHERE room_id = ?').run(cleanRoomId);
      return { protected: false };
    }

    const minLen = ANVA_CONFIG.security.roomPasswordMinLength;
    const maxLen = ANVA_CONFIG.security.roomPasswordMaxLength;
    if (typeof rawPassword !== 'string' || rawPassword.length < minLen || rawPassword.length > maxLen) {
      throw new Error(`Mật khẩu phòng cần từ ${minLen} đến ${maxLen} ký tự.`);
    }

    const passwordHash = hashPassword(rawPassword);
    const updatedAt = new Date().toISOString();
    const cleanOwner = ownerClientId ? sanitizeIdentifierId(ownerClientId, 64) : null;

    this.db
      .prepare(
        `INSERT INTO private_room_passwords (room_id, password_hash, owner_client_id, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(room_id) DO UPDATE SET
           password_hash = excluded.password_hash,
           owner_client_id = COALESCE(excluded.owner_client_id, private_room_passwords.owner_client_id),
           updated_at = excluded.updated_at`
      )
      .run(cleanRoomId, passwordHash, cleanOwner, updatedAt);

    return { protected: true };
  }

  public hasPrivateRoomPassword(roomId: string): boolean {
    const cleanRoomId = normalizeRoomCode(roomId);
    if (isPublicRoom(cleanRoomId)) return false;
    const row = this.db
      .prepare('SELECT room_id FROM private_room_passwords WHERE room_id = ? LIMIT 1')
      .get(cleanRoomId) as { room_id: string } | undefined;
    return Boolean(row);
  }

  public verifyPrivateRoomPassword(roomId: string, rawPassword: string): boolean {
    const cleanRoomId = normalizeRoomCode(roomId);
    if (isPublicRoom(cleanRoomId)) return true;
    const row = this.db
      .prepare('SELECT password_hash FROM private_room_passwords WHERE room_id = ? LIMIT 1')
      .get(cleanRoomId) as { password_hash: string } | undefined;
    if (!row) return true;
    if (typeof rawPassword !== 'string' || !rawPassword) return false;
    return verifyPassword(rawPassword, row.password_hash);
  }

  public registerUser(input: {
    username: string;
    email: string;
    password: string;
    displayName?: string;
    avatarId?: string;
    rememberMe?: boolean;
  }): { user: AccountUserRecord; token: string; rememberToken?: string } {
    const username = validateUsername(input.username);
    if (!username) {
      throw new Error('Không thể tạo tài khoản. Vui lòng kiểm tra lại thông tin.');
    }

    const email = validateEmail(input.email);
    if (!email) {
      throw new Error('Không thể tạo tài khoản. Vui lòng kiểm tra lại thông tin.');
    }

    const minPwLen = ANVA_CONFIG.security.accountPasswordMinLength;
    const maxPwLen = ANVA_CONFIG.security.accountPasswordMaxLength;
    if (typeof input.password !== 'string' || input.password.length < minPwLen || input.password.length > maxPwLen) {
      throw new Error('Không thể tạo tài khoản. Vui lòng kiểm tra lại thông tin.');
    }

    const existing = this.db
      .prepare('SELECT id FROM users WHERE LOWER(username) = ? OR LOWER(email) = ? LIMIT 1')
      .get(username, email) as { id: string } | undefined;

    if (existing) {
      throw new Error('Không thể tạo tài khoản. Vui lòng kiểm tra lại thông tin.');
    }

    const now = new Date().toISOString();
    const id = `usr_${crypto.randomBytes(10).toString('hex')}`;
    const displayName = sanitizeDisplayName(input.displayName || username, username).slice(0, 24);
    const avatarId = sanitizeIdentifierId(input.avatarId || 'nian', 40) || 'nian';
    const passwordHash = hashPassword(input.password);

    this.db
      .prepare(
        `INSERT INTO users (id, username, email, password_hash, display_name, avatar_id, role, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'student', ?, ?)`
      )
      .run(id, username, email, passwordHash, displayName, avatarId, now, now);

    const token = this.createSession(id, Boolean(input.rememberMe));
    const rememberToken = input.rememberMe ? this.createRememberToken(id) : undefined;
    const created = this.getUserById(id)!;
    return rememberToken ? { user: created, token, rememberToken } : { user: created, token };
  }

  public provisionAdmin(rawUsername: string, rawPassword: string): AccountUserRecord {
    const username = validateUsername(rawUsername);
    if (!username) {
      throw new Error('Tên tài khoản quản trị không hợp lệ.');
    }
    const minPwLen = ANVA_CONFIG.security.accountPasswordMinLength;
    const maxPwLen = ANVA_CONFIG.security.accountPasswordMaxLength;
    if (typeof rawPassword !== 'string' || rawPassword.length < minPwLen || rawPassword.length > maxPwLen) {
      throw new Error('Mật khẩu quản trị không hợp lệ.');
    }

    const email = `${username}@admin.anva.local`;
    const existing = this.db
      .prepare('SELECT id FROM users WHERE LOWER(username) = ? OR LOWER(email) = ? LIMIT 1')
      .get(username, email) as { id: string } | undefined;
    if (existing) {
      throw new Error('Tài khoản đã tồn tại và không thể ghi đè.');
    }

    const now = new Date().toISOString();
    const id = `adm_${crypto.randomBytes(10).toString('hex')}`;
    const displayName = sanitizeDisplayName(username, username).slice(0, 24);
    const passwordHash = hashPassword(rawPassword);

    this.db
      .prepare(
        `INSERT INTO users (id, username, email, password_hash, display_name, avatar_id, role, is_admin, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'nian', 'teacher', 1, ?, ?)`
      )
      .run(id, username, email, passwordHash, displayName, now, now);

    return this.getUserById(id)!;
  }

  public loginUser(input: {
    identifier: string;
    password: string;
    rememberMe?: boolean;
  }): { user: AccountUserRecord; token: string; rememberToken?: string } {
    const identifier = (input.identifier || '').trim().toLowerCase();
    if (!identifier || typeof input.password !== 'string' || !input.password) {
      throw new Error('Thông tin đăng nhập không chính xác.');
    }

    const row = this.db
      .prepare('SELECT * FROM users WHERE LOWER(username) = ? OR LOWER(email) = ? LIMIT 1')
      .get(identifier, identifier) as RawUserRow | undefined;

    if (!row || !verifyPassword(input.password, row.password_hash)) {
      throw new Error('Thông tin đăng nhập không chính xác.');
    }

    const token = this.createSession(row.id, Boolean(input.rememberMe));
    const rememberToken = input.rememberMe ? this.createRememberToken(row.id) : undefined;
    const user = normalizeUserRow(row);
    return rememberToken ? { user, token, rememberToken } : { user, token };
  }

  private createSession(userId: string, longLived = false): string {
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashSessionToken(rawToken, this.tokenPepper);
    const nowMs = Date.now();
    const expiresAt = nowMs + (longLived ? REMEMBER_SESSION_TTL_MS : SESSION_TTL_MS);

    // Purge expired sessions opportunistically
    this.db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(nowMs);
    this.db
      .prepare(
        'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
      )
      .run(tokenHash, userId, expiresAt, new Date(nowMs).toISOString());

    return rawToken;
  }

  public createRememberToken(userId: string): string {
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashSessionToken(rawToken, this.tokenPepper);
    const nowMs = Date.now();
    const expiresAt = nowMs + REMEMBER_TOKEN_TTL_MS;

    this.db.prepare('DELETE FROM remember_tokens WHERE expires_at < ?').run(nowMs);
    this.db
      .prepare(
        'INSERT INTO remember_tokens (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
      )
      .run(tokenHash, userId, expiresAt, new Date(nowMs).toISOString());

    return rawToken;
  }

  public exchangeRememberToken(
    rawRememberToken: string
  ): { user: AccountUserRecord; token: string; rememberToken: string } | null {
    if (!rawRememberToken || typeof rawRememberToken !== 'string') return null;
    const tokenHash = hashSessionToken(rawRememberToken.trim(), this.tokenPepper);
    const nowMs = Date.now();

    const row = this.db
      .prepare(
        `SELECT u.*
         FROM remember_tokens rt
         INNER JOIN users u ON u.id = rt.user_id
         WHERE rt.token_hash = ? AND rt.expires_at > ?
         LIMIT 1`
      )
      .get(tokenHash, nowMs) as RawUserRow | undefined;

    if (!row) return null;

    // Rotate remember token on every quick-login exchange so old leaked tokens cannot be replayed
    this.db.prepare('DELETE FROM remember_tokens WHERE token_hash = ?').run(tokenHash);
    const nextRememberToken = this.createRememberToken(row.id);
    const nextSessionToken = this.createSession(row.id, true);
    return {
      user: normalizeUserRow(row),
      token: nextSessionToken,
      rememberToken: nextRememberToken,
    };
  }

  public revokeRememberToken(rawRememberToken: string): void {
    if (!rawRememberToken || typeof rawRememberToken !== 'string') return;
    const tokenHash = hashSessionToken(rawRememberToken.trim(), this.tokenPepper);
    this.db.prepare('DELETE FROM remember_tokens WHERE token_hash = ?').run(tokenHash);
  }

  public changeUserPassword(input: {
    userId: string;
    currentPassword?: string;
    newPassword: string;
    keepSessionToken?: string | null;
  }): { ok: true; user: AccountUserRecord; rememberToken?: string } | { ok: false; error: string } {
    const row = this.db
      .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
      .get(input.userId) as RawUserRow | undefined;
    if (!row) {
      return { ok: false, error: 'Không tìm thấy tài khoản.' };
    }

    const minPwLen = ANVA_CONFIG.security.accountPasswordMinLength;
    const maxPwLen = ANVA_CONFIG.security.accountPasswordMaxLength;
    if (
      typeof input.newPassword !== 'string' ||
      input.newPassword.length < minPwLen ||
      input.newPassword.length > maxPwLen
    ) {
      return {
        ok: false,
        error: `Mật khẩu mới cần từ ${minPwLen} đến ${maxPwLen} ký tự.`,
      };
    }

    const hasExistingLocalPassword =
      typeof row.password_hash === 'string' && row.password_hash.startsWith('scrypt$');
    if (hasExistingLocalPassword) {
      if (
        typeof input.currentPassword !== 'string' ||
        !input.currentPassword ||
        !verifyPassword(input.currentPassword, row.password_hash)
      ) {
        return { ok: false, error: 'Mật khẩu hiện tại không chính xác.' };
      }
      if (input.currentPassword === input.newPassword) {
        return { ok: false, error: 'Mật khẩu mới phải khác mật khẩu hiện tại.' };
      }
    }

    const nextHash = hashPassword(input.newPassword);
    const nowIso = new Date().toISOString();
    this.db
      .prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
      .run(nextHash, nowIso, row.id);

    // Revoke all other sessions, all saved remember tokens, and any pending password reset codes
    if (input.keepSessionToken) {
      const keepHash = hashSessionToken(input.keepSessionToken, this.tokenPepper);
      this.db
        .prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?')
        .run(row.id, keepHash);
    } else {
      this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.id);
    }
    this.db.prepare('DELETE FROM remember_tokens WHERE user_id = ?').run(row.id);
    this.db.prepare('DELETE FROM password_reset_codes WHERE user_id = ?').run(row.id);

    return { ok: true, user: this.getUserById(row.id)! };
  }

  public createPasswordResetCode(
    emailRaw: string
  ): { userId: string; username: string; email: string; code: string; expiresMinutes: number } | null {
    const cleanEmail = validateEmail(emailRaw || '');
    if (!cleanEmail) return null;

    const row = this.db
      .prepare('SELECT id, username, email FROM users WHERE LOWER(email) = ? LIMIT 1')
      .get(cleanEmail) as { id: string; username: string; email: string } | undefined;
    if (!row) return null;

    const nowMs = Date.now();
    this.db.prepare('DELETE FROM password_reset_codes WHERE expires_at < ? OR user_id = ?').run(nowMs, row.id);

    const code = String(crypto.randomInt(100_000, 1_000_000));
    const codeHash = hashSessionToken(`pwreset:${cleanEmail}:${code}`, this.tokenPepper);
    const id = `pwr_${crypto.randomBytes(8).toString('hex')}`;
    const expiresAt = nowMs + PASSWORD_RESET_TTL_MS;

    this.db
      .prepare(
        `INSERT INTO password_reset_codes (id, user_id, email, code_hash, attempts, expires_at, created_at)
         VALUES (?, ?, ?, ?, 0, ?, ?)`
      )
      .run(id, row.id, cleanEmail, codeHash, expiresAt, new Date(nowMs).toISOString());

    return {
      userId: row.id,
      username: row.username,
      email: cleanEmail,
      code,
      expiresMinutes: Math.round(PASSWORD_RESET_TTL_MS / 60_000),
    };
  }

  public resetPasswordWithCode(input: {
    email: string;
    code: string;
    newPassword: string;
  }): { ok: true; user: AccountUserRecord } | { ok: false; error: string } {
    const cleanEmail = validateEmail(input.email || '');
    const cleanCode = String(input.code || '').replace(/\s+/g, '');
    if (!cleanEmail || !/^\d{6}$/.test(cleanCode)) {
      return { ok: false, error: 'Email hoặc mã xác nhận 6 chữ số không hợp lệ.' };
    }

    const minPwLen = ANVA_CONFIG.security.accountPasswordMinLength;
    const maxPwLen = ANVA_CONFIG.security.accountPasswordMaxLength;
    if (
      typeof input.newPassword !== 'string' ||
      input.newPassword.length < minPwLen ||
      input.newPassword.length > maxPwLen
    ) {
      return {
        ok: false,
        error: `Mật khẩu mới cần từ ${minPwLen} đến ${maxPwLen} ký tự.`,
      };
    }

    const nowMs = Date.now();
    const record = this.db
      .prepare(
        `SELECT id, user_id, code_hash, attempts, expires_at
         FROM password_reset_codes
         WHERE email = ? AND expires_at > ?
         ORDER BY created_at DESC
         LIMIT 1`
      )
      .get(cleanEmail, nowMs) as
      | { id: string; user_id: string; code_hash: string; attempts: number; expires_at: number }
      | undefined;

    if (!record) {
      return {
        ok: false,
        error: 'Mã xác nhận không đúng hoặc đã hết hạn. Vui lòng yêu cầu mã mới.',
      };
    }

    const candidateHash = hashSessionToken(`pwreset:${cleanEmail}:${cleanCode}`, this.tokenPepper);
    const matches =
      candidateHash.length === record.code_hash.length &&
      crypto.timingSafeEqual(Buffer.from(candidateHash, 'utf8'), Buffer.from(record.code_hash, 'utf8'));

    if (!matches) {
      const nextAttempts = Number(record.attempts ?? 0) + 1;
      if (nextAttempts >= PASSWORD_RESET_MAX_ATTEMPTS) {
        this.db.prepare('DELETE FROM password_reset_codes WHERE id = ?').run(record.id);
        return {
          ok: false,
          error: 'Bạn đã nhập sai mã quá nhiều lần. Mã cũ đã bị hủy, vui lòng gửi mã mới.',
        };
      }
      this.db
        .prepare('UPDATE password_reset_codes SET attempts = ? WHERE id = ?')
        .run(nextAttempts, record.id);
      return {
        ok: false,
        error: `Mã xác nhận không chính xác (còn ${PASSWORD_RESET_MAX_ATTEMPTS - nextAttempts} lần thử).`,
      };
    }

    const nextHash = hashPassword(input.newPassword);
    const nowIso = new Date(nowMs).toISOString();
    this.db
      .prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
      .run(nextHash, nowIso, record.user_id);

    // Revoke all sessions, remember tokens, and consumed reset code
    this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(record.user_id);
    this.db.prepare('DELETE FROM remember_tokens WHERE user_id = ?').run(record.user_id);
    this.db.prepare('DELETE FROM password_reset_codes WHERE user_id = ?').run(record.user_id);

    const updated = this.getUserById(record.user_id);
    if (!updated) {
      return { ok: false, error: 'Không tìm thấy tài khoản.' };
    }
    return { ok: true, user: updated };
  }

  public verifySessionToken(rawToken: string): AccountUserRecord | null {
    if (!rawToken || typeof rawToken !== 'string') return null;
    const tokenHash = hashSessionToken(rawToken, this.tokenPepper);
    const nowMs = Date.now();

    const row = this.db
      .prepare(
        `SELECT u.*
         FROM sessions s
         INNER JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > ?
         LIMIT 1`
      )
      .get(tokenHash, nowMs) as RawUserRow | undefined;

    return row ? normalizeUserRow(row) : null;
  }

  public revokeSessionToken(rawToken: string): void {
    if (!rawToken) return;
    const tokenHash = hashSessionToken(rawToken, this.tokenPepper);
    this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  }

  public getUserById(userId: string): AccountUserRecord | null {
    const row = this.db
      .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
      .get(userId) as RawUserRow | undefined;
    return row ? normalizeUserRow(row) : null;
  }

  public getUserByFirebaseUid(firebaseUid: string): AccountUserRecord | null {
    const cleanUid = (firebaseUid || '').trim();
    if (!cleanUid) return null;
    const row = this.db
      .prepare('SELECT * FROM users WHERE firebase_uid = ? LIMIT 1')
      .get(cleanUid) as RawUserRow | undefined;
    return row ? normalizeUserRow(row) : null;
  }

  private generateUniqueUsername(baseRaw: string): string {
    const sanitized = baseRaw
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, '')
      .slice(0, 16);
    const base = sanitized.length >= 3 ? sanitized : `anva_${sanitized || 'user'}`;

    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate =
        attempt === 0 ? base : `${base.slice(0, 17)}_${crypto.randomBytes(2).toString('hex')}`;
      const taken = this.db
        .prepare('SELECT id FROM users WHERE username = ? LIMIT 1')
        .get(candidate) as { id: string } | undefined;
      if (!taken) return candidate;
    }
    return `user_${crypto.randomBytes(5).toString('hex')}`;
  }

  public upsertFirebaseUser(input: {
    firebaseUid: string;
    email: string;
    emailVerified?: boolean;
    displayName?: string;
    avatarId?: string;
  }): AccountUserRecord {
    const cleanUid = (input.firebaseUid || '').trim();
    if (!cleanUid) {
      throw new Error('Xác thực tài khoản thất bại.');
    }

    const existingByUid = this.db
      .prepare('SELECT * FROM users WHERE firebase_uid = ? LIMIT 1')
      .get(cleanUid) as RawUserRow | undefined;
    if (existingByUid) {
      return normalizeUserRow(existingByUid);
    }

    const cleanEmail = validateEmail(input.email || '');
    if (cleanEmail && input.emailVerified) {
      const existingByEmail = this.db
        .prepare('SELECT * FROM users WHERE email = ? LIMIT 1')
        .get(cleanEmail) as RawUserRow | undefined;
      if (existingByEmail && !existingByEmail.firebase_uid && !existingByEmail.is_admin) {
        const updatedAt = new Date().toISOString();
        this.db
          .prepare(
            "UPDATE users SET firebase_uid = ?, password_hash = 'firebase-managed', updated_at = ? WHERE id = ?"
          )
          .run(cleanUid, updatedAt, existingByEmail.id);
        this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(existingByEmail.id);
        return this.getUserById(existingByEmail.id)!;
      }
    }

    const now = new Date().toISOString();
    const id = `usr_${crypto.randomBytes(10).toString('hex')}`;
    const resolvedEmail = cleanEmail || `${cleanUid.slice(0, 20)}@auth.anva.local`;
    const emailPrefix = resolvedEmail.split('@')[0] || 'member';
    const username = this.generateUniqueUsername(emailPrefix);
    const displayName = sanitizeDisplayName(input.displayName || emailPrefix, username).slice(0, 24);
    const avatarId = sanitizeIdentifierId(input.avatarId || 'nian', 40) || 'nian';

    this.db
      .prepare(
        `INSERT INTO users (id, username, email, password_hash, display_name, avatar_id, role, firebase_uid, created_at, updated_at)
         VALUES (?, ?, ?, 'firebase-managed', ?, ?, 'student', ?, ?, ?)`
      )
      .run(id, username, resolvedEmail, displayName, avatarId, cleanUid, now, now);

    return this.getUserById(id)!;
  }

  public getProfileDecoration(id: string): string | null {
    return (this.db.prepare('SELECT decoration_id FROM profile_decorations WHERE user_id = ?').get(id) as { decoration_id: string } | undefined)?.decoration_id ?? null;
  }

  public setProfileDecoration(id: string, decoration: string | null): void {
    if (decoration === null) this.db.prepare('DELETE FROM profile_decorations WHERE user_id = ?').run(id);
    else this.db.prepare('INSERT INTO profile_decorations (user_id, decoration_id) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET decoration_id = excluded.decoration_id').run(id, decoration);
  }

  public addNotification(recipient: string | null, kind: WorldNotice['kind'], message: string): WorldNotice {
    const item = { id: crypto.randomUUID(), kind, message, createdAt: Date.now() };
    this.db.prepare('INSERT INTO world_notifications(id,recipient,kind,message,created_at) VALUES(?,?,?,?,?)')
      .run(item.id, recipient, kind, message, item.createdAt);
    this.db.prepare(`DELETE FROM world_notifications WHERE rowid IN (
      SELECT rowid FROM world_notifications WHERE recipient IS ?
      ORDER BY created_at DESC, rowid DESC LIMIT -1 OFFSET ?)`).run(recipient, INBOX_LIMIT);
    return item;
  }

  public notificationHistory(recipient: string | null): WorldNotice[] {
    return this.db.prepare(`SELECT id, kind, message, created_at AS createdAt FROM world_notifications
      WHERE recipient IS NULL OR recipient = ? ORDER BY created_at DESC, rowid DESC LIMIT ?`)
      .all(recipient, INBOX_LIMIT) as unknown as WorldNotice[];
  }

  public getFriendRelation(me: string, other: string): 'none' | 'outgoing' | 'incoming' | 'friends' {
    const [low, high] = [me, other].sort();
    const row = this.db.prepare('SELECT requester_id, status FROM friendships WHERE user_low = ? AND user_high = ?')
      .get(low, high) as { requester_id: string; status: string } | undefined;
    if (!row) return 'none';
    return row.status === 'accepted' ? 'friends' : row.requester_id === me ? 'outgoing' : 'incoming';
  }

  public changeFriendRelation(me: string, other: string, action: 'request' | 'accept' | 'remove'): boolean {
    if (me === other || !this.getUserById(other)) return false;
    const [low, high] = [me, other].sort();
    const relation = this.getFriendRelation(me, other);
    if (action === 'request' && relation === 'none') {
      this.db.prepare('INSERT OR IGNORE INTO friendships (user_low, user_high, requester_id, status, updated_at) VALUES (?, ?, ?, ?, ?)')
        .run(low, high, me, 'pending', new Date().toISOString());
    } else if (action === 'accept' && relation === 'incoming') {
      this.db.prepare("UPDATE friendships SET status = 'accepted', updated_at = ? WHERE user_low = ? AND user_high = ? AND requester_id = ? AND status = 'pending'")
        .run(new Date().toISOString(), low, high, other);
    } else if (action === 'remove' && relation !== 'none') {
      this.db.prepare('DELETE FROM friendships WHERE user_low = ? AND user_high = ?').run(low, high);
    } else return false;
    return true;
  }

  public listFriendRelations(me: string): Array<{ user: AccountUserRecord; relation: 'outgoing' | 'incoming' | 'friends' }> {
    const rows = this.db.prepare('SELECT user_low, user_high FROM friendships WHERE user_low = ? OR user_high = ? ORDER BY updated_at DESC LIMIT 200')
      .all(me, me) as Array<{ user_low: string; user_high: string }>;
    return rows.flatMap((row) => {
      const other = row.user_low === me ? row.user_high : row.user_low;
      const user = this.getUserById(other);
      const relation = this.getFriendRelation(me, other);
      return user && relation !== 'none' ? [{ user, relation }] : [];
    });
  }

  public updateUserProfile(
    userId: string,
    patch: {
      displayName?: string;
      avatarId?: string;
      customAvatarUrl?: string | null;
      birthday?: string | null;
      bioStatus?: string | null;
      presenceStatus?: PresenceStatus;
      profileBannerColor?: string | null;
      profileBorderId?: string | null;
      notriStyle?: NotriStyleConfig | null;
    }
  ): AccountUserRecord | null {
    const current = this.getUserById(userId);
    if (!current) return null;

    const nextDisplayName =
      typeof patch.displayName === 'string' && patch.displayName.trim()
        ? sanitizeDisplayName(patch.displayName, current.displayName).slice(0, 24)
        : current.displayName;
    const nextAvatarId =
      typeof patch.avatarId === 'string' && patch.avatarId.trim()
        ? sanitizeIdentifierId(patch.avatarId, 40) || current.avatarId
        : current.avatarId;
    const nextCustomAvatarUrl =
      patch.customAvatarUrl === undefined
        ? current.customAvatarUrl
        : patch.customAvatarUrl === null || patch.customAvatarUrl === ''
        ? null
        : patch.customAvatarUrl;
    const nextBirthday =
      patch.birthday === undefined
        ? current.birthday
        : patch.birthday === null || patch.birthday === ''
        ? null
        : /^\d{4}-\d{2}-\d{2}$/.test(patch.birthday.trim())
        ? patch.birthday.trim()
        : current.birthday;
    const nextBioStatus =
      patch.bioStatus === undefined
        ? current.bioStatus
        : patch.bioStatus === null || patch.bioStatus.trim() === ''
        ? null
        : sanitizePlainText(patch.bioStatus, 120, { allowNewlines: false, trim: true }) || null;
    const nextPresenceStatus: PresenceStatus =
      patch.presenceStatus === 'online' ||
      patch.presenceStatus === 'idle' ||
      patch.presenceStatus === 'dnd' ||
      patch.presenceStatus === 'invisible'
        ? patch.presenceStatus
        : current.presenceStatus;
    const nextBannerColor =
      patch.profileBannerColor === undefined
        ? current.profileBannerColor
        : patch.profileBannerColor === null || patch.profileBannerColor === ''
        ? null
        : sanitizeColor(patch.profileBannerColor, current.profileBannerColor || '#2563EB');
    const nextBorderId =
      patch.profileBorderId === undefined
        ? current.profileBorderId
        : patch.profileBorderId === null || patch.profileBorderId === ''
        ? null
        : sanitizeIdentifierId(patch.profileBorderId, 40) || null;
    const nextNotriStyle =
      patch.notriStyle === undefined
        ? current.notriStyle
        : patch.notriStyle === null
        ? null
        : normalizeNotriStyle(patch.notriStyle);
    const nextNotriStyleJson = nextNotriStyle ? JSON.stringify(nextNotriStyle) : null;
    const updatedAt = new Date().toISOString();

    this.db
      .prepare(
        `UPDATE users
         SET display_name = ?,
             avatar_id = ?,
             custom_avatar_url = ?,
             birthday = ?,
             bio_status = ?,
             presence_status = ?,
             profile_banner_color = ?,
             profile_border_id = ?,
             notri_style_json = ?,
             updated_at = ?
         WHERE id = ?`
      )
      .run(
        nextDisplayName,
        nextAvatarId,
        nextCustomAvatarUrl,
        nextBirthday,
        nextBioStatus,
        nextPresenceStatus,
        nextBannerColor,
        nextBorderId,
        nextNotriStyleJson,
        updatedAt,
        userId
      );

    return this.getUserById(userId);
  }

  public addUserXp(userId: string, deltaXp: number): AccountUserRecord | null {
    if (!userId || !Number.isFinite(deltaXp) || deltaXp <= 0) {
      return this.getUserById(userId);
    }
    const cleanDelta = Math.round(deltaXp * 100) / 100;
    this.db
      .prepare('UPDATE users SET xp = ROUND(COALESCE(xp, 0) + ?, 2) WHERE id = ?')
      .run(cleanDelta, userId);
    return this.getUserById(userId);
  }

  public listUserBoards(ownerId: string): AccountBoardSummary[] {
    const rows = this.db
      .prepare(
        'SELECT id, room_id, title, updated_at FROM saved_boards WHERE owner_id = ? ORDER BY updated_at DESC LIMIT 50'
      )
      .all(ownerId) as Array<{
      id: string;
      room_id: string;
      title: string;
      updated_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      roomId: r.room_id,
      title: r.title,
      updatedAt: r.updated_at,
    }));
  }

  public saveUserBoard(
    ownerId: string,
    input: { id?: string; roomId?: string; title: string; documentJson: string }
  ): AccountBoardSummary {
    const cleanTitle = sanitizeBoardTitle(input.title, 'Anva World');
    const cleanRoomId = normalizeRoomCode(input.roomId);
    const maxBoardBytes = ANVA_CONFIG.persistence.maxSavedBoardBytes;
    const maxBoardsPerUser = (() => {
      const envVal = Number(process.env.ANVA_MAX_SAVED_BOARDS_PER_USER);
      return Number.isFinite(envVal) && envVal >= 1
        ? Math.floor(envVal)
        : ANVA_CONFIG.persistence.maxSavedBoardsPerUser;
    })();
    const maxTotalBytes = (() => {
      const envVal = Number(process.env.ANVA_MAX_SAVED_BOARDS_TOTAL_BYTES);
      return Number.isFinite(envVal) && envVal >= 1024
        ? Math.floor(envVal)
        : ANVA_CONFIG.persistence.maxTotalSavedBoardsBytesPerUser;
    })();

    if (
      typeof input.documentJson !== 'string' ||
      Buffer.byteLength(input.documentJson, 'utf8') > maxBoardBytes
    ) {
      throw new Error('Dữ liệu bảng vượt quá kích thước cho phép.');
    }
    const newBytes = Buffer.byteLength(input.documentJson, 'utf8');
    const updatedAt = new Date().toISOString();

    if (input.id) {
      const existing = this.db
        .prepare('SELECT id FROM saved_boards WHERE id = ? AND owner_id = ? LIMIT 1')
        .get(input.id, ownerId) as { id: string } | undefined;
      if (existing) {
        const usage = this.db
          .prepare(
            'SELECT COALESCE(SUM(LENGTH(CAST(document_json AS BLOB))), 0) AS total_bytes FROM saved_boards WHERE owner_id = ? AND id != ?'
          )
          .get(ownerId, existing.id) as { total_bytes: number };
        if (Number(usage?.total_bytes ?? 0) + newBytes > maxTotalBytes) {
          const maxMb = Math.max(1, Math.round(maxTotalBytes / (1024 * 1024)));
          throw new SavedBoardQuotaError(
            `Dung lượng lưu bảng của tài khoản đã đạt giới hạn (${maxMb} MB). Vui lòng xóa bớt bảng cũ.`,
            maxBoardsPerUser,
            maxTotalBytes
          );
        }
        this.db
          .prepare(
            'UPDATE saved_boards SET room_id = ?, title = ?, document_json = ?, updated_at = ? WHERE id = ? AND owner_id = ?'
          )
          .run(cleanRoomId, cleanTitle, input.documentJson, updatedAt, existing.id, ownerId);
        return { id: existing.id, roomId: cleanRoomId, title: cleanTitle, updatedAt };
      }
    }

    const usage = this.db
      .prepare(
        'SELECT COUNT(*) AS cnt, COALESCE(SUM(LENGTH(CAST(document_json AS BLOB))), 0) AS total_bytes FROM saved_boards WHERE owner_id = ?'
      )
      .get(ownerId) as { cnt: number; total_bytes: number };
    const existingCount = Number(usage?.cnt ?? 0);
    const existingBytes = Number(usage?.total_bytes ?? 0);
    if (existingCount >= maxBoardsPerUser) {
      throw new SavedBoardQuotaError(
        `Tài khoản chỉ được lưu tối đa ${maxBoardsPerUser} bảng. Vui lòng xóa bớt bảng cũ trước khi lưu mới.`,
        maxBoardsPerUser,
        maxTotalBytes
      );
    }
    if (existingBytes + newBytes > maxTotalBytes) {
      const maxMb = Math.max(1, Math.round(maxTotalBytes / (1024 * 1024)));
      throw new SavedBoardQuotaError(
        `Dung lượng lưu bảng của tài khoản đã đạt giới hạn (${maxMb} MB). Vui lòng xóa bớt bảng cũ.`,
        maxBoardsPerUser,
        maxTotalBytes
      );
    }

    const id = `brd_${crypto.randomBytes(10).toString('hex')}`;
    this.db
      .prepare(
        'INSERT INTO saved_boards (id, owner_id, room_id, title, document_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(id, ownerId, cleanRoomId, cleanTitle, input.documentJson, updatedAt);

    return { id, roomId: cleanRoomId, title: cleanTitle, updatedAt };
  }

  public getUserBoard(ownerId: string, boardId: string): AccountBoardDetail | null {
    const row = this.db
      .prepare(
        'SELECT id, owner_id, room_id, title, document_json, updated_at FROM saved_boards WHERE id = ? AND owner_id = ? LIMIT 1'
      )
      .get(boardId, ownerId) as
      | {
          id: string;
          owner_id: string;
          room_id: string;
          title: string;
          document_json: string;
          updated_at: string;
        }
      | undefined;

    if (!row) return null;
    return {
      id: row.id,
      ownerId: row.owner_id,
      roomId: row.room_id,
      title: row.title,
      documentJson: row.document_json,
      updatedAt: row.updated_at,
    };
  }

  public deleteUserBoard(ownerId: string, boardId: string): boolean {
    const res = this.db
      .prepare('DELETE FROM saved_boards WHERE id = ? AND owner_id = ?')
      .run(boardId, ownerId);
    return Number(res.changes ?? 0) > 0;
  }

  public loadPublicRoomBoard(roomId: string): PublicRoomBoardRecord | null {
    const cleanRoomId = normalizeRoomCode(roomId);
    if (!isPublicRoom(cleanRoomId)) return null;

    const row = this.db
      .prepare(
        'SELECT room_id, title, payload_json, updated_at FROM public_room_boards WHERE room_id = ? LIMIT 1'
      )
      .get(cleanRoomId) as
      | { room_id: string; title: string; payload_json: string; updated_at: string }
      | undefined;

    if (!row) return null;
    return {
      roomId: row.room_id,
      title: row.title,
      payloadJson: row.payload_json,
      updatedAt: row.updated_at,
    };
  }

  public savePublicRoomBoard(roomId: string, title: string, payloadJson: string): PublicRoomBoardRecord {
    const cleanRoomId = normalizeRoomCode(roomId);
    if (!isPublicRoom(cleanRoomId)) {
      throw new Error('Chỉ hỗ trợ tự động lưu cho phòng công khai.');
    }
    if (
      typeof payloadJson !== 'string' ||
      Buffer.byteLength(payloadJson, 'utf8') > 16 * 1024 * 1024
    ) {
      throw new Error('Dữ liệu phòng vượt quá kích thước cho phép.');
    }
    const cleanTitle = sanitizeBoardTitle(title, 'Anva World');
    const updatedAt = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO public_room_boards (room_id, title, payload_json, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(room_id) DO UPDATE SET
           title = excluded.title,
           payload_json = excluded.payload_json,
           updated_at = excluded.updated_at`
      )
      .run(cleanRoomId, cleanTitle, payloadJson, updatedAt);

    return {
      roomId: cleanRoomId,
      title: cleanTitle,
      payloadJson,
      updatedAt,
    };
  }

  public getUserPrivateRoomQuota(userId: string): number {
    const row = this.db
      .prepare('SELECT max_saved_private_rooms FROM users WHERE id = ? LIMIT 1')
      .get(userId) as { max_saved_private_rooms?: number } | undefined;
    const raw = Number(row?.max_saved_private_rooms);
    if (Number.isInteger(raw) && raw >= 1) {
      return raw;
    }
    return ANVA_CONFIG.persistence.maxSavedPrivateRooms;
  }

  public setUserPrivateRoomQuota(userId: string, quota: number): void {
    const safeQuota = Math.max(1, Math.min(100, Math.floor(quota)));
    this.db
      .prepare('UPDATE users SET max_saved_private_rooms = ? WHERE id = ?')
      .run(safeQuota, userId);
  }

  public listSavedPrivateRooms(userId: string): SavedPrivateRoomSummary[] {
    const rows = this.db
      .prepare(
        `SELECT id, room_id, title, updated_at
         FROM saved_private_rooms
         WHERE user_id = ?
         ORDER BY updated_at DESC`
      )
      .all(userId) as Array<{
      id: string;
      room_id: string;
      title: string;
      updated_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      roomId: r.room_id,
      title: r.title,
      updatedAt: r.updated_at,
    }));
  }

  public getSavedPrivateRoom(userId: string, savedId: string): SavedPrivateRoomDetail | null {
    const row = this.db
      .prepare(
        `SELECT id, user_id, room_id, title, payload_json, updated_at
         FROM saved_private_rooms
         WHERE id = ? AND user_id = ?
         LIMIT 1`
      )
      .get(savedId, userId) as
      | {
          id: string;
          user_id: string;
          room_id: string;
          title: string;
          payload_json: string;
          updated_at: string;
        }
      | undefined;

    if (!row) return null;
    return {
      id: row.id,
      userId: row.user_id,
      roomId: row.room_id,
      title: row.title,
      payloadJson: row.payload_json,
      updatedAt: row.updated_at,
    };
  }

  public deleteSavedPrivateRoom(userId: string, savedId: string): boolean {
    const res = this.db
      .prepare('DELETE FROM saved_private_rooms WHERE id = ? AND user_id = ?')
      .run(savedId, userId);
    return Number(res.changes ?? 0) > 0;
  }

  /**
   * Atomically saves a private room snapshot for a user with server-enforced quota.
   * Safety invariant (save-before-delete): inserts and verifies the new row inside a
   * SQLite IMMEDIATE transaction BEFORE deleting any older row. If any step fails,
   * the transaction rolls back so the user's previously saved room remains untouched.
   */
  public savePrivateRoomAtomic(
    input: {
      userId: string;
      roomId: string;
      title: string;
      payloadJson: string;
      replaceExisting?: boolean;
    },
    hooks?: { beforeDeleteOld?: () => void }
  ): { saved: SavedPrivateRoomSummary; replacedIds: string[]; quota: number } {
    const cleanRoomId = normalizeRoomCode(input.roomId);
    if (isPublicRoom(cleanRoomId)) {
      throw new Error('Phòng công khai được tự động lưu, không cần lưu thủ công.');
    }
    if (
      typeof input.payloadJson !== 'string' ||
      input.payloadJson.length === 0 ||
      Buffer.byteLength(input.payloadJson, 'utf8') > ANVA_CONFIG.persistence.privateDraftMaxBytes
    ) {
      throw new Error('Dữ liệu phòng vượt quá kích thước cho phép.');
    }
    try {
      JSON.parse(input.payloadJson);
    } catch {
      throw new Error('Dữ liệu phòng không hợp lệ.');
    }

    const cleanTitle = sanitizeBoardTitle(input.title, cleanRoomId);
    const quota = this.getUserPrivateRoomQuota(input.userId);
    const existing = this.listSavedPrivateRooms(input.userId);

    if (existing.length >= quota && !input.replaceExisting) {
      throw new PrivateRoomQuotaError(quota, existing);
    }

    const newId = `pvr_${crypto.randomBytes(10).toString('hex')}`;
    const updatedAt = new Date().toISOString();
    const toDelete = existing.length >= quota ? existing.slice(Math.max(0, quota - 1)) : [];
    const replacedIds: string[] = [];

    this.db.exec('BEGIN IMMEDIATE');
    try {
      // 1. Insert the NEW record FIRST
      this.db
        .prepare(
          `INSERT INTO saved_private_rooms (id, user_id, room_id, title, payload_json, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(newId, input.userId, cleanRoomId, cleanTitle, input.payloadJson, updatedAt);

      // 2. Verify the new row was written cleanly before touching old rows
      const verified = this.db
        .prepare('SELECT id FROM saved_private_rooms WHERE id = ? AND user_id = ? LIMIT 1')
        .get(newId, input.userId) as { id: string } | undefined;
      if (!verified) {
        throw new Error('Không thể xác nhận bản lưu mới.');
      }

      // Optional test hook to simulate mid-transaction write/disk failure before old rows are removed
      if (hooks?.beforeDeleteOld) {
        hooks.beforeDeleteOld();
      }

      // 3. Only AFTER new record is written & verified, remove excess old records
      const delStmt = this.db.prepare(
        'DELETE FROM saved_private_rooms WHERE id = ? AND user_id = ?'
      );
      for (const oldRow of toDelete) {
        const delRes = delStmt.run(oldRow.id, input.userId);
        if (Number(delRes.changes ?? 0) > 0) {
          replacedIds.push(oldRow.id);
        }
      }

      this.db.exec('COMMIT');
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // ignore rollback error if transaction already aborted
      }
      throw err;
    }

    return {
      saved: {
        id: newId,
        roomId: cleanRoomId,
        title: cleanTitle,
        updatedAt,
      },
      replacedIds,
      quota,
    };
  }

  // ---------- Stage 4: Image Abuse Reports (Server-Authoritative, 1 Report / User / Image) ----------

  public createImageReport(input: {
    roomId: string;
    imageId: string;
    imageAuthorId?: string | null;
    reporterKey: string;
    reporterName: string;
    reason?: string;
    imageSnapshotMeta?: Record<string, unknown>;
  }): { created: boolean; duplicate: boolean; reportCount: number; reportId?: string } {
    const cleanRoomId = normalizeRoomCode(input.roomId);
    const cleanImageId = sanitizeIdentifierId(input.imageId, 80);
    const cleanReporterKey = sanitizeIdentifierId(input.reporterKey, 96);
    if (!cleanImageId || !cleanReporterKey) {
      throw new Error('Thông tin báo cáo không hợp lệ.');
    }

    const cleanAuthorId = input.imageAuthorId ? sanitizeIdentifierId(input.imageAuthorId, 80) || null : null;
    const cleanReporterName = sanitizeDisplayName(input.reporterName, 'Thành viên');
    const cleanReason = sanitizeReportReason(input.reason ?? '');
    const metaJson = (() => {
      try {
        return JSON.stringify(input.imageSnapshotMeta ?? {}).slice(0, 2000);
      } catch {
        return '{}';
      }
    })();

    const id = `rpt_${crypto.randomBytes(10).toString('hex')}`;
    const createdAt = new Date().toISOString();

    const insertRes = this.db
      .prepare(
        `INSERT OR IGNORE INTO image_reports (
          id, room_id, image_id, image_author_id, reporter_key, reporter_name, reason, image_snapshot_meta, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        cleanRoomId,
        cleanImageId,
        cleanAuthorId,
        cleanReporterKey,
        cleanReporterName,
        cleanReason,
        metaJson,
        createdAt
      );

    const created = Number(insertRes.changes ?? 0) > 0;
    const reportCount = this.countImageReports(cleanRoomId, cleanImageId);
    return {
      created,
      duplicate: !created,
      reportCount,
      reportId: created ? id : undefined,
    };
  }

  public countImageReports(roomId: string, imageId: string): number {
    const cleanRoomId = normalizeRoomCode(roomId);
    const cleanImageId = sanitizeIdentifierId(imageId, 80);
    if (!cleanImageId) return 0;
    const row = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM image_reports WHERE room_id = ? AND image_id = ?')
      .get(cleanRoomId, cleanImageId) as { cnt: number } | undefined;
    return Number(row?.cnt ?? 0);
  }

  public listImageReports(limit = 100): ImageReportRecord[] {
    const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));
    const rows = this.db
      .prepare(
        `SELECT id, room_id, image_id, image_author_id, reporter_key, reporter_name, reason, image_snapshot_meta, created_at
         FROM image_reports
         ORDER BY created_at DESC
         LIMIT ?`
      )
      .all(safeLimit) as Array<{
      id: string;
      room_id: string;
      image_id: string;
      image_author_id: string | null;
      reporter_key: string;
      reporter_name: string;
      reason: string;
      image_snapshot_meta: string;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      roomId: r.room_id,
      imageId: r.image_id,
      imageAuthorId: r.image_author_id,
      reporterKey: r.reporter_key,
      reporterName: r.reporter_name,
      reason: r.reason,
      imageSnapshotMeta: r.image_snapshot_meta,
      createdAt: r.created_at,
    }));
  }

  // ---------- Persistent Image Hearts (Saved on Server SQLite) ----------

  public setImageHeart(roomId: string, imageId: string, userId: string, userName: string): void {
    const cleanRoomId = normalizeRoomCode(roomId);
    const cleanImageId = sanitizeIdentifierId(imageId, 80);
    const cleanUserId = sanitizeIdentifierId(userId, 96);
    if (!cleanImageId || !cleanUserId) return;
    const cleanName = sanitizeDisplayName(userName, 'Thành viên');
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO image_hearts (room_id, image_id, user_id, user_name, created_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(room_id, image_id, user_id)
         DO UPDATE SET user_name = excluded.user_name`
      )
      .run(cleanRoomId, cleanImageId, cleanUserId, cleanName, now);
  }

  public removeImageHeart(roomId: string, imageId: string, userId: string): void {
    const cleanRoomId = normalizeRoomCode(roomId);
    const cleanImageId = sanitizeIdentifierId(imageId, 80);
    const cleanUserId = sanitizeIdentifierId(userId, 96);
    if (!cleanImageId || !cleanUserId) return;
    this.db
      .prepare('DELETE FROM image_hearts WHERE room_id = ? AND image_id = ? AND user_id = ?')
      .run(cleanRoomId, cleanImageId, cleanUserId);
  }

  public loadRoomImageHearts(
    roomId: string
  ): Record<string, Array<{ userId: string; userName: string }>> {
    const cleanRoomId = normalizeRoomCode(roomId);
    const rows = this.db
      .prepare(
        'SELECT image_id, user_id, user_name FROM image_hearts WHERE room_id = ? ORDER BY created_at ASC'
      )
      .all(cleanRoomId) as Array<{ image_id: string; user_id: string; user_name: string }>;
    const grouped: Record<string, Array<{ userId: string; userName: string }>> = {};
    for (const r of rows) {
      if (!grouped[r.image_id]) grouped[r.image_id] = [];
      grouped[r.image_id].push({ userId: r.user_id, userName: r.user_name });
    }
    return grouped;
  }

  public deleteImageHearts(roomId: string, imageId: string): void {
    const cleanRoomId = normalizeRoomCode(roomId);
    const cleanImageId = sanitizeIdentifierId(imageId, 80);
    if (!cleanImageId) return;
    this.db
      .prepare('DELETE FROM image_hearts WHERE room_id = ? AND image_id = ?')
      .run(cleanRoomId, cleanImageId);
  }

  public updateImageHeartUserName(roomId: string, userId: string, userName: string): void {
    const cleanRoomId = normalizeRoomCode(roomId);
    const cleanUserId = sanitizeIdentifierId(userId, 96);
    if (!cleanUserId) return;
    const cleanName = sanitizeDisplayName(userName, 'Thành viên');
    this.db
      .prepare('UPDATE image_hearts SET user_name = ? WHERE room_id = ? AND user_id = ?')
      .run(cleanName, cleanRoomId, cleanUserId);
  }

  public saveProtectedMedia(record: {
    id: string;
    roomId: string;
    mimeType: string;
    payload: Uint8Array;
    createdAt: string;
  }): void {
    const cleanId = sanitizeIdentifierId(record.id, 64);
    if (!cleanId) return;
    const cleanRoomId = normalizeRoomCode(record.roomId || 'GLOBAL');
    this.db
      .prepare(
        `INSERT INTO protected_media (id, room_id, mime_type, payload, created_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, mime_type = excluded.mime_type`
      )
      .run(cleanId, cleanRoomId, record.mimeType || 'image/png', record.payload, record.createdAt);
  }

  public getProtectedMedia(id: string): {
    id: string;
    roomId: string;
    mimeType: string;
    payload: Uint8Array;
    createdAt: string;
  } | null {
    const cleanId = sanitizeIdentifierId(id, 64);
    if (!cleanId) return null;
    const row = this.db
      .prepare('SELECT id, room_id, mime_type, payload, created_at FROM protected_media WHERE id = ?')
      .get(cleanId) as
      | { id: string; room_id: string; mime_type: string; payload: Uint8Array; created_at: string }
      | undefined;
    if (!row) return null;
    return {
      id: row.id,
      roomId: row.room_id,
      mimeType: row.mime_type,
      payload: row.payload instanceof Uint8Array ? row.payload : new Uint8Array(row.payload),
      createdAt: row.created_at,
    };
  }

  public deleteProtectedMedia(id: string): void {
    const cleanId = sanitizeIdentifierId(id, 64);
    if (!cleanId) return;
    this.db.prepare('DELETE FROM protected_media WHERE id = ?').run(cleanId);
  }

  public getTotalProtectedMediaBytes(): number {
    const row = this.db
      .prepare('SELECT COALESCE(SUM(LENGTH(payload)), 0) AS total_bytes FROM protected_media')
      .get() as { total_bytes?: number } | undefined;
    return Number(row?.total_bytes ?? 0);
  }

  public deleteProtectedMediaForRoom(roomId: string): number {
    const cleanRoomId = normalizeRoomCode(roomId);
    const res = this.db
      .prepare('DELETE FROM protected_media WHERE room_id = ?')
      .run(cleanRoomId);
    return Number(res.changes ?? 0);
  }

  public deleteImageHeartsForRoom(roomId: string): number {
    const cleanRoomId = normalizeRoomCode(roomId);
    const res = this.db
      .prepare('DELETE FROM image_hearts WHERE room_id = ?')
      .run(cleanRoomId);
    return Number(res.changes ?? 0);
  }

  public getDailyImageUploadCount(ownerKey: string, dayKey = getDailyQuotaDayKey()): number {
    const cleanOwner = sanitizeIdentifierId(ownerKey, 96);
    if (!cleanOwner) return 0;
    const row = this.db
      .prepare('SELECT upload_count FROM daily_image_uploads WHERE owner_key = ? AND day_key = ? LIMIT 1')
      .get(cleanOwner, dayKey) as { upload_count?: number } | undefined;
    return Number(row?.upload_count ?? 0);
  }

  public incrementDailyImageUploadCount(ownerKey: string, dayKey = getDailyQuotaDayKey()): number {
    const cleanOwner = sanitizeIdentifierId(ownerKey, 96);
    if (!cleanOwner) return 0;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO daily_image_uploads (owner_key, day_key, upload_count, updated_at)
         VALUES (?, ?, 1, ?)
         ON CONFLICT(owner_key, day_key) DO UPDATE SET
           upload_count = daily_image_uploads.upload_count + 1,
           updated_at = excluded.updated_at`
      )
      .run(cleanOwner, dayKey, now);
    return this.getDailyImageUploadCount(cleanOwner, dayKey);
  }

  public getWindowImageUploadState(
    ownerKey: string,
    nowMs = Date.now(),
    windowMs = IMAGE_QUOTA_WINDOW_MS
  ): { used: number; windowStart: number | null; resetAt: number | null } {
    const cleanOwner = sanitizeIdentifierId(ownerKey, 96);
    if (!cleanOwner) return { used: 0, windowStart: null, resetAt: null };
    const row = this.db
      .prepare('SELECT window_start, upload_count FROM image_upload_windows WHERE owner_key = ? LIMIT 1')
      .get(cleanOwner) as { window_start?: number; upload_count?: number } | undefined;
    if (!row) return { used: 0, windowStart: null, resetAt: null };
    const windowStart = Number(row.window_start ?? 0);
    const count = Number(row.upload_count ?? 0);
    if (!Number.isFinite(windowStart) || windowStart <= 0 || nowMs - windowStart >= windowMs) {
      return { used: 0, windowStart: null, resetAt: null };
    }
    return {
      used: Math.max(0, count),
      windowStart,
      resetAt: windowStart + windowMs,
    };
  }

  public incrementWindowImageUploadCount(
    ownerKey: string,
    nowMs = Date.now(),
    windowMs = IMAGE_QUOTA_WINDOW_MS
  ): { used: number; windowStart: number; resetAt: number } {
    const cleanOwner = sanitizeIdentifierId(ownerKey, 96);
    if (!cleanOwner) return { used: 0, windowStart: nowMs, resetAt: nowMs + windowMs };
    const existing = this.getWindowImageUploadState(cleanOwner, nowMs, windowMs);
    const nowIso = new Date(nowMs).toISOString();
    if (!existing.windowStart) {
      this.db
        .prepare(
          `INSERT INTO image_upload_windows (owner_key, window_start, upload_count, updated_at)
           VALUES (?, ?, 1, ?)
           ON CONFLICT(owner_key) DO UPDATE SET
             window_start = excluded.window_start,
             upload_count = 1,
             updated_at = excluded.updated_at`
        )
        .run(cleanOwner, nowMs, nowIso);
      return { used: 1, windowStart: nowMs, resetAt: nowMs + windowMs };
    }
    const nextUsed = existing.used + 1;
    this.db
      .prepare(
        `UPDATE image_upload_windows
         SET upload_count = ?, updated_at = ?
         WHERE owner_key = ?`
      )
      .run(nextUsed, nowIso, cleanOwner);
    return {
      used: nextUsed,
      windowStart: existing.windowStart,
      resetAt: existing.windowStart + windowMs,
    };
  }

  public getAvatarUpdatedAt(ownerKey: string): number | null {
    const cleanOwner = sanitizeIdentifierId(ownerKey, 96);
    if (!cleanOwner) return null;
    const row = this.db
      .prepare('SELECT updated_at FROM notri_avatar_cooldowns WHERE owner_key = ? LIMIT 1')
      .get(cleanOwner) as { updated_at?: number } | undefined;
    const ts = Number(row?.updated_at ?? 0);
    return Number.isFinite(ts) && ts > 0 ? ts : null;
  }

  public setAvatarUpdatedAt(ownerKey: string, timestampMs = Date.now()): void {
    const cleanOwner = sanitizeIdentifierId(ownerKey, 96);
    if (!cleanOwner) return;
    this.db
      .prepare(
        `INSERT INTO notri_avatar_cooldowns (owner_key, updated_at)
         VALUES (?, ?)
         ON CONFLICT(owner_key) DO UPDATE SET updated_at = excluded.updated_at`
      )
      .run(cleanOwner, Math.round(timestampMs));
  }

  /**
   * Idempotently persists a completed Spatial Rift session reported by Cloud Run (or local Rift).
   * Duplicate deliveries of the same `sid` (webhook + client receipt) are safely ignored.
   */
  public recordRiftSessionResult(
    result: RiftSessionResultPayload
  ): { inserted: boolean; stats: RiftPlayerStatsRecord } {
    const cleanSid = sanitizeIdentifierId(result.sid, 64);
    const cleanUid = sanitizeIdentifierId(result.uid, 96);
    const cleanRoom = normalizeRoomCode(result.roomId || 'ANVA-PUBLIC') || 'ANVA-PUBLIC';
    const cleanName = sanitizeDisplayName(result.playerName || 'Explorer', 'Explorer');
    const peakMass = Math.max(0, Math.round(result.peakMass || 0));
    const finalMass = Math.max(0, Math.round(result.finalMass || 0));
    const gameXp = Math.max(0, Math.round(result.gameXp || 0));
    const gameTier = Math.max(1, Math.min(99, Math.round(result.gameTier || 1)));
    const kills = Math.max(0, Math.round(result.kills || 0));
    const deaths = Math.max(0, Math.round(result.deaths || 0));
    const durationSec = Math.max(0, Math.round(result.durationSec || 0));
    const endedAtIso = new Date(
      Number.isFinite(result.endedAt) && result.endedAt > 0 ? result.endedAt : Date.now()
    ).toISOString();
    const nowIso = new Date().toISOString();

    const insertRes = this.db
      .prepare(
        `INSERT OR IGNORE INTO rift_sessions (
          session_id, user_id, room_id, player_name,
          peak_mass, final_mass, game_xp, game_tier,
          kills, deaths, duration_sec, ended_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        cleanSid,
        cleanUid,
        cleanRoom,
        cleanName,
        peakMass,
        finalMass,
        gameXp,
        gameTier,
        kills,
        deaths,
        durationSec,
        endedAtIso,
        nowIso
      );

    const inserted = Number(insertRes.changes) > 0;
    if (inserted) {
      this.db
        .prepare(
          `INSERT INTO rift_player_stats (
            user_id, best_peak_mass, best_game_tier, total_games,
            total_game_xp, total_kills, total_duration_sec, last_played_at
          ) VALUES (?, ?, ?, 1, ?, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            best_peak_mass = MAX(rift_player_stats.best_peak_mass, excluded.best_peak_mass),
            best_game_tier = MAX(rift_player_stats.best_game_tier, excluded.best_game_tier),
            total_games = rift_player_stats.total_games + 1,
            total_game_xp = rift_player_stats.total_game_xp + excluded.total_game_xp,
            total_kills = rift_player_stats.total_kills + excluded.total_kills,
            total_duration_sec = rift_player_stats.total_duration_sec + excluded.total_duration_sec,
            last_played_at = excluded.last_played_at`
        )
        .run(cleanUid, peakMass, gameTier, gameXp, kills, durationSec, endedAtIso);
    }

    const stats = this.getRiftPlayerStats(cleanUid) ?? {
      userId: cleanUid,
      bestPeakMass: peakMass,
      bestGameTier: gameTier,
      totalGames: 1,
      totalGameXp: gameXp,
      totalKills: kills,
      totalDurationSec: durationSec,
      lastPlayedAt: endedAtIso,
    };
    return { inserted, stats };
  }

  public getRiftPlayerStats(userId: string): RiftPlayerStatsRecord | null {
    const cleanUid = sanitizeIdentifierId(userId, 96);
    if (!cleanUid) return null;
    const row = this.db
      .prepare(
        `SELECT user_id, best_peak_mass, best_game_tier, total_games,
                total_game_xp, total_kills, total_duration_sec, last_played_at
         FROM rift_player_stats WHERE user_id = ? LIMIT 1`
      )
      .get(cleanUid) as
      | {
          user_id: string;
          best_peak_mass: number;
          best_game_tier: number;
          total_games: number;
          total_game_xp: number;
          total_kills: number;
          total_duration_sec: number;
          last_played_at: string;
        }
      | undefined;
    if (!row) return null;
    return {
      userId: row.user_id,
      bestPeakMass: Number(row.best_peak_mass) || 0,
      bestGameTier: Number(row.best_game_tier) || 1,
      totalGames: Number(row.total_games) || 0,
      totalGameXp: Number(row.total_game_xp) || 0,
      totalKills: Number(row.total_kills) || 0,
      totalDurationSec: Number(row.total_duration_sec) || 0,
      lastPlayedAt: row.last_played_at,
    };
  }

  public getRiftRecentSessions(userId: string, limit = 10): RiftSessionRecord[] {
    const cleanUid = sanitizeIdentifierId(userId, 96);
    if (!cleanUid) return [];
    const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
    const rows = this.db
      .prepare(
        `SELECT session_id, user_id, room_id, player_name, peak_mass, final_mass,
                game_xp, game_tier, kills, deaths, duration_sec, ended_at
         FROM rift_sessions
         WHERE user_id = ?
         ORDER BY ended_at DESC
         LIMIT ?`
      )
      .all(cleanUid, safeLimit) as Array<{
      session_id: string;
      user_id: string;
      room_id: string;
      player_name: string;
      peak_mass: number;
      final_mass: number;
      game_xp: number;
      game_tier: number;
      kills: number;
      deaths: number;
      duration_sec: number;
      ended_at: string;
    }>;
    return rows.map((r) => ({
      sessionId: r.session_id,
      userId: r.user_id,
      roomId: r.room_id,
      playerName: r.player_name,
      peakMass: Number(r.peak_mass) || 0,
      finalMass: Number(r.final_mass) || 0,
      gameXp: Number(r.game_xp) || 0,
      gameTier: Number(r.game_tier) || 1,
      kills: Number(r.kills) || 0,
      deaths: Number(r.deaths) || 0,
      durationSec: Number(r.duration_sec) || 0,
      endedAt: r.ended_at,
    }));
  }

  public close(): void {
    this.db.close();
  }
}
