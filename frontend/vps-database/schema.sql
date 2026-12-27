-- ============================================================================
-- Anva World — Standalone Self-Hosted VPS Database Schema
-- ============================================================================
-- Default Engine : SQLite (Node.js 22+ built-in `node:sqlite`, WAL mode)
-- Auto-Migration : server/vpsDatabase.ts automatically executes these exact
--                  tables on startup at VPS_DB_PATH (default: ./data/anva-world.db).
--
-- You can also inspect or apply this schema manually with:
--   sqlite3 ./data/anva-world.db < vps-database/schema.sql
-- ============================================================================

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- 1. Accounts & Chibi Character Profiles (supports both Hybrid Firebase Auth and native VPS accounts)
CREATE TABLE IF NOT EXISTS users (
  id             TEXT PRIMARY KEY,
  username       TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email          TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash  TEXT NOT NULL,          -- scrypt$saltHex$derivedHex or 'firebase-managed'
  display_name   TEXT NOT NULL,
  avatar_id      TEXT NOT NULL DEFAULT 'nian',
  role           TEXT NOT NULL DEFAULT 'student',
  firebase_uid   TEXT,                   -- linked Firebase Auth UID for Google Sign-In
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase_uid
  ON users(firebase_uid) WHERE firebase_uid IS NOT NULL;

-- 2. Revocable Bearer Sessions (only HMAC-SHA256 digest of token is stored; 7-day TTL)
CREATE TABLE IF NOT EXISTS sessions (
  token_hash     TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL,
  expires_at     INTEGER NOT NULL,
  created_at     TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

-- 3. Saved Whiteboards per Account (strict owner_id isolation)
CREATE TABLE IF NOT EXISTS saved_boards (
  id             TEXT PRIMARY KEY,
  owner_id       TEXT NOT NULL,
  room_id        TEXT NOT NULL DEFAULT 'ANVA-01',
  title          TEXT NOT NULL,
  document_json  TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_saved_boards_owner
  ON saved_boards(owner_id, updated_at DESC);

-- ============================================================================
-- Optional PostgreSQL 15+ Equivalent (if you ever scale to PostgreSQL)
-- ============================================================================
-- CREATE EXTENSION IF NOT EXISTS citext;
--
-- CREATE TABLE IF NOT EXISTS users (
--   id             TEXT PRIMARY KEY,
--   username       CITEXT NOT NULL UNIQUE,
--   email          CITEXT NOT NULL UNIQUE,
--   password_hash  TEXT NOT NULL,
--   display_name   TEXT NOT NULL,
--   avatar_id      TEXT NOT NULL DEFAULT 'nian',
--   role           TEXT NOT NULL DEFAULT 'student',
--   created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
--   updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
-- );
--
-- CREATE TABLE IF NOT EXISTS sessions (
--   token_hash     TEXT PRIMARY KEY,
--   user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
--   expires_at     BIGINT NOT NULL,
--   created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
-- );
-- CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
-- CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
--
-- CREATE TABLE IF NOT EXISTS saved_boards (
--   id             TEXT PRIMARY KEY,
--   owner_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
--   room_id        TEXT NOT NULL DEFAULT 'ANVA-01',
--   title          TEXT NOT NULL,
--   document_json  JSONB NOT NULL,
--   updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
-- );
-- CREATE INDEX IF NOT EXISTS idx_saved_boards_owner
--   ON saved_boards(owner_id, updated_at DESC);
