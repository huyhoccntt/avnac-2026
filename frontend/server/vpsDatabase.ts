import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';

export interface VpsUserRecord {
  id: string;
  username: string;
  email: string;
  displayName: string;
  avatarId: string;
  role: 'teacher' | 'student';
  firebaseUid: string | null;
  authProvider: 'firebase' | 'vps';
  createdAt: string;
  updatedAt: string;
}

export interface VpsBoardSummary {
  id: string;
  roomId: string;
  title: string;
  updatedAt: string;
}

export interface VpsBoardDetail extends VpsBoardSummary {
  ownerId: string;
  documentJson: string;
}

interface RawUserRow {
  id: string;
  username: string;
  email: string;
  password_hash: string;
  display_name: string;
  avatar_id: string;
  role: string;
  firebase_uid?: string | null;
  created_at: string;
  updated_at: string;
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const PASSWORD_KEYLEN = 64;

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, PASSWORD_KEYLEN).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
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

function normalizeUserRow(row: RawUserRow): VpsUserRecord {
  const firebaseUid = row.firebase_uid ?? null;
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    displayName: row.display_name,
    avatarId: row.avatar_id,
    role: row.role === 'teacher' ? 'teacher' : 'student',
    firebaseUid,
    authProvider: firebaseUid ? 'firebase' : 'vps',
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

/**
 * Standalone SQLite Database for self-hosted VPS deployment (built on Node.js v22 native `node:sqlite`).
 * Zero external database server required — stores ACID tables in a single file (`VPS_DB_PATH`) with
 * parameterized prepared statements, scrypt password hashing, and HMAC-hashed session tokens.
 */
export class VpsDatabase {
  private db: DatabaseSync;
  private dbPath: string;
  private tokenPepper: string;

  constructor(options?: { dbPath?: string; tokenPepper?: string }) {
    const resolvedPath =
      options?.dbPath === ':memory:'
        ? ':memory:'
        : path.resolve(options?.dbPath || process.env.VPS_DB_PATH || './data/anva-world.db');

    if (resolvedPath !== ':memory:') {
      fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    }

    this.dbPath = resolvedPath;
    this.tokenPepper =
      options?.tokenPepper ||
      process.env.VPS_AUTH_SECRET ||
      crypto.randomBytes(32).toString('hex');

    this.db = new DatabaseSync(resolvedPath);
    this.initSchema();
  }

  private initSchema(): void {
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
        role TEXT NOT NULL DEFAULT 'student',
        firebase_uid TEXT,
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

      CREATE TABLE IF NOT EXISTS saved_boards (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        room_id TEXT NOT NULL DEFAULT 'ANVA-01',
        title TEXT NOT NULL,
        document_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_saved_boards_owner ON saved_boards(owner_id, updated_at DESC);
    `);

    // Safe non-destructive migration for existing SQLite databases created before Hybrid Firebase Auth
    const cols = this.db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === 'firebase_uid')) {
      this.db.exec('ALTER TABLE users ADD COLUMN firebase_uid TEXT');
    }
    this.db.exec(
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase_uid ON users(firebase_uid) WHERE firebase_uid IS NOT NULL'
    );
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

  public registerUser(input: {
    username: string;
    email: string;
    password: string;
    displayName?: string;
    avatarId?: string;
  }): { user: VpsUserRecord; token: string } {
    const username = validateUsername(input.username);
    if (!username) {
      throw new Error('Tên đăng nhập phải dài 3–24 ký tự (chữ thường, số, _, ., -).');
    }

    const email = validateEmail(input.email);
    if (!email) {
      throw new Error('Địa chỉ email không hợp lệ.');
    }

    if (typeof input.password !== 'string' || input.password.length < 6 || input.password.length > 128) {
      throw new Error('Mật khẩu phải từ 6 đến 128 ký tự.');
    }

    const existing = this.db
      .prepare('SELECT id, username, email FROM users WHERE username = ? OR email = ? LIMIT 1')
      .get(username, email) as { id: string; username: string; email: string } | undefined;

    if (existing) {
      if (existing.username.toLowerCase() === username) {
        throw new Error('Tên đăng nhập này đã được sử dụng.');
      }
      throw new Error('Email này đã được đăng ký.');
    }

    const now = new Date().toISOString();
    const id = `usr_${crypto.randomBytes(10).toString('hex')}`;
    const displayName = (input.displayName || username).trim().slice(0, 24) || username;
    const avatarId = (input.avatarId || 'nian').trim().slice(0, 40) || 'nian';
    const passwordHash = hashPassword(input.password);

    this.db
      .prepare(
        `INSERT INTO users (id, username, email, password_hash, display_name, avatar_id, role, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'student', ?, ?)`
      )
      .run(id, username, email, passwordHash, displayName, avatarId, now, now);

    const token = this.createSession(id);
    const created = this.getUserById(id)!;
    return { user: created, token };
  }

  public loginUser(input: {
    identifier: string;
    password: string;
  }): { user: VpsUserRecord; token: string } {
    const identifier = (input.identifier || '').trim().toLowerCase();
    if (!identifier || typeof input.password !== 'string' || !input.password) {
      throw new Error('Vui lòng nhập đầy đủ tài khoản và mật khẩu.');
    }

    const row = this.db
      .prepare('SELECT * FROM users WHERE username = ? OR email = ? LIMIT 1')
      .get(identifier, identifier) as RawUserRow | undefined;

    if (!row || !verifyPassword(input.password, row.password_hash)) {
      throw new Error('Tên đăng nhập/email hoặc mật khẩu không chính xác.');
    }

    const token = this.createSession(row.id);
    return { user: normalizeUserRow(row), token };
  }

  private createSession(userId: string): string {
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashSessionToken(rawToken, this.tokenPepper);
    const nowMs = Date.now();
    const expiresAt = nowMs + SESSION_TTL_MS;

    // Purge expired sessions opportunistically
    this.db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(nowMs);
    this.db
      .prepare(
        'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
      )
      .run(tokenHash, userId, expiresAt, new Date(nowMs).toISOString());

    return rawToken;
  }

  public verifySessionToken(rawToken: string): VpsUserRecord | null {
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

  public getUserById(userId: string): VpsUserRecord | null {
    const row = this.db
      .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
      .get(userId) as RawUserRow | undefined;
    return row ? normalizeUserRow(row) : null;
  }

  public getUserByFirebaseUid(firebaseUid: string): VpsUserRecord | null {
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

  /**
   * Resolves or creates a VPS SQLite user row for a cryptographically verified Firebase Auth identity.
   * Preserves existing saved boards if an account with the same verified email already exists.
   */
  public upsertFirebaseUser(input: {
    firebaseUid: string;
    email: string;
    emailVerified?: boolean;
    displayName?: string;
    avatarId?: string;
  }): VpsUserRecord {
    const cleanUid = (input.firebaseUid || '').trim();
    if (!cleanUid) {
      throw new Error('Thiếu mã định danh Firebase UID.');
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
      if (existingByEmail && !existingByEmail.firebase_uid) {
        const updatedAt = new Date().toISOString();
        this.db
          .prepare('UPDATE users SET firebase_uid = ?, updated_at = ? WHERE id = ?')
          .run(cleanUid, updatedAt, existingByEmail.id);
        return this.getUserById(existingByEmail.id)!;
      }
    }

    const now = new Date().toISOString();
    const id = `usr_${crypto.randomBytes(10).toString('hex')}`;
    const resolvedEmail = cleanEmail || `${cleanUid.slice(0, 20)}@firebase.anva.local`;
    const emailPrefix = resolvedEmail.split('@')[0] || 'member';
    const username = this.generateUniqueUsername(emailPrefix);
    const displayName = (input.displayName || emailPrefix).trim().slice(0, 24) || username;
    const avatarId = (input.avatarId || 'nian').trim().slice(0, 40) || 'nian';

    this.db
      .prepare(
        `INSERT INTO users (id, username, email, password_hash, display_name, avatar_id, role, firebase_uid, created_at, updated_at)
         VALUES (?, ?, ?, 'firebase-managed', ?, ?, 'student', ?, ?, ?)`
      )
      .run(id, username, resolvedEmail, displayName, avatarId, cleanUid, now, now);

    return this.getUserById(id)!;
  }

  public updateUserProfile(
    userId: string,
    patch: { displayName?: string; avatarId?: string }
  ): VpsUserRecord | null {
    const current = this.getUserById(userId);
    if (!current) return null;

    const nextDisplayName =
      typeof patch.displayName === 'string' && patch.displayName.trim()
        ? patch.displayName.trim().slice(0, 24)
        : current.displayName;
    const nextAvatarId =
      typeof patch.avatarId === 'string' && patch.avatarId.trim()
        ? patch.avatarId.trim().slice(0, 40)
        : current.avatarId;
    const updatedAt = new Date().toISOString();

    this.db
      .prepare('UPDATE users SET display_name = ?, avatar_id = ?, updated_at = ? WHERE id = ?')
      .run(nextDisplayName, nextAvatarId, updatedAt, userId);

    return this.getUserById(userId);
  }

  public listUserBoards(ownerId: string): VpsBoardSummary[] {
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
  ): VpsBoardSummary {
    const cleanTitle = (input.title || 'Anva World').trim().slice(0, 80) || 'Anva World';
    const cleanRoomId = (input.roomId || 'ANVA-01').trim().slice(0, 32).toUpperCase() || 'ANVA-01';
    if (typeof input.documentJson !== 'string' || input.documentJson.length > 10 * 1024 * 1024) {
      throw new Error('Dữ liệu bài giảng vượt quá kích thước cho phép (tối đa 10MB).');
    }
    const updatedAt = new Date().toISOString();

    if (input.id) {
      const existing = this.db
        .prepare('SELECT id FROM saved_boards WHERE id = ? AND owner_id = ? LIMIT 1')
        .get(input.id, ownerId) as { id: string } | undefined;
      if (existing) {
        this.db
          .prepare(
            'UPDATE saved_boards SET room_id = ?, title = ?, document_json = ?, updated_at = ? WHERE id = ? AND owner_id = ?'
          )
          .run(cleanRoomId, cleanTitle, input.documentJson, updatedAt, existing.id, ownerId);
        return { id: existing.id, roomId: cleanRoomId, title: cleanTitle, updatedAt };
      }
    }

    const id = `brd_${crypto.randomBytes(10).toString('hex')}`;
    this.db
      .prepare(
        'INSERT INTO saved_boards (id, owner_id, room_id, title, document_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(id, ownerId, cleanRoomId, cleanTitle, input.documentJson, updatedAt);

    return { id, roomId: cleanRoomId, title: cleanTitle, updatedAt };
  }

  public getUserBoard(ownerId: string, boardId: string): VpsBoardDetail | null {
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

  public close(): void {
    this.db.close();
  }
}
