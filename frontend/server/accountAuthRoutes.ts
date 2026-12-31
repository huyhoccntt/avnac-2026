import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { isPublicRoom, normalizeRoomCode } from '../src/config/anvaConfig.ts';
import { verifyFirebaseIdToken, type FirebaseTokenVerifierFn } from './firebaseTokenVerifier.ts';
import { resolveHttpClientIp } from './clientIp.ts';
import { bankConfig } from './notriPayments.ts';
import type { NotriGmailReceiptService } from './notriGmailReceipts.ts';
import {
  sanitizeColor,
  sanitizeDisplayName,
  sanitizeIdentifierId,
  sanitizeNotriStylePayload,
  sanitizePlainText,
} from './inputSanitizer.ts';
import { screenImageBufferForNsfw } from './nsfwFilter.ts';
import { parseDataImageUrl } from '../src/utils/protectedImageCodec.ts';
import {
  formatCooldownVietnamese,
  getAvatarCooldownRemainingMs,
  validateAvatarDataUrl,
} from '../src/utils/notriLogic.ts';
import type { PresenceStatus } from '../src/types/board.ts';
import type { PublishNotice } from '../src/types/notification.ts';
import type { PrivateRoomCaptchaManager } from './privateRoomCaptcha.ts';
import {
  PrivateRoomQuotaError,
  SavedBoardQuotaError,
  AccountDatabase,
  type AccountUserRecord,
} from './accountDatabase.ts';

interface AuthenticatedRequest extends Request {
  accountUser?: AccountUserRecord;
  accountToken?: string;
  authKind?: 'local' | 'firebase';
}

const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_ATTEMPTS = 30;
const LOGIN_IDENTIFIER_MAX_ATTEMPTS = 10;
const USER_MUTATION_MAX_ATTEMPTS = 60;
const MAX_RATE_ENTRIES = 5000;
const authAttempts = new Map<string, { count: number; resetAt: number }>();
const identifierAttempts = new Map<string, { count: number; resetAt: number }>();
const userMutationAttempts = new Map<string, { count: number; resetAt: number }>();

function consumeRateBucket(
  store: Map<string, { count: number; resetAt: number }>,
  key: string,
  maxAttempts: number,
  windowMs: number
): boolean {
  const now = Date.now();
  const entry = store.get(key);
  if (!entry || entry.resetAt <= now) {
    if (store.size >= MAX_RATE_ENTRIES) {
      const oldest = store.keys().next().value;
      if (oldest) store.delete(oldest);
    }
    store.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  entry.count += 1;
  return entry.count <= maxAttempts;
}

function checkAuthRateLimit(req: Request, res: Response): boolean {
  const key = resolveHttpClientIp(req);
  if (!consumeRateBucket(authAttempts, key, RATE_MAX_ATTEMPTS, RATE_WINDOW_MS)) {
    res.status(429).json({ error: 'Quá nhiều lần thử. Vui lòng thử lại sau ít phút.' });
    return false;
  }
  return true;
}

function checkIdentifierLoginRateLimit(identifierRaw: string, res: Response): boolean {
  const cleanId = identifierRaw.trim().toLowerCase().slice(0, 120);
  if (!cleanId) return true;
  if (
    !consumeRateBucket(identifierAttempts, cleanId, LOGIN_IDENTIFIER_MAX_ATTEMPTS, RATE_WINDOW_MS)
  ) {
    res.status(429).json({
      error: 'Tài khoản này đang có quá nhiều lần đăng nhập thất bại. Vui lòng thử lại sau ít phút.',
    });
    return false;
  }
  return true;
}

function checkUserMutationRateLimit(userId: string, res: Response): boolean {
  if (!consumeRateBucket(userMutationAttempts, userId, USER_MUTATION_MAX_ATTEMPTS, RATE_WINDOW_MS)) {
    res.status(429).json({ error: 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.' });
    return false;
  }
  return true;
}

function parseAllowedOrigins(): Set<string> {
  const raw = process.env.ALLOWED_ORIGINS || process.env.VPS_ALLOWED_ORIGINS || '';
  const origins = new Set<string>();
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

  const host = req.headers.host || '';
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

export function createAccountApiRouter(
  db: AccountDatabase,
  verifyFirebaseToken: FirebaseTokenVerifierFn = verifyFirebaseIdToken,
  privateRoomCaptcha?: PrivateRoomCaptchaManager,
  publish: PublishNotice = (recipient, kind, message) => db.addNotification(recipient, kind, message),
  gmailReceipts?: NotriGmailReceiptService
): express.Router {
  const router = express.Router();
  const allowedOrigins = parseAllowedOrigins();
  const smallJsonParser = express.json({ limit: '64kb' });
  const profileJsonParser = express.json({ limit: '3mb' });
  const largeBoardJsonParser = express.json({ limit: '12mb' });

  router.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin) {
      if (isOriginAllowed(req, origin, allowedOrigins)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      } else if (req.method === 'OPTIONS') {
        res.status(403).json({ error: 'Yêu cầu không được phép.' });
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
      res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.' });
      return;
    }

    const localUser = db.verifySessionToken(token);
    if (localUser) {
      req.accountUser = localUser;
      req.accountToken = token;
      req.authKind = 'local';
      next();
      return;
    }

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
      req.accountUser = fbUser;
      req.accountToken = token;
      req.authKind = 'firebase';
      next();
      return;
    }

    res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
  };

  const bank = bankConfig();
  router.post('/notri/orders', smallJsonParser, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const userId = req.accountUser!.id;
    if (!bank) return void res.status(503).json({ error: 'Thanh toán ngân hàng chưa được mở.' });
    if (!checkUserMutationRateLimit(userId, res)) return;
    const tier = req.body?.plan === 'notri_pro' ? 'notri_pro' : req.body?.plan === undefined || req.body?.plan === 'notri' ? 'notri' : null;
    if (!tier) return void res.status(400).json({ error: 'Gói NÔTRI không hợp lệ.' });
    const order = db.notriPayments.create(userId, bank, Date.now(), tier);
    if (!order) return void res.status(409).json({ error: 'Bạn đang dùng NÔTRI PRO.' });
    res.json(order);
  });

  router.post('/notri/coupons/redeem', smallJsonParser, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const user = req.accountUser!;
    if (!checkUserMutationRateLimit(user.id, res)) return;
    const result = db.notriCoupons.redeem(user.id, req.body?.code);
    if (result.outcome === 'redeemed') {
      const until = new Date(result.validUntil).toLocaleDateString('vi-VN');
      publish(user.id, 'notri', `Mã ưu đãi NÔTRI PRO đã được áp dụng. Có hiệu lực đến ${until}.`);
      for (const adminId of db.notriCoupons.adminUserIds()) {
        publish(adminId, 'notri', `${user.displayName} (@${user.username}) đã đổi mã ${String(req.body?.code).trim().toUpperCase()} và được kích hoạt NÔTRI PRO đến ${until}.`);
      }
      return void res.json({ tier: 'notri_pro', validUntil: result.validUntil });
    }
    const errors = {
      invalid: [400, 'Mã giảm giá không hợp lệ.'], inactive: [409, 'Mã giảm giá hiện không hoạt động.'],
      exhausted: [409, 'Mã giảm giá đã hết lượt sử dụng.'], 'already-used': [409, 'Tài khoản này đã sử dụng mã giảm giá.'], 'already-pro': [409, 'Tài khoản đang có NÔTRI PRO.'],
    } as const;
    const [status, message] = errors[result.outcome];
    res.status(status).json({ error: message });
  });

  router.get('/admin/notri/gmail/connect', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const admin = req.accountUser!;
    if (!admin.isAdmin) return void res.status(403).json({ error: 'Không có quyền truy cập.' });
    if (!checkUserMutationRateLimit(admin.id, res)) return;
    const url = gmailReceipts?.beginAuthorization(admin.id);
    if (!url) return void res.status(503).json({ error: 'Thiếu cấu hình Google OAuth trên máy chủ.' });
    res.json({ url });
  });

  router.get('/admin/notri/gmail/callback', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
    if (!gmailReceipts || oauthError || !state || !code) {
      return void res.status(400).type('html').send('<!doctype html><meta charset="utf-8"><title>Anva World</title><p>Không kết nối được Gmail. Hãy quay lại Anva World và thử lại.</p>');
    }
    void gmailReceipts.completeAuthorization(state, code).then(({ email, adminId }) => {
      publish(adminId, 'notri', `Đã kết nối hộp thư VCB ${email}. Anva sẽ kiểm tra thư mỗi phút.`);
      res.status(200).type('html').send('<!doctype html><meta charset="utf-8"><title>Anva World</title><p>Đã kết nối Gmail. Bạn có thể đóng tab này và quay lại Anva World.</p>');
    }).catch(() => {
      res.status(400).type('html').send('<!doctype html><meta charset="utf-8"><title>Anva World</title><p>Không kết nối được Gmail. Hãy kiểm tra tài khoản được chọn và thử lại.</p>');
    });
  });

  router.post('/admin/notri/gmail/disconnect', smallJsonParser, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const admin = req.accountUser!;
    if (!admin.isAdmin) return void res.status(403).json({ error: 'Không có quyền truy cập.' });
    if (!checkUserMutationRateLimit(admin.id, res)) return;
    if (!gmailReceipts) return void res.status(503).json({ error: 'Tính năng đọc Gmail chưa được cấu hình.' });
    await gmailReceipts.disconnect();
    res.json({ ok: true });
  });

  router.post('/admin/notri/gmail/receipts/:id/review', smallJsonParser, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const admin = req.accountUser!;
    if (!admin.isAdmin) return void res.status(403).json({ error: 'Không có quyền truy cập.' });
    if (!checkUserMutationRateLimit(admin.id, res)) return;
    if (!gmailReceipts) return void res.status(503).json({ error: 'Tính năng đọc Gmail chưa được cấu hình.' });
    const approve = req.body?.approve;
    const messageId = String(req.params.id ?? '');
    if (typeof approve !== 'boolean' || !messageId || messageId.length > 256) return void res.sendStatus(400);
    const result = gmailReceipts.review(messageId, approve);
    if (result.outcome === 'paid' && result.user) {
      publish(result.user.id, 'notri', 'Thanh toán NÔTRI đã được admin xác nhận. Quyền hội viên đã kích hoạt.');
    }
    const status = ['paid', 'duplicate', 'dismissed'].includes(result.outcome) ? 200
      : result.outcome === 'missing' ? 404 : result.outcome === 'disabled' ? 503 : 409;
    const errors: Record<string, string> = {
      'receipt-mismatch': 'Số tiền trong biên lai không khớp với đơn NÔTRI.',
      'outside-window': 'Giao dịch nằm ngoài thời hạn của đơn. Hãy đối chiếu thủ công.',
      'already-paid': 'Đơn này đã được thanh toán.',
      pro: 'Tài khoản đang có NÔTRI PRO nên đơn thường không thể được cấp.',
      invalid: 'Dữ liệu biên lai không hợp lệ.',
    };
    res.status(status).json({ outcome: result.outcome, ...(status >= 400 ? { error: errors[result.outcome] ?? 'Không xử lý được biên lai.' } : {}) });
  });

  router.get('/admin/notri', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!req.accountUser?.isAdmin) return void res.status(403).json({ error: 'Không có quyền truy cập.' });
    res.json({ ...db.notriCoupons.adminOverview(),
      gmail: gmailReceipts?.status() ?? { configured: false, connected: false, email: null, lastCheckedAt: null, pollIntervalSeconds: 60, state: 'disconnected' },
      gmailReceipts: gmailReceipts ? db.notriGmail.pending() : [],
    });
  });

  router.post('/admin/notri/coupons', smallJsonParser, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.accountUser!;
    if (!user.isAdmin) return void res.status(403).json({ error: 'Không có quyền truy cập.' });
    if (!checkUserMutationRateLimit(user.id, res)) return;
    const result = db.notriCoupons.create(req.body?.code, user.id, req.body?.maxRedemptions);
    if (result.outcome === 'created') return void res.status(201).json({ ok: true });
    res.status(result.outcome === 'exists' ? 409 : 400).json({ error: result.outcome === 'exists' ? 'Mã này đã tồn tại.' : 'Mã giảm giá không hợp lệ.' });
  });

  router.patch('/admin/notri/coupons/:code', smallJsonParser, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.accountUser!;
    if (!user.isAdmin) return void res.status(403).json({ error: 'Không có quyền truy cập.' });
    if (!checkUserMutationRateLimit(user.id, res)) return;
    const updated = Number.isInteger(req.body?.maxRedemptions)
      ? db.notriCoupons.setMaxRedemptions(req.params.code, req.body.maxRedemptions)
      : db.notriCoupons.setActive(req.params.code, req.body?.active);
    if (!updated) return void res.status(404).json({ error: 'Không tìm thấy mã hoặc số lượt không hợp lệ.' });
    res.json({ ok: true });
  });

  router.delete('/admin/notri/members/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const admin = req.accountUser!;
    if (!admin.isAdmin) return void res.status(403).json({ error: 'Không có quyền truy cập.' });
    if (!checkUserMutationRateLimit(admin.id, res)) return;
    const memberId = String(req.params.id || '');
    if (!db.notriCoupons.revokeMembership(memberId)) return void res.status(404).json({ error: 'Không tìm thấy hội viên đang hoạt động.' });
    const member = db.getUserById(memberId);
    if (member) publish(memberId, 'notri', 'Quyền NÔTRI đã được quản trị viên gỡ. Vui lòng liên hệ hỗ trợ nếu bạn cần kiểm tra lại.');
    res.json({ ok: true });
  });

  router.get('/notri/orders/:code', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!bank) return void res.status(503).json({ error: 'Thanh toán ngân hàng chưa được mở.' });
    const order = db.notriPayments.find(req.accountUser!.id, String(req.params.code), bank);
    if (!order) return void res.status(404).json({ error: 'Không tìm thấy đơn.' });
    res.json(order);
  });

  const publicFriendProfile = (user: AccountUserRecord) => ({
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    avatarId: user.avatarId,
    customAvatarUrl: user.customAvatarUrl,
    birthday: user.birthday,
    bioStatus: user.bioStatus,
    presenceStatus: user.presenceStatus,
    profileBannerColor: user.profileBannerColor,
    profileBorderId: user.profileBorderId,
    notriStyle: user.isNotri || user.isNotriPro ? user.notriStyle : null,
    createdAt: user.createdAt,
    isNotri: user.isNotri,
    isNotriPro: user.isNotriPro,
    isAdmin: user.isAdmin,
    decorationId: user.isNotri || user.isNotriPro || user.isAdmin ? db.getProfileDecoration(user.id) : null,
  });

  router.put('/profile-decoration', smallJsonParser, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.accountUser!;
    if (!checkUserMutationRateLimit(user.id, res)) return;
    const id = req.body?.decorationId;
    if (id !== null && id !== 'lunar' && id !== 'rose') {
      res.status(400).json({ error: 'Khung không hợp lệ.' }); return;
    }
    if (id !== null && !user.isNotri && !user.isNotriPro && !user.isAdmin) {
      res.status(403).json({ error: 'Khung dành cho thành viên NÔTRI.' }); return;
    }
    db.setProfileDecoration(user.id, id);
    res.json({ decorationId: id });
  });

  router.post('/notifications', requireAuth, smallJsonParser, (req: AuthenticatedRequest, res: Response) => {
    if (!req.accountUser!.isAdmin) { res.sendStatus(403); return; }
    if (!checkUserMutationRateLimit(req.accountUser!.id, res)) return;
    const message = sanitizePlainText(req.body?.message, 400, { allowNewlines: true, trim: true });
    const { audience, recipientId } = req.body ?? {};
    const broadcast = audience === 'all' && recipientId === undefined;
    const direct = audience === undefined && typeof recipientId === 'string' && db.getUserById(recipientId);
    if (!message || (!broadcast && !direct)) {
      res.status(400).json({ error: 'Kiểm tra nội dung và người nhận thông báo.' });
      return;
    }
    publish(broadcast ? null : recipientId, 'system', message);
    res.sendStatus(204);
  });

  router.get('/friends', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const entries = db.listFriendRelations(req.accountUser!.id);
    res.json({ friends: entries.map(({ user, relation }) => ({ ...publicFriendProfile(user), relation })) });
  });

  router.get('/profiles/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const target = db.getUserById(String(req.params.id));
    if (!target) { res.status(404).json({ error: 'Không tìm thấy tài khoản.' }); return; }
    const me = req.accountUser!.id;
    res.json({ profile: { ...publicFriendProfile(target), relation: me === target.id ? 'self' : db.getFriendRelation(me, target.id) } });
  });

  router.post('/friends/:id', smallJsonParser, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const me = req.accountUser!.id;
    if (!checkUserMutationRateLimit(me, res)) return;
    const target = String(req.params.id);
    const action = req.body?.action;
    if (action !== 'request' && action !== 'accept' && action !== 'remove') {
      res.status(400).json({ error: 'Thao tác không hợp lệ.' }); return;
    }
    if (!db.changeFriendRelation(me, target, action)) {
      res.status(409).json({ error: 'Không thể thực hiện thao tác. Vui lòng tải lại hồ sơ.' }); return;
    }
    const name = req.accountUser!.displayName;
    if (action === 'request') publish(target, 'friends', name + ' đã gửi lời mời kết bạn.');
    if (action === 'accept') publish(target, 'friends', name + ' đã chấp nhận lời mời kết bạn của bạn.');
    res.json({ relation: db.getFriendRelation(me, target) });
  });

  router.get('/rooms/:roomId/access', (req: Request, res: Response) => {
    if (!checkAuthRateLimit(req, res)) return;
    const cleanRoomId = normalizeRoomCode(String(req.params.roomId || ''));
    const pub = isPublicRoom(cleanRoomId);
    res.json({
      roomId: cleanRoomId,
      isPublic: pub,
      hasPassword: pub ? false : db.hasPrivateRoomPassword(cleanRoomId),
    });
  });

  // Discord-style visual CAPTCHA endpoints for anti-bot Private Room creation
  router.post('/captcha/private-room/challenge', smallJsonParser, (req: Request, res: Response) => {
    if (!privateRoomCaptcha) {
      res.status(503).json({ error: 'Hệ thống xác minh CAPTCHA chưa sẵn sàng.' });
      return;
    }
    if (!checkAuthRateLimit(req, res)) return;
    const clientIp = resolveHttpClientIp(req);
    const challenge = privateRoomCaptcha.createChallenge(clientIp);
    res.json({ challenge });
  });

  router.post('/captcha/private-room/verify', smallJsonParser, (req: Request, res: Response) => {
    if (!privateRoomCaptcha) {
      res.status(503).json({ error: 'Hệ thống xác minh CAPTCHA chưa sẵn sàng.' });
      return;
    }
    if (!checkAuthRateLimit(req, res)) return;
    const clientIp = resolveHttpClientIp(req);
    const body = req.body ?? {};
    const challengeId = typeof body.challengeId === 'string' ? body.challengeId : '';
    const selectedTileIds = Array.isArray(body.selectedTileIds)
      ? body.selectedTileIds.filter((id: unknown): id is string => typeof id === 'string')
      : [];
    const result = privateRoomCaptcha.verifyChallenge(challengeId, selectedTileIds, clientIp);
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  // Exchange / sync verified Google sign-in token
  router.post('/auth/firebase', smallJsonParser, async (req: Request, res: Response) => {
    if (!checkAuthRateLimit(req, res)) return;
    try {
      const body = req.body ?? {};
      const token =
        extractBearerToken(req) || (typeof body.idToken === 'string' ? body.idToken.trim() : '');
      if (!token) {
        res.status(400).json({ error: 'Yêu cầu xác thực không hợp lệ.' });
        return;
      }

      const identity = await verifyFirebaseToken(token);
      if (!identity) {
        res.status(401).json({ error: 'Thông tin đăng nhập không chính xác.' });
        return;
      }

      const user = db.upsertFirebaseUser({
        firebaseUid: identity.uid,
        email: identity.email,
        emailVerified: identity.emailVerified,
        displayName: identity.displayName,
        avatarId:
          typeof body.avatarId === 'string'
            ? sanitizeIdentifierId(body.avatarId, 40)
            : undefined,
      });

      res.json({ user });
    } catch {
      res.status(500).json({ error: 'Đăng nhập thất bại. Vui lòng thử lại.' });
    }
  });

  // Register new account
  router.post('/auth/register', smallJsonParser, (req: Request, res: Response) => {
    if (!checkAuthRateLimit(req, res)) return;
    try {
      const body = req.body ?? {};
      const { user, token } = db.registerUser({
        username: String(body.username ?? ''),
        email: String(body.email ?? ''),
        password: String(body.password ?? ''),
        displayName:
          typeof body.displayName === 'string'
            ? sanitizeDisplayName(body.displayName)
            : undefined,
        avatarId:
          typeof body.avatarId === 'string'
            ? sanitizeIdentifierId(body.avatarId, 40)
            : undefined,
      });
      res.status(201).json({ user, token });
    } catch {
      res.status(400).json({ error: 'Không thể tạo tài khoản. Vui lòng kiểm tra lại thông tin.' });
    }
  });

  // Login with username or email + password
  router.post('/auth/login', smallJsonParser, (req: Request, res: Response) => {
    if (!checkAuthRateLimit(req, res)) return;
    const body = req.body ?? {};
    const identifier = String(body.identifier ?? '');
    if (!checkIdentifierLoginRateLimit(identifier, res)) return;
    try {
      const { user, token } = db.loginUser({
        identifier,
        password: String(body.password ?? ''),
      });
      identifierAttempts.delete(identifier.trim().toLowerCase().slice(0, 120));
      res.json({ user, token });
    } catch {
      res.status(401).json({ error: 'Thông tin đăng nhập không chính xác.' });
    }
  });

  // Verify current Bearer session
  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.accountUser });
  });

  // Logout & revoke local session token
  router.post('/auth/logout', smallJsonParser, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.authKind === 'local' && req.accountToken) {
      db.revokeSessionToken(req.accountToken);
    }
    res.json({ ok: true });
  });

  // Update personal Discord-style profile & avatar (self-only; 5h avatar cooldown for non-NÔTRI, unlimited for NÔTRI)
  router.put('/auth/profile', profileJsonParser, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.accountUser!;
    if (!checkUserMutationRateLimit(user.id, res)) return;
    const body = req.body ?? {};

    let nextCustomAvatarUrl: string | null | undefined = undefined;
    let shouldStampAvatarCooldown = false;
    if (body.customAvatarUrl !== undefined) {
      const requestedAvatar =
        body.customAvatarUrl === null || body.customAvatarUrl === ''
          ? null
          : typeof body.customAvatarUrl === 'string'
          ? body.customAvatarUrl
          : undefined;
      if (requestedAvatar === undefined) {
        res.status(400).json({ error: 'Ảnh đại diện không hợp lệ.' });
        return;
      }

      const isChangingAvatar = requestedAvatar !== user.customAvatarUrl;
      if (isChangingAvatar) {
        const hasUnlimitedAvatarChanges = Boolean(user.isNotri || user.isNotriPro || user.isAdmin);
        if (!hasUnlimitedAvatarChanges) {
          const remainingMs = getAvatarCooldownRemainingMs(
            db.getAvatarUpdatedAt(`acct:${user.id}`),
            Date.now()
          );
          if (remainingMs > 0) {
            res.status(429).json({
              code: 'AVATAR_COOLDOWN',
              remainingMs,
              error: `Bạn chỉ có thể đổi ảnh đại diện lại sau ${formatCooldownVietnamese(remainingMs)}. Nâng cấp NÔTRI để thay đổi không giới hạn!`,
            });
            return;
          }
        }

        if (requestedAvatar !== null) {
          const check = validateAvatarDataUrl(requestedAvatar);
          if (!check.ok) {
            res.status(400).json({ error: check.error });
            return;
          }
          const parsed = parseDataImageUrl(check.normalizedDataUrl);
          if (parsed) {
            const nsfw = await screenImageBufferForNsfw(parsed.bytes, parsed.mimeType);
            if (nsfw.blocked) {
              res.status(422).json({ code: 'NSFW_BLOCKED', error: nsfw.reason });
              return;
            }
          }
          nextCustomAvatarUrl = check.normalizedDataUrl;
        } else {
          nextCustomAvatarUrl = null;
        }
        shouldStampAvatarCooldown = true;
      }
    }

    let nextBirthday: string | null | undefined = undefined;
    if (body.birthday !== undefined) {
      if (body.birthday === null || body.birthday === '') {
        nextBirthday = null;
      } else if (typeof body.birthday === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.birthday.trim())) {
        const year = Number(body.birthday.trim().slice(0, 4));
        const currentYear = new Date().getFullYear();
        if (year < 1920 || year > currentYear) {
          res.status(400).json({ error: 'Ngày sinh không hợp lệ.' });
          return;
        }
        nextBirthday = body.birthday.trim();
      } else {
        res.status(400).json({ error: 'Định dạng ngày sinh không hợp lệ (YYYY-MM-DD).' });
        return;
      }
    }

    let nextPresenceStatus: PresenceStatus | undefined = undefined;
    if (body.presenceStatus !== undefined) {
      if (
        body.presenceStatus === 'online' ||
        body.presenceStatus === 'idle' ||
        body.presenceStatus === 'dnd' ||
        body.presenceStatus === 'invisible'
      ) {
        nextPresenceStatus = body.presenceStatus;
      } else {
        res.status(400).json({ error: 'Trạng thái hoạt động không hợp lệ.' });
        return;
      }
    }

    const nextBioStatus =
      body.bioStatus === undefined
        ? undefined
        : body.bioStatus === null || String(body.bioStatus).trim() === ''
        ? null
        : sanitizePlainText(body.bioStatus, 120, { allowNewlines: false, trim: true }) || null;

    const nextBannerColor =
      body.profileBannerColor === undefined
        ? undefined
        : body.profileBannerColor === null || body.profileBannerColor === ''
        ? null
        : sanitizeColor(body.profileBannerColor, user.profileBannerColor || '#2563EB');

    const nextNotriStyle =
      body.notriStyle !== undefined && (user.isNotri || user.isNotriPro)
        ? sanitizeNotriStylePayload(body.notriStyle, {
            preserveExistingAvatar:
              nextCustomAvatarUrl !== undefined ? nextCustomAvatarUrl : user.customAvatarUrl,
            avatarUpdatedAt: db.getAvatarUpdatedAt(`acct:${user.id}`),
            allowCustomNameFont: Boolean(user.isNotriPro),
          })
        : undefined;

    if (shouldStampAvatarCooldown) {
      db.setAvatarUpdatedAt(`acct:${user.id}`, Date.now());
    }

    const updated = db.updateUserProfile(user.id, {
      displayName:
        typeof body.displayName === 'string'
          ? sanitizeDisplayName(body.displayName)
          : undefined,
      avatarId:
        typeof body.avatarId === 'string'
          ? sanitizeIdentifierId(body.avatarId, 40)
          : undefined,
      customAvatarUrl: nextCustomAvatarUrl,
      birthday: nextBirthday,
      bioStatus: nextBioStatus,
      presenceStatus: nextPresenceStatus,
      profileBannerColor: nextBannerColor,
      notriStyle: nextNotriStyle,
    });
    if (!updated) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
      return;
    }
    res.json({ user: updated });
  });

  router.get('/boards', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const boards = db.listUserBoards(req.accountUser!.id);
    res.json({ boards });
  });

  router.post('/boards', largeBoardJsonParser, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!checkUserMutationRateLimit(req.accountUser!.id, res)) return;
    try {
      const body = req.body ?? {};
      const saved = db.saveUserBoard(req.accountUser!.id, {
        id: typeof body.id === 'string' ? sanitizeIdentifierId(body.id, 64) : undefined,
        roomId: typeof body.roomId === 'string' ? normalizeRoomCode(body.roomId) : undefined,
        title: String(body.title ?? 'Anva World'),
        documentJson:
          typeof body.documentJson === 'string'
            ? body.documentJson
            : JSON.stringify(body.document ?? {}),
      });
      res.status(201).json({ board: saved });
    } catch (err) {
      if (err instanceof SavedBoardQuotaError) {
        res.status(409).json({
          code: err.code,
          error: err.message,
          maxBoards: err.maxBoards,
          maxTotalBytes: err.maxTotalBytes,
        });
        return;
      }
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Không thể lưu bảng. Vui lòng thử lại.';
      res.status(400).json({ error: msg });
    }
  });

  router.get('/boards/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const board = db.getUserBoard(req.accountUser!.id, String(req.params.id || ''));
    if (!board) {
      res.status(404).json({ error: 'Không tìm thấy bảng đã lưu.' });
      return;
    }
    res.json({ board });
  });

  router.delete('/boards/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!checkUserMutationRateLimit(req.accountUser!.id, res)) return;
    const deleted = db.deleteUserBoard(req.accountUser!.id, String(req.params.id || ''));
    if (!deleted) {
      res.status(404).json({ error: 'Không tìm thấy bảng để xóa.' });
      return;
    }
    res.json({ ok: true });
  });

  // Saved Private Rooms CRUD with per-account quota (default 1) and atomic save-before-delete
  router.get('/private-rooms', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.accountUser!.id;
    const quota = db.getUserPrivateRoomQuota(userId);
    const rooms = db.listSavedPrivateRooms(userId);
    res.json({ quota, rooms });
  });

  router.post('/private-rooms/save', largeBoardJsonParser, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.accountUser!.id;
    if (!checkUserMutationRateLimit(userId, res)) return;
    try {
      const body = req.body ?? {};
      const roomId = normalizeRoomCode(String(body.roomId ?? ''));
      if (isPublicRoom(roomId)) {
        res.status(400).json({ error: 'Phòng công khai được tự động lưu, không cần lưu thủ công.' });
        return;
      }
      const payloadJson =
        typeof body.payloadJson === 'string'
          ? body.payloadJson
          : JSON.stringify(body.document ?? {});

      const result = db.savePrivateRoomAtomic({
        userId,
        roomId,
        title: String(body.title ?? roomId),
        payloadJson,
        replaceExisting: Boolean(body.replaceExisting),
      });

      res.status(201).json({
        room: result.saved,
        replacedIds: result.replacedIds,
        quota: result.quota,
      });
    } catch (err) {
      if (err instanceof PrivateRoomQuotaError) {
        res.status(409).json({
          code: err.code,
          error: err.message,
          quota: err.quota,
          existingRooms: err.existingRooms,
        });
        return;
      }
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Không thể lưu phòng riêng tư. Vui lòng thử lại.';
      res.status(400).json({ error: msg });
    }
  });

  router.get('/private-rooms/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const room = db.getSavedPrivateRoom(req.accountUser!.id, String(req.params.id || ''));
    if (!room) {
      res.status(404).json({ error: 'Không tìm thấy phòng riêng đã lưu.' });
      return;
    }
    res.json({ room });
  });

  router.delete('/private-rooms/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!checkUserMutationRateLimit(req.accountUser!.id, res)) return;
    const deleted = db.deleteSavedPrivateRoom(req.accountUser!.id, String(req.params.id || ''));
    if (!deleted) {
      res.status(404).json({ error: 'Không tìm thấy phòng riêng để xóa.' });
      return;
    }
    res.json({ ok: true });
  });

  router.get('/admin/image-reports', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!req.accountUser?.isAdmin) {
      res.status(403).json({ error: 'Không có quyền truy cập.' });
      return;
    }
    const rawLimit = Number(req.query.limit);
    const limit = Number.isFinite(rawLimit) ? rawLimit : 100;
    const reports = db.listImageReports(limit);
    res.json({ reports });
  });

  router.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    const status = (err as { status?: number; statusCode?: number } | null)?.status ??
      (err as { status?: number; statusCode?: number } | null)?.statusCode;
    const type = (err as { type?: string } | null)?.type;
    if (status === 413 || type === 'entity.too.large') {
      res.status(413).json({ error: 'Dữ liệu gửi lên vượt quá giới hạn cho phép.' });
      return;
    }
    if (status === 400 && type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Dữ liệu JSON không hợp lệ.' });
      return;
    }
    next(err);
  });

  return router;
}
