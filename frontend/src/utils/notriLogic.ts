import type { NotriNameFontId, NotriStyleConfig } from '../types/board.ts';
import { resolveBoardTextFont } from '../data/boardFonts.ts';

export const NOTRI_VOTE_WEIGHT = 2;
export const NOTRI_PRO_VOTE_WEIGHT = 3;
export const REGULAR_VOTE_WEIGHT = 1;
export const GUEST_PUBLIC_DAILY_IMAGE_LIMIT = 3;
export const REGULAR_DAILY_IMAGE_LIMIT = GUEST_PUBLIC_DAILY_IMAGE_LIMIT;
export const LOGGED_IN_PUBLIC_WINDOW_IMAGE_LIMIT = 5;
export const NOTRI_PUBLIC_WINDOW_IMAGE_LIMIT = 50;
export const NOTRI_PRO_PUBLIC_WINDOW_IMAGE_LIMIT = 100;
export const IMAGE_QUOTA_WINDOW_MS = 5 * 60 * 60 * 1000; // 5 hours
export const NOTRI_AVATAR_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
export const NOTRI_AVATAR_MAX_DIMENSION = 2000; // 2000 x 2000 px
export const NOTRI_AVATAR_COOLDOWN_MS = 5 * 60 * 60 * 1000; // 5 hours

export interface ResolvedImageQuotaPolicy {
  unlimited: boolean;
  limit: number;
  windowType: 'unlimited' | 'daily' | '5h';
}

/**
 * Resolves the board image upload quota policy:
 * - Private rooms & Admins: unlimited
 * - Public rooms:
 *   - NOTRI PRO: 100 images / 5 hours
 *   - NOTRI: 50 images / 5 hours
 *   - Logged-in regular account: 5 images / 5 hours
 *   - Unauthenticated guest: 3 images / day (Vietnam UTC+7 calendar day)
 */
export function resolveImageQuotaPolicy(options: {
  isPrivateRoom: boolean;
  isAdmin?: boolean;
  isAuthenticated?: boolean;
  isNotri?: boolean;
  isNotriPro?: boolean;
}): ResolvedImageQuotaPolicy {
  if (options.isPrivateRoom || options.isAdmin) {
    return { unlimited: true, limit: 0, windowType: 'unlimited' };
  }
  if (options.isNotriPro) {
    return {
      unlimited: false,
      limit: NOTRI_PRO_PUBLIC_WINDOW_IMAGE_LIMIT,
      windowType: '5h',
    };
  }
  if (options.isNotri) {
    return {
      unlimited: false,
      limit: NOTRI_PUBLIC_WINDOW_IMAGE_LIMIT,
      windowType: '5h',
    };
  }
  if (options.isAuthenticated) {
    return {
      unlimited: false,
      limit: LOGGED_IN_PUBLIC_WINDOW_IMAGE_LIMIT,
      windowType: '5h',
    };
  }
  return {
    unlimited: false,
    limit: GUEST_PUBLIC_DAILY_IMAGE_LIMIT,
    windowType: 'daily',
  };
}

export const DEFAULT_NOTRI_STYLE: NotriStyleConfig = {
  nameGradientFrom: '#EC4899',
  nameGradientTo: '#111827',
  chatTextGradientEnabled: true,
  chatTextGradientFrom: '#EC4899',
  chatTextGradientTo: '#111827',
  chatBorderGradientEnabled: true,
  chatBorderGradientFrom: '#EC4899',
  chatBorderGradientTo: '#111827',
  chatBubbleBgColor: null,
  nameFontFamily: 'harmony',
  customAvatarUrl: null,
  avatarUpdatedAt: null,
};

export const NOTRI_CHAT_BG_PRESETS: readonly { id: string; labelVi: string; labelEn: string; hex: string | null }[] = [
  { id: 'default', labelVi: 'Mặc định (Trắng Anva)', labelEn: 'Default (Anva White)', hex: null },
  { id: 'ice-blue', labelVi: 'Xanh Băng', labelEn: 'Ice Blue', hex: '#EFF6FF' },
  { id: 'blush-pink', labelVi: 'Hồng Phấn', labelEn: 'Blush Pink', hex: '#FDF2F8' },
  { id: 'lavender', labelVi: 'Tím Oải Hương', labelEn: 'Lavender', hex: '#F5F3FF' },
  { id: 'mint', labelVi: 'Bạc Hà', labelEn: 'Mint', hex: '#ECFDF5' },
  { id: 'cream', labelVi: 'Kem Vàng', labelEn: 'Warm Cream', hex: '#FFFBEB' },
  { id: 'obsidian', labelVi: 'Đen Huyền', labelEn: 'Obsidian', hex: '#18181B' },
  { id: 'midnight', labelVi: 'Xanh Đêm', labelEn: 'Midnight', hex: '#1E293B' },
];

export interface NotriGradientPreset {
  id: string;
  labelVi: string;
  labelEn: string;
  from: string;
  to: string;
}

export const NOTRI_NAME_FONT_PRESETS: readonly { id: NotriNameFontId; labelVi: string; labelEn: string }[] = [
  { id: 'harmony', labelVi: 'Anva Sans', labelEn: 'Anva Sans' },
  { id: 'jakarta', labelVi: 'Jakarta', labelEn: 'Jakarta' },
  { id: 'poppins', labelVi: 'Poppins', labelEn: 'Poppins' },
  { id: 'nunito', labelVi: 'Nunito', labelEn: 'Nunito' },
  { id: 'oswald', labelVi: 'Oswald', labelEn: 'Oswald' },
  { id: 'playfair', labelVi: 'Playfair', labelEn: 'Playfair' },
  { id: 'iosevka', labelVi: 'Iosevka Mono', labelEn: 'Iosevka Mono' },
];

export function getNotriNameFontFamily(id?: NotriNameFontId | null): string {
  const safeId = NOTRI_NAME_FONT_PRESETS.some(option => option.id === id) ? id! : 'harmony';
  return resolveBoardTextFont(safeId).cssFamily;
}

export const NOTRI_GRADIENT_PRESETS: readonly NotriGradientPreset[] = [
  {
    id: 'pink-black',
    labelVi: 'Hồng – Đen (Mặc định)',
    labelEn: 'Pink – Black (Default)',
    from: '#EC4899',
    to: '#111827',
  },
  {
    id: 'anva-blue-black',
    labelVi: 'Xanh Anva – Đen',
    labelEn: 'Anva Blue – Black',
    from: '#2563EB',
    to: '#111827',
  },
  {
    id: 'nitro-violet-blue',
    labelVi: 'Tím NOTRI – Xanh',
    labelEn: 'NOTRI Violet – Blue',
    from: '#9333EA',
    to: '#2563EB',
  },
  {
    id: 'rose-indigo',
    labelVi: 'Hồng Đào – Tím Đậm',
    labelEn: 'Rose – Deep Indigo',
    from: '#F43F5E',
    to: '#312E81',
  },
  {
    id: 'gold-black',
    labelVi: 'Vàng Kim – Đen',
    labelEn: 'Gold – Black',
    from: '#D97706',
    to: '#111827',
  },
  {
    id: 'emerald-black',
    labelVi: 'Ngọc Bích – Đen',
    labelEn: 'Emerald – Black',
    from: '#059669',
    to: '#111827',
  },
];

const STRICT_HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function normalizeHexColor(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (STRICT_HEX_RE.test(trimmed)) return trimmed.toUpperCase();
  return fallback;
}

export function normalizeOptionalHexColor(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (STRICT_HEX_RE.test(trimmed)) return trimmed.toUpperCase();
  return null;
}

/**
 * Returns true when a 6-digit hex color is perceptually dark so foreground text should be light.
 */
export function isHexColorDark(hex: string): boolean {
  const clean = normalizeOptionalHexColor(hex);
  if (!clean) return false;
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return luma < 145;
}

/**
 * Only a verified account membership flag grants NOTRI. Display names never grant paid access.
 */
export function hasNotriAccess(
  displayName?: string | null,
  flags?: { isNotri?: boolean; isNotriPro?: boolean }
): boolean {
  void displayName;
  return Boolean(flags?.isNotri || flags?.isNotriPro);
}

/**
 * Returns a member's vote weight across room voting systems (Music Vote Skip,
 * Image Delete Vote, Stroke Group Delete Vote).
 * NOTRI members count as 2 votes, NOTRI Pro as 3, and regular members as 1.
 */
export function getNotriVoteWeight(
  displayName?: string | null,
  flags?: { isNotri?: boolean; isNotriPro?: boolean }
): number {
  if (flags?.isNotriPro) return NOTRI_PRO_VOTE_WEIGHT;
  return hasNotriAccess(displayName, flags) ? NOTRI_VOTE_WEIGHT : REGULAR_VOTE_WEIGHT;
}

export function normalizeNotriStyle(
  raw?: Partial<NotriStyleConfig> | null
): NotriStyleConfig {
  const nameFrom = normalizeHexColor(raw?.nameGradientFrom, DEFAULT_NOTRI_STYLE.nameGradientFrom);
  const nameTo = normalizeHexColor(raw?.nameGradientTo, DEFAULT_NOTRI_STYLE.nameGradientTo);
  return {
    nameGradientFrom: nameFrom,
    nameGradientTo: nameTo,
    chatTextGradientEnabled:
      typeof raw?.chatTextGradientEnabled === 'boolean'
        ? raw.chatTextGradientEnabled
        : DEFAULT_NOTRI_STYLE.chatTextGradientEnabled,
    chatTextGradientFrom: normalizeHexColor(raw?.chatTextGradientFrom, nameFrom),
    chatTextGradientTo: normalizeHexColor(raw?.chatTextGradientTo, nameTo),
    chatBorderGradientEnabled:
      typeof raw?.chatBorderGradientEnabled === 'boolean'
        ? raw.chatBorderGradientEnabled
        : DEFAULT_NOTRI_STYLE.chatBorderGradientEnabled,
    chatBorderGradientFrom: normalizeHexColor(raw?.chatBorderGradientFrom, nameFrom),
    chatBorderGradientTo: normalizeHexColor(raw?.chatBorderGradientTo, nameTo),
    chatBubbleBgColor: normalizeOptionalHexColor(raw?.chatBubbleBgColor),
    nameFontFamily: NOTRI_NAME_FONT_PRESETS.some(option => option.id === raw?.nameFontFamily)
      ? raw!.nameFontFamily!
      : DEFAULT_NOTRI_STYLE.nameFontFamily,
    customAvatarUrl:
      typeof raw?.customAvatarUrl === 'string' && raw.customAvatarUrl.trim().length > 0
        ? raw.customAvatarUrl.trim()
        : null,
    avatarUpdatedAt:
      typeof raw?.avatarUpdatedAt === 'number' && Number.isFinite(raw.avatarUpdatedAt)
        ? raw.avatarUpdatedAt
        : null,
  };
}

export function buildGradientTextInlineStyle(
  fromHex: string,
  toHex: string
): Record<string, string> {
  const from = normalizeHexColor(fromHex, DEFAULT_NOTRI_STYLE.nameGradientFrom);
  const to = normalizeHexColor(toHex, DEFAULT_NOTRI_STYLE.nameGradientTo);
  return {
    color: from,
    backgroundImage: `linear-gradient(100deg, ${from} 0%, ${to} 50%, ${from} 100%)`,
    backgroundSize: '200% 100%',
    WebkitBackgroundClip: 'text',
    backgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
  };
}

export function buildGradientBorderVars(
  fromHex: string,
  toHex: string
): Record<string, string> {
  const from = normalizeHexColor(fromHex, DEFAULT_NOTRI_STYLE.chatBorderGradientFrom);
  const to = normalizeHexColor(toHex, DEFAULT_NOTRI_STYLE.chatBorderGradientTo);
  return {
    '--notri-border-from': from,
    '--notri-border-to': to,
  };
}

/**
 * Returns Vietnam (UTC+7) calendar day key `YYYY-MM-DD` for daily image upload quota.
 */
export function getDailyQuotaDayKey(nowMs = Date.now()): string {
  const vnTime = new Date(nowMs + 7 * 60 * 60 * 1000);
  const y = vnTime.getUTCFullYear();
  const m = String(vnTime.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vnTime.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getAvatarCooldownRemainingMs(
  lastUpdatedAt: number | null | undefined,
  nowMs = Date.now(),
  cooldownMs = NOTRI_AVATAR_COOLDOWN_MS
): number {
  if (typeof lastUpdatedAt !== 'number' || !Number.isFinite(lastUpdatedAt) || lastUpdatedAt <= 0) {
    return 0;
  }
  const elapsed = nowMs - lastUpdatedAt;
  if (elapsed < 0) return cooldownMs;
  return Math.max(0, cooldownMs - elapsed);
}

export function formatCooldownVietnamese(remainingMs: number): string {
  if (remainingMs <= 0) return '0 phút';
  const totalMinutes = Math.ceil(remainingMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `${hours} giờ ${minutes} phút`;
  if (hours > 0) return `${hours} giờ`;
  return `${minutes} phút`;
}

// ---------- Strict Binary Image Validation (Magic Bytes + <= 2MB + <= 2000x2000) ----------

const AVATAR_DATA_URL_RE = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i;

function decodeBase64ToBytes(b64: string): Uint8Array | null {
  try {
    const cleaned = b64.replace(/\s+/g, '');
    if (typeof Buffer !== 'undefined') {
      return new Uint8Array(Buffer.from(cleaned, 'base64'));
    }
    if (typeof atob === 'function') {
      const bin = atob(cleaned);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) {
        out[i] = bin.charCodeAt(i);
      }
      return out;
    }
    return null;
  } catch {
    return null;
  }
}

function readUint16BE(b: Uint8Array, offset: number): number {
  return ((b[offset] << 8) | b[offset + 1]) >>> 0;
}

function readUint16LE(b: Uint8Array, offset: number): number {
  return (b[offset] | (b[offset + 1] << 8)) >>> 0;
}

function readUint32BE(b: Uint8Array, offset: number): number {
  return (
    ((b[offset] << 24) | (b[offset + 1] << 16) | (b[offset + 2] << 8) | b[offset + 3]) >>> 0
  );
}

/**
 * Inspects genuine image magic bytes and parses pixel dimensions directly from binary headers.
 * Rejects disguised non-image files (HTML, SVG, scripts, executables).
 */
export function inspectBinaryImageHeader(
  bytes: Uint8Array
): { mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif'; width: number; height: number } | null {
  if (!bytes || bytes.length < 12) return null;

  // 1. PNG: 89 50 4E 47 0D 0A 1A 0A + IHDR width/height at offset 16..23
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    const width = readUint32BE(bytes, 16);
    const height = readUint32BE(bytes, 20);
    if (width > 0 && height > 0) {
      return { mimeType: 'image/png', width, height };
    }
    return null;
  }

  // 2. GIF: GIF87a / GIF89a + width/height LE at offset 6..9
  if (
    bytes.length >= 10 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    const width = readUint16LE(bytes, 6);
    const height = readUint16LE(bytes, 8);
    if (width > 0 && height > 0) {
      return { mimeType: 'image/gif', width, height };
    }
    return null;
  }

  // 3. WEBP: RIFF....WEBP (VP8, VP8L, VP8X)
  if (
    bytes.length >= 30 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    const chunkTag = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
    if (chunkTag === 'VP8X' && bytes.length >= 30) {
      const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
      const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
      if (width > 0 && height > 0) return { mimeType: 'image/webp', width, height };
    } else if (chunkTag === 'VP8 ' && bytes.length >= 30) {
      const width = readUint16LE(bytes, 26) & 0x3fff;
      const height = readUint16LE(bytes, 28) & 0x3fff;
      if (width > 0 && height > 0) return { mimeType: 'image/webp', width, height };
    } else if (chunkTag === 'VP8L' && bytes.length >= 25) {
      const bits =
        bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >>> 14) & 0x3fff) + 1;
      if (width > 0 && height > 0) return { mimeType: 'image/webp', width, height };
    }
    return null;
  }

  // 4. JPEG: FF D8 FF ... scan markers for SOF0..SOF3 / SOF5..SOF7 / SOF9..SOF11 / SOF13..SOF15
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    let offset = 2;
    while (offset + 4 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
      if (offset >= bytes.length) break;
      const marker = bytes[offset];
      offset += 1;
      if (marker === 0xd9 || marker === 0xda) break; // EOI / SOS
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue; // standalone
      if (offset + 2 > bytes.length) break;
      const segLen = readUint16BE(bytes, offset);
      if (segLen < 2 || offset + segLen > bytes.length) break;
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && segLen >= 7) {
        const height = readUint16BE(bytes, offset + 3);
        const width = readUint16BE(bytes, offset + 5);
        if (width > 0 && height > 0) {
          return { mimeType: 'image/jpeg', width, height };
        }
        return null;
      }
      offset += segLen;
    }
  }

  return null;
}

export type AvatarValidationResult =
  | {
      ok: true;
      normalizedDataUrl: string;
      mimeType: string;
      byteLength: number;
      width: number;
      height: number;
    }
  | {
      ok: false;
      reason: 'invalid_format' | 'too_large' | 'dimensions_exceeded';
      error: string;
    };

export function validateAvatarDataUrl(
  rawDataUrl: unknown,
  options?: { maxBytes?: number; maxDimension?: number }
): AvatarValidationResult {
  const maxBytes = options?.maxBytes ?? NOTRI_AVATAR_MAX_BYTES;
  const maxDim = options?.maxDimension ?? NOTRI_AVATAR_MAX_DIMENSION;

  if (typeof rawDataUrl !== 'string') {
    return {
      ok: false,
      reason: 'invalid_format',
      error: 'Chỉ chấp nhận tệp hình ảnh hợp lệ (PNG, JPG, WEBP, GIF).',
    };
  }

  const trimmed = rawDataUrl.trim();
  const match = AVATAR_DATA_URL_RE.exec(trimmed);
  if (!match) {
    return {
      ok: false,
      reason: 'invalid_format',
      error: 'Định dạng không hợp lệ. Chỉ hỗ trợ ảnh PNG, JPG, WEBP hoặc GIF.',
    };
  }

  const bytes = decodeBase64ToBytes(match[2]);
  if (!bytes || bytes.length === 0) {
    return {
      ok: false,
      reason: 'invalid_format',
      error: 'Không thể đọc dữ liệu hình ảnh.',
    };
  }

  if (bytes.length > maxBytes) {
    return {
      ok: false,
      reason: 'too_large',
      error: 'Ảnh đại diện vượt quá giới hạn tối đa 2MB.',
    };
  }

  const header = inspectBinaryImageHeader(bytes);
  if (!header) {
    return {
      ok: false,
      reason: 'invalid_format',
      error: 'Tệp không phải định dạng ảnh hợp lệ (PNG, JPG, WEBP, GIF).',
    };
  }

  if (header.width > maxDim || header.height > maxDim) {
    return {
      ok: false,
      reason: 'dimensions_exceeded',
      error: `Kích thước ảnh tối đa là ${maxDim}×${maxDim} px (ảnh hiện tại: ${header.width}×${header.height} px).`,
    };
  }

  const cleanBase64 = match[2].replace(/\s+/g, '');
  return {
    ok: true,
    normalizedDataUrl: `data:${header.mimeType};base64,${cleanBase64}`,
    mimeType: header.mimeType,
    byteLength: bytes.length,
    width: header.width,
    height: header.height,
  };
}
