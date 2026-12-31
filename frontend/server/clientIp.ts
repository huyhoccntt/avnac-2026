import type { IncomingHttpHeaders } from 'node:http';
import type { Request } from 'express';
import type { Socket } from 'socket.io';

export function normalizeIpAddress(raw: string | undefined | null): string {
  const clean = (raw || '').trim();
  if (!clean) return 'unknown';
  if (clean.startsWith('::ffff:')) return clean.slice(7);
  return clean;
}

export function isLoopbackAddress(raw: string | undefined | null): boolean {
  const ip = normalizeIpAddress(raw);
  return ip === '127.0.0.1' || ip === '::1' || ip === 'localhost';
}

function readSingleHeader(headers: IncomingHttpHeaders, name: string): string {
  const raw = headers[name];
  if (Array.isArray(raw)) return (raw[0] || '').trim();
  return typeof raw === 'string' ? raw.trim() : '';
}

/**
 * Resolves the authoritative client IP for HTTP requests:
 * - When connected through a local trusted proxy (Cloudflare Tunnel `cloudflared` or local Nginx on loopback),
 *   prefers `CF-Connecting-IP`, then `X-Real-IP`, then Express's `req.ip` (with `trust proxy = 1`).
 * - When connected directly from a non-loopback peer, ignores proxy headers to prevent IP spoofing.
 */
export function resolveHttpClientIp(req: Request): string {
  const rawRemote = req.socket?.remoteAddress || '';
  if (isLoopbackAddress(rawRemote)) {
    const cfIp = readSingleHeader(req.headers, 'cf-connecting-ip');
    if (cfIp) return normalizeIpAddress(cfIp);
    const realIp = readSingleHeader(req.headers, 'x-real-ip');
    if (realIp) return normalizeIpAddress(realIp);
    return normalizeIpAddress(req.ip || rawRemote || 'unknown');
  }
  return normalizeIpAddress(rawRemote || req.ip || 'unknown');
}

/**
 * Resolves the authoritative client IP for Socket.IO connections behind `cloudflared` / local Nginx:
 * - When handshake comes from loopback, prefers `CF-Connecting-IP`, then `X-Real-IP`, then `handshake.address`.
 * - Ignores `X-Forwarded-For` completely so clients cannot spoof the leftmost entry.
 */
export function resolveSocketClientIp(socket: Socket): string {
  const rawRemote = socket.handshake.address || '';
  if (isLoopbackAddress(rawRemote)) {
    const cfIp = readSingleHeader(socket.handshake.headers, 'cf-connecting-ip');
    if (cfIp) return normalizeIpAddress(cfIp);
    const realIp = readSingleHeader(socket.handshake.headers, 'x-real-ip');
    if (realIp) return normalizeIpAddress(realIp);
  }
  return normalizeIpAddress(rawRemote || 'unknown');
}
