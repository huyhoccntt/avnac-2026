import crypto from 'crypto';
import type { NotriStyleConfig } from '../src/types/board.ts';

export interface RiftCloudTicketPayload {
  /** Unique session ID (idempotency key when saving results back to SQLite). */
  sid: string;
  uid: string;
  roomId: string;
  name: string;
  avatarId: string;
  customAvatarUrl?: string | null;
  color: string;
  isNotri?: boolean;
  isNotriPro?: boolean;
  notriStyle?: NotriStyleConfig | null;
  isAccount: boolean;
  iat: number;
  exp: number;
}

export interface RiftSessionResultPayload {
  sid: string;
  uid: string;
  roomId: string;
  playerName: string;
  peakMass: number;
  finalMass: number;
  gameXp: number;
  gameTier: number;
  kills: number;
  deaths: number;
  durationSec: number;
  endedAt: number;
}

function hmacSignBase64Url(data: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(data).digest('base64url');
}

function timingSafeEqualsStr(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function signEnvelope<T extends object>(prefix: string, payload: T, secret: string): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const body = `${prefix}.${encoded}`;
  const sig = hmacSignBase64Url(body, secret);
  return `${body}.${sig}`;
}

function verifyEnvelope<T>(prefix: string, token: string, secret: string): T | null {
  if (typeof token !== 'string' || typeof secret !== 'string' || secret.length < 16) {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== prefix) return null;
  const [p, encoded, sig] = parts;
  if (!encoded || !sig || encoded.length > 262144) return null;
  const expectedSig = hmacSignBase64Url(`${p}.${encoded}`, secret);
  if (!timingSafeEqualsStr(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function createRiftSessionId(): string {
  return `rift_${crypto.randomBytes(12).toString('base64url')}`;
}

export function signRiftCloudTicket(payload: RiftCloudTicketPayload, secret: string): string {
  return signEnvelope('rt1', payload, secret);
}

export function verifyRiftCloudTicket(
  token: string,
  secret: string,
  nowMs = Date.now()
): RiftCloudTicketPayload | null {
  const payload = verifyEnvelope<RiftCloudTicketPayload>('rt1', token, secret);
  if (!payload) return null;
  if (typeof payload.sid !== 'string' || payload.sid.length < 8 || payload.sid.length > 64) {
    return null;
  }
  if (typeof payload.uid !== 'string' || payload.uid.length < 1 || payload.uid.length > 96) {
    return null;
  }
  if (typeof payload.roomId !== 'string' || payload.roomId.length < 1 || payload.roomId.length > 64) {
    return null;
  }
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp < nowMs) {
    return null;
  }
  if (typeof payload.iat !== 'number' || !Number.isFinite(payload.iat) || payload.iat > nowMs + 60_000) {
    return null;
  }
  return payload;
}

export function signRiftResultReceipt(payload: RiftSessionResultPayload, secret: string): string {
  return signEnvelope('rr1', payload, secret);
}

export function verifyRiftResultReceipt(
  token: string,
  secret: string,
  nowMs = Date.now()
): RiftSessionResultPayload | null {
  const payload = verifyEnvelope<RiftSessionResultPayload>('rr1', token, secret);
  if (!payload) return null;
  if (typeof payload.sid !== 'string' || payload.sid.length < 8 || payload.sid.length > 64) {
    return null;
  }
  if (typeof payload.uid !== 'string' || payload.uid.length < 1 || payload.uid.length > 96) {
    return null;
  }
  if (typeof payload.roomId !== 'string' || payload.roomId.length < 1 || payload.roomId.length > 64) {
    return null;
  }
  if (
    typeof payload.endedAt !== 'number' ||
    !Number.isFinite(payload.endedAt) ||
    Math.abs(nowMs - payload.endedAt) > 1000 * 60 * 60 * 6
  ) {
    return null;
  }
  return {
    sid: payload.sid.slice(0, 64),
    uid: payload.uid.slice(0, 96),
    roomId: payload.roomId.slice(0, 64),
    playerName: typeof payload.playerName === 'string' ? payload.playerName.slice(0, 64) : 'Explorer',
    peakMass: Math.max(0, Math.min(5_000_000, Math.round(Number(payload.peakMass) || 0))),
    finalMass: Math.max(0, Math.min(5_000_000, Math.round(Number(payload.finalMass) || 0))),
    gameXp: Math.max(0, Math.min(50_000_000, Math.round(Number(payload.gameXp) || 0))),
    gameTier: Math.max(1, Math.min(99, Math.round(Number(payload.gameTier) || 1))),
    kills: Math.max(0, Math.min(100_000, Math.round(Number(payload.kills) || 0))),
    deaths: Math.max(0, Math.min(100_000, Math.round(Number(payload.deaths) || 0))),
    durationSec: Math.max(0, Math.min(86_400, Math.round(Number(payload.durationSec) || 0))),
    endedAt: Math.round(payload.endedAt),
  };
}
