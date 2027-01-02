import crypto from 'node:crypto';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { ANVA_CONFIG, normalizeRoomCode } from '../src/config/anvaConfig.ts';
import {
  applyStreamCipher,
  bytesToBase64Url,
  isProtectedMediaEnvelope,
  openEnvelopeString,
  packProtectedMediaBytes,
  parseDataImageUrl,
  unpackProtectedMediaBytes,
} from '../src/utils/protectedImageCodec.ts';
import type { AccountDatabase } from './accountDatabase.ts';
import { resolveHttpClientIp } from './clientIp.ts';
import { screenImageBufferForNsfw } from './nsfwFilter.ts';

const MAX_MEDIA_BYTES = 12 * 1024 * 1024;
const MEDIA_ID_RE = /^[A-Za-z0-9_-]{12,48}$/;

export class ProtectedMediaQuotaError extends Error {
  public readonly code = 'MEDIA_VAULT_QUOTA_REACHED' as const;
  constructor(message = 'Kho lưu trữ hình ảnh tạm thời đã đầy. Vui lòng thử lại sau.') {
    super(message);
    this.name = 'ProtectedMediaQuotaError';
  }
}

export interface ProtectedMediaRouterOptions {
  maxUploadsPerWindow?: number;
  uploadWindowMs?: number;
  maxBytesPerIpPerHour?: number;
}

export interface SealedMediaEntry {
  id: string;
  roomId: string;
  mimeType: string;
  payload: Uint8Array;
  createdAt: string;
}

export class ProtectedMediaVault {
  private readonly db: AccountDatabase;
  private readonly cache = new Map<string, SealedMediaEntry>();
  private readonly maxCacheEntries = 120;

  constructor(db: AccountDatabase) {
    this.db = db;
  }

  private putCache(entry: SealedMediaEntry): void {
    if (this.cache.has(entry.id)) {
      this.cache.delete(entry.id);
    }
    this.cache.set(entry.id, entry);
    if (this.cache.size > this.maxCacheEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }
  }

  public sealPackedBytes(packedBytes: Uint8Array, roomId: string): string | null {
    if (packedBytes.byteLength === 0 || packedBytes.byteLength > MAX_MEDIA_BYTES) {
      return null;
    }
    const unpacked = unpackProtectedMediaBytes(packedBytes);
    if (!unpacked) return null;

    const maxTotalBytes = (() => {
      const envVal = Number(process.env.ANVA_MAX_PROTECTED_MEDIA_BYTES);
      return Number.isFinite(envVal) && envVal >= 1024
        ? Math.floor(envVal)
        : ANVA_CONFIG.security.mediaVaultMaxTotalBytes;
    })();
    if (this.db.getTotalProtectedMediaBytes() + packedBytes.byteLength > maxTotalBytes) {
      throw new ProtectedMediaQuotaError();
    }

    const id = crypto.randomBytes(18).toString('base64url');
    const createdAt = new Date().toISOString();
    const copy = new Uint8Array(packedBytes.byteLength);
    copy.set(packedBytes);

    this.db.saveProtectedMedia({
      id,
      roomId: roomId || 'GLOBAL',
      mimeType: unpacked.mimeType,
      payload: copy,
      createdAt,
    });
    this.putCache({
      id,
      roomId: roomId || 'GLOBAL',
      mimeType: unpacked.mimeType,
      payload: copy,
      createdAt,
    });

    return `/api/media/v/${id}`;
  }

  public sealDataImageOrEnvelope(src: string, roomId: string): string | null {
    if (isProtectedMediaEnvelope(src)) {
      const packed = openEnvelopeString(src);
      if (!packed) return null;
      return this.sealPackedBytes(packed, roomId);
    }

    const parsed = parseDataImageUrl(src);
    if (!parsed || parsed.bytes.byteLength > MAX_MEDIA_BYTES) return null;

    const packed = packProtectedMediaBytes({
      imageBytes: parsed.bytes,
      mimeType: parsed.mimeType,
      scrambled: false,
      cols: 1,
      rows: 1,
      seed: 0,
      origWidth: 1,
      origHeight: 1,
    });
    return this.sealPackedBytes(packed, roomId);
  }

  public getEntry(mediaId: string): SealedMediaEntry | null {
    if (!MEDIA_ID_RE.test(mediaId)) return null;
    const cached = this.cache.get(mediaId);
    if (cached) return cached;

    const fromDb = this.db.getProtectedMedia(mediaId);
    if (!fromDb) return null;
    const entry: SealedMediaEntry = {
      id: fromDb.id,
      roomId: fromDb.roomId,
      mimeType: fromDb.mimeType,
      payload: fromDb.payload,
      createdAt: fromDb.createdAt,
    };
    this.putCache(entry);
    return entry;
  }

  public deleteByUrl(mediaUrl: string): void {
    const prefix = '/api/media/v/';
    if (!mediaUrl.startsWith(prefix)) return;
    const mediaId = mediaUrl.slice(prefix.length).split('?')[0];
    if (!MEDIA_ID_RE.test(mediaId)) return;
    this.cache.delete(mediaId);
    this.db.deleteProtectedMedia(mediaId);
  }

  public purgeRoomMedia(roomId: string): number {
    const cleanRoomId = normalizeRoomCode(roomId);
    for (const [key, entry] of this.cache.entries()) {
      if (normalizeRoomCode(entry.roomId) === cleanRoomId) {
        this.cache.delete(key);
      }
    }
    return this.db.deleteProtectedMediaForRoom(cleanRoomId);
  }

  public encryptForTransport(
    mediaId: string,
    plainPayload: Uint8Array,
    preferAesGcm: boolean
  ): {
    mode: 'aes-gcm' | 'xstream';
    nonceB64: string;
    salt: string;
    body: Buffer;
  } {
    const nonce = crypto.randomBytes(12);
    const salt = crypto.randomBytes(12).toString('base64url');
    const keyContext = `${mediaId}:${salt}`;

    if (preferAesGcm) {
      const key = crypto.createHash('sha256').update(keyContext).digest();
      const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
      const encrypted = Buffer.concat([cipher.update(plainPayload), cipher.final()]);
      const authTag = cipher.getAuthTag();
      return {
        mode: 'aes-gcm',
        nonceB64: bytesToBase64Url(nonce),
        salt,
        body: Buffer.concat([encrypted, authTag]),
      };
    }

    const encrypted = applyStreamCipher(plainPayload, nonce, keyContext);
    return {
      mode: 'xstream',
      nonceB64: bytesToBase64Url(nonce),
      salt,
      body: Buffer.from(encrypted),
    };
  }
}

function parseMediaAllowedOrigins(): Set<string> {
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

function isMediaOriginAllowed(req: Request, origin: string, allowlist: Set<string>): boolean {
  const normalized = origin.trim().replace(/\/+$/, '');
  if (allowlist.has(normalized)) return true;

  const candidateHosts: string[] = [];
  const rawHost = typeof req.headers.host === 'string' ? req.headers.host.trim() : '';
  if (rawHost) candidateHosts.push(rawHost.toLowerCase());
  const rawForwardedHost = req.headers['x-forwarded-host'];
  const forwardedHost = Array.isArray(rawForwardedHost)
    ? (rawForwardedHost[0] || '')
    : typeof rawForwardedHost === 'string'
    ? rawForwardedHost
    : '';
  for (const part of forwardedHost.split(',')) {
    const clean = part.trim().toLowerCase();
    if (clean) candidateHosts.push(clean);
  }

  if (candidateHosts.length > 0) {
    try {
      const parsed = new URL(normalized);
      const originHost = parsed.host.toLowerCase();
      if (candidateHosts.includes(originHost)) return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function createProtectedMediaRouter(
  vault: ProtectedMediaVault,
  options: ProtectedMediaRouterOptions = {}
): express.Router {
  const router = express.Router();
  const allowedOrigins = parseMediaAllowedOrigins();
  const maxUploadsPerWindow = Math.max(
    1,
    options.maxUploadsPerWindow ?? ANVA_CONFIG.security.mediaSealMaxUploadsPerWindow
  );
  const uploadWindowMs = Math.max(
    1000,
    options.uploadWindowMs ?? ANVA_CONFIG.security.mediaSealWindowMs
  );
  const maxBytesPerIpPerHour = Math.max(
    1024,
    options.maxBytesPerIpPerHour ?? ANVA_CONFIG.security.mediaSealMaxBytesPerIpPerHour
  );
  const HOUR_MS = 60 * 60 * 1000;
  const MAX_TRACKED_IPS = 2000;
  const sealUsageByIp = new Map<
    string,
    { count: number; countResetAt: number; bytes: number; bytesResetAt: number }
  >();

  const checkSealQuota = (
    ip: string,
    incomingBytes: number
  ): { ok: true } | { ok: false; retryAfterSec: number; error: string } => {
    const now = Date.now();
    let rec = sealUsageByIp.get(ip);
    if (!rec) {
      if (sealUsageByIp.size >= MAX_TRACKED_IPS) {
        const oldest = sealUsageByIp.keys().next().value;
        if (oldest) sealUsageByIp.delete(oldest);
      }
      rec = {
        count: 0,
        countResetAt: now + uploadWindowMs,
        bytes: 0,
        bytesResetAt: now + HOUR_MS,
      };
      sealUsageByIp.set(ip, rec);
    }
    if (rec.countResetAt <= now) {
      rec.count = 0;
      rec.countResetAt = now + uploadWindowMs;
    }
    if (rec.bytesResetAt <= now) {
      rec.bytes = 0;
      rec.bytesResetAt = now + HOUR_MS;
    }
    if (rec.count >= maxUploadsPerWindow) {
      return {
        ok: false,
        retryAfterSec: Math.max(1, Math.ceil((rec.countResetAt - now) / 1000)),
        error: 'Bạn tải ảnh quá nhanh. Vui lòng thử lại sau ít phút.',
      };
    }
    if (rec.bytes + incomingBytes > maxBytesPerIpPerHour) {
      return {
        ok: false,
        retryAfterSec: Math.max(1, Math.ceil((rec.bytesResetAt - now) / 1000)),
        error: 'Đã vượt quá dung lượng tải ảnh cho phép trong giờ. Vui lòng thử lại sau.',
      };
    }
    rec.count += 1;
    rec.bytes += incomingBytes;
    return { ok: true };
  };

  router.use((req: Request, res: Response, next) => {
    const origin = req.headers.origin;
    if (origin) {
      if (isMediaOriginAllowed(req, origin, allowedOrigins)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Content-Type, X-Anva-Media-Req, X-Anva-Room-Id, X-Anva-Cipher'
        );
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader(
          'Access-Control-Expose-Headers',
          'X-Anva-Media-Mode, X-Anva-Media-Nonce, X-Anva-Media-Salt, X-Anva-Media-Kind'
        );
      } else {
        console.warn(`[media] rejected origin=${origin} host=${req.headers.host || ''} path=${req.path}`);
        res.status(403).end();
        return;
      }
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  router.post(
    '/seal',
    express.raw({ type: 'application/octet-stream', limit: '12mb' }),
    async (req: Request, res: Response) => {
      if (req.headers['x-anva-media-req'] !== '1') {
        res.status(403).json({ error: 'Yêu cầu không hợp lệ.' });
        return;
      }
      const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
      if (fetchSite === 'cross-site' && origin && !isMediaOriginAllowed(req, origin, allowedOrigins)) {
        res.status(403).json({ error: 'Yêu cầu không được phép.' });
        return;
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Dữ liệu hình ảnh không hợp lệ.' });
        return;
      }
      const clientIp = resolveHttpClientIp(req);
      const quota = checkSealQuota(clientIp, req.body.length);
      if (!quota.ok) {
        res.setHeader('Retry-After', String(quota.retryAfterSec));
        res.status(429).json({ error: quota.error });
        return;
      }
      const roomId = String(req.headers['x-anva-room-id'] || 'GLOBAL').slice(0, 32);
      const rawBytes = new Uint8Array(req.body);
      const unpacked = unpackProtectedMediaBytes(rawBytes);
      if (!unpacked) {
        res.status(400).json({ error: 'Định dạng gói hình ảnh không hợp lệ.' });
        return;
      }

      // Automatic fast NSFW/18+ screening before storing in media vault
      const nsfwCheck = await screenImageBufferForNsfw(unpacked.imageBytes, unpacked.mimeType);
      if (nsfwCheck.blocked) {
        res.status(422).json({
          code: 'NSFW_BLOCKED',
          error:
            nsfwCheck.reason ||
            'Ảnh bị từ chối bởi bộ lọc an toàn tự động (phát hiện nội dung 18+ / NSFW).',
        });
        return;
      }

      try {
        const mediaUrl = vault.sealPackedBytes(rawBytes, roomId);
        if (!mediaUrl) {
          res.status(400).json({ error: 'Định dạng gói hình ảnh không hợp lệ.' });
          return;
        }
        res.setHeader('Cache-Control', 'no-store');
        res.status(201).json({ mediaUrl });
      } catch (err) {
        if (err instanceof ProtectedMediaQuotaError) {
          res.status(507).json({ error: err.message });
          return;
        }
        res.status(400).json({ error: 'Không thể xử lý dữ liệu hình ảnh.' });
      }
    }
  );

  router.get('/v/:id', (req: Request, res: Response) => {
    const fetchDest = String(req.headers['sec-fetch-dest'] || '').toLowerCase();
    const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    const hasClientHeader = req.headers['x-anva-media-req'] === '1';

      if (
        !hasClientHeader ||
        (fetchSite === 'cross-site' && origin && !isMediaOriginAllowed(req, origin, allowedOrigins)) ||
        fetchDest === 'document' ||
        fetchDest === 'image' ||
        fetchDest === 'iframe'
      ) {
        console.warn(
          `[media] blocked GET /v/${req.params.id} header=${hasClientHeader} site=${fetchSite} dest=${fetchDest} origin=${origin}`
        );
        res.status(403).end();
        return;
      }

    const mediaId = String(req.params.id || '').trim();
    const entry = vault.getEntry(mediaId);
    if (!entry) {
      res.status(404).end();
      return;
    }

    const cipherPref = String(req.headers['x-anva-cipher'] || 'aes-gcm').toLowerCase();
    const packet = vault.encryptForTransport(mediaId, entry.payload, cipherPref !== 'xstream');

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Anva-Media-Mode', packet.mode);
    res.setHeader('X-Anva-Media-Nonce', packet.nonceB64);
    res.setHeader('X-Anva-Media-Salt', packet.salt);
    res.setHeader('X-Anva-Media-Kind', entry.mimeType);
    res.status(200).send(packet.body);
  });

  router.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    const status =
      (err as { status?: number; statusCode?: number } | null)?.status ??
      (err as { status?: number; statusCode?: number } | null)?.statusCode;
    const type = (err as { type?: string } | null)?.type;
    if (status === 413 || type === 'entity.too.large') {
      res.status(413).json({ error: 'Tệp hình ảnh vượt quá giới hạn 12 MB.' });
      return;
    }
    next(err);
  });

  return router;
}
