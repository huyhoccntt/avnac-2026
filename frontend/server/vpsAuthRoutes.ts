import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import {
  getConfiguredFirebaseProjectId,
  isFirebaseAuthVerifierEnabled,
  verifyFirebaseIdToken,
  type FirebaseTokenVerifierFn,
} from './firebaseTokenVerifier.ts';
import { VpsDatabase, type VpsUserRecord } from './vpsDatabase.ts';

interface AuthenticatedRequest extends Request {
  vpsUser?: VpsUserRecord;
  vpsToken?: string;
  authKind?: 'vps' | 'firebase';
}

const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_ATTEMPTS = 30;
const authAttempts = new Map<string, { count: number; resetAt: number }>();

function checkAuthRateLimit(req: Request, res: Response): boolean {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = authAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    authAttempts.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  entry.count += 1;
  if (entry.count > RATE_MAX_ATTEMPTS) {
    res.status(429).json({ error: 'Quá nhiều lần thử đăng nhập. Vui lòng thử lại sau ít phút.' });
    return false;
  }
  return true;
}

const DEFAULT_CUSTOM_DOMAIN_ORIGINS = [
  'https://anvaworld.io.vn',
  'https://www.anvaworld.io.vn',
  'https://api.anvaworld.io.vn',
];

function parseAllowedOrigins(): Set<string> {
  const raw = process.env.VPS_ALLOWED_ORIGINS || '';
  const origins = new Set<string>(DEFAULT_CUSTOM_DOMAIN_ORIGINS);
  for (const part of raw.split(',')) {
    const clean = part.trim().replace(/\/+$/, '');
    if (clean) origins.add(clean);
  }
  const appUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (appUrl) {
    try {
      origins.add(new URL(appUrl).origin);
    } catch {
      // ignore invalid APP_URL
    }
  }
  return origins;
}

function isOriginAllowed(req: Request, origin: string, allowlist: Set<string>): boolean {
  const normalized = origin.trim().replace(/\/+$/, '');
  if (allowlist.has(normalized)) return true;

  // Always allow exact same-origin requests (respecting reverse proxy X-Forwarded-Host)
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host || '';
  if (host) {
    try {
      const parsed = new URL(normalized);
      if (parsed.host === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || typeof auth !== 'string') return null;
  if (!auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return token.length > 0 ? token : null;
}

/**
 * Mounts VPS Database & Auth REST API (`/api/auth/*`, `/api/boards/*`, `/api/vps/status`)
 * onto the Express server with strict allowlisted CORS (never wildcard `*` on auth routes)
 * and Bearer-token authentication.
 */
export function createVpsApiRouter(
  db: VpsDatabase,
  verifyFirebaseToken: FirebaseTokenVerifierFn = verifyFirebaseIdToken
): express.Router {
  const router = express.Router();
  const allowedOrigins = parseAllowedOrigins();

  // Strict origin-checked CORS middleware for cross-origin frontend -> VPS connections
  router.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin) {
      if (isOriginAllowed(req, origin, allowedOrigins)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      } else if (req.method === 'OPTIONS') {
        res.status(403).json({ error: 'Origin không nằm trong danh sách VPS_ALLOWED_ORIGINS.' });
        return;
      }
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const requireAuth = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Vui lòng đăng nhập để thực hiện thao tác này.' });
      return;
    }

    // 1. Check native VPS SQLite session token first
    const localUser = db.verifySessionToken(token);
    if (localUser) {
      req.vpsUser = localUser;
      req.vpsToken = token;
      req.authKind = 'vps';
      next();
      return;
    }

    // 2. Fallback: cryptographically verify Firebase ID Token (Hybrid Firebase Auth + VPS SQLite)
    const firebaseIdentity = await verifyFirebaseToken(token);
    if (firebaseIdentity) {
      const fbUser =
        db.getUserByFirebaseUid(firebaseIdentity.uid) ??
        db.upsertFirebaseUser({
          firebaseUid: firebaseIdentity.uid,
          email: firebaseIdentity.email,
          emailVerified: firebaseIdentity.emailVerified,
          displayName: firebaseIdentity.displayName,
        });
      req.vpsUser = fbUser;
      req.vpsToken = token;
      req.authKind = 'firebase';
      next();
      return;
    }

    res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ.' });
  };

  // Public VPS Database + Hybrid Auth status check
  router.get('/vps/status', (_req: Request, res: Response) => {
    const status = db.getStatus();
    res.json({
      ok: true,
      engine: status.engine,
      dbFile: status.dbPath,
      firebaseAuth: isFirebaseAuthVerifierEnabled(),
      firebaseProjectId: getConfiguredFirebaseProjectId(),
      tables: ['users', 'sessions', 'saved_boards'],
    });
  });

  // Exchange / sync a verified Firebase Auth ID Token into the VPS SQLite users table
  router.post('/auth/firebase', async (req: Request, res: Response) => {
    if (!checkAuthRateLimit(req, res)) return;
    try {
      const body = req.body ?? {};
      const token =
        extractBearerToken(req) || (typeof body.idToken === 'string' ? body.idToken.trim() : '');
      if (!token) {
        res.status(400).json({ error: 'Thiếu Firebase ID Token.' });
        return;
      }

      const identity = await verifyFirebaseToken(token);
      if (!identity) {
        res.status(401).json({ error: 'Mã xác thực Firebase không hợp lệ hoặc đã hết hạn.' });
        return;
      }

      const user = db.upsertFirebaseUser({
        firebaseUid: identity.uid,
        email: identity.email,
        emailVerified: identity.emailVerified,
        displayName: identity.displayName,
        avatarId: typeof body.avatarId === 'string' ? body.avatarId : undefined,
      });

      res.json({ user });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Đồng bộ tài khoản Firebase với VPS thất bại.';
      res.status(500).json({ error: msg });
    }
  });

  // Register new account in VPS DB
  router.post('/auth/register', (req: Request, res: Response) => {
    if (!checkAuthRateLimit(req, res)) return;
    try {
      const body = req.body ?? {};
      const { user, token } = db.registerUser({
        username: String(body.username ?? ''),
        email: String(body.email ?? ''),
        password: String(body.password ?? ''),
        displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
        avatarId: typeof body.avatarId === 'string' ? body.avatarId : undefined,
      });
      res.status(201).json({ user, token });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Đăng ký tài khoản thất bại.';
      res.status(400).json({ error: msg });
    }
  });

  // Login with username or email + password
  router.post('/auth/login', (req: Request, res: Response) => {
    if (!checkAuthRateLimit(req, res)) return;
    try {
      const body = req.body ?? {};
      const { user, token } = db.loginUser({
        identifier: String(body.identifier ?? ''),
        password: String(body.password ?? ''),
      });
      res.json({ user, token });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Đăng nhập thất bại.';
      res.status(401).json({ error: msg });
    }
  });

  // Verify current Bearer session (VPS token or Firebase ID Token)
  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.vpsUser });
  });

  // Logout & revoke local VPS token in DB
  router.post('/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.authKind === 'vps' && req.vpsToken) {
      db.revokeSessionToken(req.vpsToken);
    }
    res.json({ ok: true });
  });

  // Update character name & avatar in VPS DB (self-only)
  router.put('/auth/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body ?? {};
    const updated = db.updateUserProfile(req.vpsUser!.id, {
      displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
      avatarId: typeof body.avatarId === 'string' ? body.avatarId : undefined,
    });
    if (!updated) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
      return;
    }
    res.json({ user: updated });
  });

  // Saved whiteboards CRUD (strict owner_id = req.vpsUser.id)
  router.get('/boards', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const boards = db.listUserBoards(req.vpsUser!.id);
    res.json({ boards });
  });

  router.post('/boards', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body ?? {};
      const saved = db.saveUserBoard(req.vpsUser!.id, {
        id: typeof body.id === 'string' ? body.id : undefined,
        roomId: typeof body.roomId === 'string' ? body.roomId : undefined,
        title: String(body.title ?? 'Anva World'),
        documentJson:
          typeof body.documentJson === 'string'
            ? body.documentJson
            : JSON.stringify(body.document ?? {}),
      });
      res.status(201).json({ board: saved });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể lưu bảng lên VPS.';
      res.status(400).json({ error: msg });
    }
  });

  router.get('/boards/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const board = db.getUserBoard(req.vpsUser!.id, String(req.params.id || ''));
    if (!board) {
      res.status(404).json({ error: 'Không tìm thấy bài giảng trên VPS.' });
      return;
    }
    res.json({ board });
  });

  router.delete('/boards/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const deleted = db.deleteUserBoard(req.vpsUser!.id, String(req.params.id || ''));
    if (!deleted) {
      res.status(404).json({ error: 'Không tìm thấy bài giảng để xóa.' });
      return;
    }
    res.json({ ok: true });
  });

  return router;
}
