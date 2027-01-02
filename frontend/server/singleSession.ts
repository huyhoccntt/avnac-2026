import crypto from 'node:crypto';

export const SAFE_DEVICE_ID_RE = /^dev_[a-z0-9_-]{10,48}$/;

export function normalizeClientDeviceId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!SAFE_DEVICE_ID_RE.test(trimmed)) return null;
  return trimmed;
}

export function resolveGuestDeviceUserId(
  deviceId: string | null,
  socketIp: string,
  secretSalt: string
): string | null {
  if (!deviceId) return null;
  const digest = crypto
    .createHash('sha256')
    .update(`${secretSalt}|${socketIp}|${deviceId}`)
    .digest('hex')
    .slice(0, 16);
  return `guest_${digest}`;
}
