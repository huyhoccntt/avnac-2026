import { getReactionOptionById } from '../src/data/reactions.ts';
import { DEFAULT_PUBLIC_ROOM_ID, normalizeRoomCode } from '../src/config/anvaConfig.ts';
import type {
  BarrierZoneItem,
  BoardImageMaskShape,
  BoardImageItem,
  NotriStyleConfig,
  ObjectLayerBand,
  ShapeItem,
  StrokeItem,
  StrokePoint,
  TextShapeStyle,
  TextFontId,
  TextItem,
} from '../src/types/board.ts';
import {
  normalizeNotriStyle,
  validateAvatarDataUrl,
} from '../src/utils/notriLogic.ts';

const CONTROL_CHARS_NO_NEWLINE = /[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g;
const CONTROL_CHARS_KEEP_NEWLINE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g;

const SAFE_HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;
const SAFE_GRADIENT_RE =
  /^linear-gradient\(\s*-?\d{1,3}deg\s*,\s*#[0-9a-fA-F]{3,8}\s*,\s*#[0-9a-fA-F]{3,8}\s*\)$/;
const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;
const SAFE_RELATIVE_ASSET_RE = /^\/assets\/[A-Za-z0-9._/-]+$/;
const SAFE_PROTECTED_MEDIA_URL_RE = /^\/api\/media\/v\/[A-Za-z0-9_-]{12,48}$/;
const SAFE_PROTECTED_ENVELOPE_RE = /^anva-media:v1:[A-Za-z0-9_-]+$/;

const ALLOWED_FONT_FAMILIES = new Set<TextFontId>([
  'harmony',
  'novecento',
  'iosevka',
  'montserrat',
  'playfair',
  'poppins',
  'oswald',
  'raleway',
  'bebas',
  'quicksand',
  'pacifico',
  'jakarta',
  'dm-sans',
  'lora',
  'merriweather',
  'nunito',
  'open-sans',
  'roboto-mono',
  'jetbrains-mono',
  'display',
  'sans',
  'mono',
  'serif',
]);

const SAFE_ANVA_CUSTOM_FONT_RE = /^anva-font:[a-z0-9][a-z0-9_-]{0,95}$/;

function isAllowedTextFontFamily(value: unknown): value is TextFontId {
  return (
    typeof value === 'string' &&
    (ALLOWED_FONT_FAMILIES.has(value as TextFontId) || SAFE_ANVA_CUSTOM_FONT_RE.test(value))
  );
}

const ALLOWED_TEXT_BACKGROUNDS = new Set<TextItem['background']>([
  'none',
  'white',
  'yellow',
  'blue',
  'dark',
  'custom',
]);

const ALLOWED_SHAPE_KINDS = new Set<ShapeItem['kind']>([
  'sticky',
  'rect',
  'circle',
  'triangle',
  'diamond',
  'star',
  'hexagon',
  'custom',
  'arrow',
  'line',
]);

const ALLOWED_SHAPE_FILL_MODES = new Set<NonNullable<ShapeItem['fillMode']>>([
  'none',
  'solid',
  'gradient',
]);

const ALLOWED_SHAPE_STROKE_STYLES = new Set<NonNullable<ShapeItem['strokeStyle']>>([
  'solid',
  'dashed',
  'dotted',
]);

const ALLOWED_LAYER_BANDS = new Set<ObjectLayerBand>(['below-characters', 'above-characters']);
const ALLOWED_IMAGE_MASK_SHAPES = new Set<BoardImageMaskShape>([
  'none', 'square', 'rounded', 'circle', 'triangle', 'diamond', 'heart', 'star', 'hexagon', 'cloud',
]);

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizePlainText(
  raw: unknown,
  maxLength: number,
  options?: { allowNewlines?: boolean; trim?: boolean }
): string {
  if (typeof raw !== 'string') return '';
  const allowNewlines = options?.allowNewlines ?? false;
  const trim = options?.trim ?? true;
  let cleaned = raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(allowNewlines ? CONTROL_CHARS_KEEP_NEWLINE : CONTROL_CHARS_NO_NEWLINE, '');
  if (trim) {
    cleaned = cleaned.trim();
  }
  if (cleaned.length > maxLength) {
    cleaned = cleaned.slice(0, maxLength);
  }
  return cleaned;
}

export function sanitizeRoomId(raw: unknown): string {
  return normalizeRoomCode(raw) || DEFAULT_PUBLIC_ROOM_ID;
}

export function sanitizeDisplayName(raw: unknown, fallback = 'Anva Guest'): string {
  const cleaned = sanitizePlainText(raw, 32, { allowNewlines: false, trim: true });
  return cleaned || fallback;
}

export function sanitizeBoardTitle(raw: unknown, fallback = 'Anva World'): string {
  const cleaned = sanitizePlainText(raw, 80, { allowNewlines: false, trim: true });
  return cleaned || fallback;
}

export function sanitizeChatText(raw: unknown): string {
  return sanitizePlainText(raw, 240, { allowNewlines: true, trim: true });
}

export function sanitizeBoardTextContent(raw: unknown): string {
  return sanitizePlainText(raw, 4000, { allowNewlines: true, trim: false });
}

export function sanitizeReportReason(raw: unknown): string {
  return sanitizePlainText(raw, 300, { allowNewlines: true, trim: true });
}

export function sanitizeIdentifierId(raw: unknown, maxLength = 64): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^A-Za-z0-9._:-]/g, '').slice(0, maxLength);
}

export function sanitizeFiniteNumber(
  raw: unknown,
  fallback: number,
  min: number,
  max: number
): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function sanitizeColor(raw: unknown, fallback = '#2563EB'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (trimmed === 'transparent') return 'transparent';
  if (SAFE_HEX_COLOR_RE.test(trimmed)) return trimmed;
  if (SAFE_GRADIENT_RE.test(trimmed)) return trimmed;
  return fallback;
}

export function sanitizeSafeUrl(
  raw: unknown,
  options?: { allowDataImage?: boolean; allowRelativeAsset?: boolean; maxLength?: number }
): string | null {
  if (typeof raw !== 'string') return null;
  const maxLength = options?.maxLength ?? 8 * 1024 * 1024;
  if (raw.length === 0 || raw.length > maxLength) return null;

  const cleaned = raw.replace(CONTROL_CHARS_NO_NEWLINE, '').trim();
  if (!cleaned) return null;

  if (options?.allowRelativeAsset && cleaned.startsWith('/api/media/v/')) {
    return SAFE_PROTECTED_MEDIA_URL_RE.test(cleaned) ? cleaned : null;
  }

  if (options?.allowRelativeAsset && cleaned.startsWith('/assets/')) {
    if (cleaned.includes('..') || !SAFE_RELATIVE_ASSET_RE.test(cleaned)) {
      return null;
    }
    return cleaned;
  }

  if (options?.allowDataImage && cleaned.startsWith('anva-media:v1:')) {
    return SAFE_PROTECTED_ENVELOPE_RE.test(cleaned) ? cleaned : null;
  }

  if (options?.allowDataImage && cleaned.toLowerCase().startsWith('data:')) {
    if (SAFE_DATA_IMAGE_RE.test(cleaned)) {
      return cleaned;
    }
    return null;
  }

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }

  return null;
}

export function sanitizeReactionPayload(
  raw: unknown
): { id: string; reactionId: string; label: string; x: number; y: number; createdAt: number } | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const reactionId = typeof obj.reactionId === 'string' ? obj.reactionId.trim() : '';
  if (!getReactionOptionById(reactionId)) return null;
  const label = sanitizePlainText(obj.label, 32, { allowNewlines: false, trim: true }) || reactionId;
  const id =
    sanitizeIdentifierId(obj.id, 64) ||
    `rx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    reactionId,
    label,
    x: sanitizeFiniteNumber(obj.x, 2500, 0, 5000),
    y: sanitizeFiniteNumber(obj.y, 2500, 0, 5000),
    createdAt: Date.now(),
  };
}

export function sanitizeTextItemPayload(
  raw: unknown,
  authorId: string,
  authorName?: string
): TextItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const id = sanitizeIdentifierId(item.id, 64);
  if (!id) return null;

  const fontFamily = isAllowedTextFontFamily(item.fontFamily)
    ? item.fontFamily
    : 'sans';
  const background = ALLOWED_TEXT_BACKGROUNDS.has(item.background as TextItem['background'])
    ? (item.background as TextItem['background'])
    : 'none';
  const align =
    item.align === 'center' || item.align === 'right' ? item.align : 'left';
  const layerBand = ALLOWED_LAYER_BANDS.has(item.layerBand as ObjectLayerBand)
    ? (item.layerBand as ObjectLayerBand)
    : undefined;

  return {
    id,
    authorId,
    authorName: authorName ? sanitizeDisplayName(authorName) : undefined,
    x: sanitizeFiniteNumber(item.x, 2500, 0, 5000),
    y: sanitizeFiniteNumber(item.y, 2500, 0, 5000),
    width: sanitizeFiniteNumber(item.width, 260, 40, 2400),
    height:
      item.height !== undefined
        ? sanitizeFiniteNumber(item.height, 80, 24, 2400)
        : undefined,
    text: sanitizeBoardTextContent(item.text),
    fontSize: sanitizeFiniteNumber(item.fontSize, 20, 8, 200),
    fontFamily,
    fontWeight: item.fontWeight === 'bold' ? 'bold' : 'normal',
    fontStyle: item.fontStyle === 'italic' ? 'italic' : 'normal',
    align,
    color: sanitizeColor(item.color, '#111827'),
    background,
    backgroundColor: item.backgroundColor
      ? sanitizeColor(item.backgroundColor, 'transparent')
      : undefined,
    opacity:
      item.opacity !== undefined
        ? sanitizeFiniteNumber(item.opacity, 1, 0.05, 1)
        : undefined,
    zIndex:
      item.zIndex !== undefined
        ? sanitizeFiniteNumber(item.zIndex, 10, 0, 10000)
        : undefined,
    layerBand,
    borderEnabled: typeof item.borderEnabled === 'boolean' ? item.borderEnabled : undefined,
    borderColor: item.borderColor ? sanitizeColor(item.borderColor, '#111827') : undefined,
    borderWidth:
      item.borderWidth !== undefined
        ? sanitizeFiniteNumber(item.borderWidth, 1, 0, 32)
        : undefined,
    shadowEnabled: typeof item.shadowEnabled === 'boolean' ? item.shadowEnabled : undefined,
    borderRadius:
      item.borderRadius !== undefined
        ? sanitizeFiniteNumber(item.borderRadius, 0, 0, 200)
        : undefined,
    emptySince: (() => {
      const cleanedText = sanitizeBoardTextContent(item.text);
      if (cleanedText.trim().length > 0) return null;
      if (typeof item.emptySince === 'number' && Number.isFinite(item.emptySince) && item.emptySince > 0) {
        return Math.min(Date.now(), Math.round(item.emptySince));
      }
      return Date.now();
    })(),
  };
}

export function sanitizeImageItemPayload(
  raw: unknown,
  authorId: string,
  authorName?: string
): BoardImageItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const id = sanitizeIdentifierId(item.id, 64);
  if (!id) return null;

  const safeSrc = sanitizeSafeUrl(item.src, {
    allowDataImage: true,
    allowRelativeAsset: true,
    maxLength: 16 * 1024 * 1024,
  });
  if (!safeSrc) return null;

  const layerBand = ALLOWED_LAYER_BANDS.has(item.layerBand as ObjectLayerBand)
    ? (item.layerBand as ObjectLayerBand)
    : undefined;

  return {
    id,
    authorId,
    authorName: authorName ? sanitizeDisplayName(authorName) : undefined,
    authorHandle:
      typeof item.authorHandle === 'string' && item.authorHandle.trim().length > 0
        ? sanitizePlainText(item.authorHandle, 36, { allowNewlines: false, trim: true })
        : undefined,
    expiresAt:
      typeof item.expiresAt === 'number' && Number.isFinite(item.expiresAt) && item.expiresAt > 0
        ? Math.round(item.expiresAt)
        : undefined,
    x: sanitizeFiniteNumber(item.x, 2500, 0, 5000),
    y: sanitizeFiniteNumber(item.y, 2500, 0, 5000),
    width: sanitizeFiniteNumber(item.width, 240, 20, 4000),
    height: sanitizeFiniteNumber(item.height, 240, 20, 4000),
    src: safeSrc,
    name: sanitizePlainText(item.name, 80, { allowNewlines: false, trim: true }) || 'image',
    opacity:
      item.opacity !== undefined
        ? sanitizeFiniteNumber(item.opacity, 1, 0.05, 1)
        : undefined,
    zIndex:
      item.zIndex !== undefined
        ? sanitizeFiniteNumber(item.zIndex, 5, 0, 10000)
        : undefined,
    layerBand,
    borderEnabled: typeof item.borderEnabled === 'boolean' ? item.borderEnabled : undefined,
    borderColor: item.borderColor ? sanitizeColor(item.borderColor, '#111827') : undefined,
    borderWidth:
      item.borderWidth !== undefined
        ? sanitizeFiniteNumber(item.borderWidth, 1, 0, 32)
        : undefined,
    shadowEnabled: typeof item.shadowEnabled === 'boolean' ? item.shadowEnabled : undefined,
    borderRadius:
      item.borderRadius !== undefined
        ? sanitizeFiniteNumber(item.borderRadius, 0, 0, 200)
        : undefined,
    mask: (() => {
      if (!item.mask || typeof item.mask !== 'object') return undefined;
      const rawMask = item.mask as Record<string, unknown>;
      if (!ALLOWED_IMAGE_MASK_SHAPES.has(rawMask.shape as BoardImageMaskShape)) return undefined;
      return {
        shape: rawMask.shape as BoardImageMaskShape,
        feather: sanitizeFiniteNumber(rawMask.feather, 0, 0, 24),
        radialFade: sanitizeFiniteNumber(rawMask.radialFade, 0, 0, 100),
      };
    })(),
    isProArtwork: item.isProArtwork === true ? true : undefined,
  };
}

export function sanitizeShapeItemPayload(
  raw: unknown,
  authorId: string,
  authorName?: string
): ShapeItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const id = sanitizeIdentifierId(item.id, 64);
  if (!id) return null;

  const kind = ALLOWED_SHAPE_KINDS.has(item.kind as ShapeItem['kind'])
    ? (item.kind as ShapeItem['kind'])
    : 'rect';
  const isConnector = kind === 'arrow' || kind === 'line';
  const layerBand = ALLOWED_LAYER_BANDS.has(item.layerBand as ObjectLayerBand)
    ? (item.layerBand as ObjectLayerBand)
    : undefined;

  const customPoints = (() => {
    if (kind !== 'custom' || !Array.isArray(item.customPoints)) return undefined;
    const cleaned: Array<{ x: number; y: number }> = [];
    for (const pt of item.customPoints.slice(0, 160)) {
      if (!pt || typeof pt !== 'object') continue;
      const p = pt as Record<string, unknown>;
      const x = sanitizeFiniteNumber(p.x, NaN, 0, 100);
      const y = sanitizeFiniteNumber(p.y, NaN, 0, 100);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        cleaned.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 });
      }
    }
    return cleaned.length >= 3 ? cleaned : undefined;
  })();

  const textStyle = (() => {
    if (!item.textStyle || typeof item.textStyle !== 'object') return undefined;
    const rawStyle = item.textStyle as Record<string, unknown>;
    const fontFamily = isAllowedTextFontFamily(rawStyle.fontFamily)
      ? rawStyle.fontFamily
      : 'harmony';
    const background = ALLOWED_TEXT_BACKGROUNDS.has(rawStyle.background as TextItem['background'])
      ? (rawStyle.background as TextItem['background'])
      : 'none';
    return {
      fontSize: sanitizeFiniteNumber(rawStyle.fontSize, 28, 12, 96),
      fontFamily,
      fontWeight: rawStyle.fontWeight === 'bold' ? 'bold' : 'normal',
      fontStyle: rawStyle.fontStyle === 'italic' ? 'italic' : 'normal',
      align: rawStyle.align === 'center' || rawStyle.align === 'right' ? rawStyle.align : 'left',
      color: sanitizeColor(rawStyle.color, '#111827'),
      background,
      backgroundColor: rawStyle.backgroundColor ? sanitizeColor(rawStyle.backgroundColor, '#FFFFFF') : undefined,
      borderEnabled: typeof rawStyle.borderEnabled === 'boolean' ? rawStyle.borderEnabled : undefined,
      borderColor: rawStyle.borderColor ? sanitizeColor(rawStyle.borderColor, '#2563EB') : undefined,
      borderWidth: rawStyle.borderWidth !== undefined ? sanitizeFiniteNumber(rawStyle.borderWidth, 2, 0, 32) : undefined,
      shadowEnabled: typeof rawStyle.shadowEnabled === 'boolean' ? rawStyle.shadowEnabled : undefined,
      borderRadius: rawStyle.borderRadius !== undefined ? sanitizeFiniteNumber(rawStyle.borderRadius, 0, 0, 200) : undefined,
    } satisfies TextShapeStyle;
  })();

  return {
    id,
    authorId,
    authorName: authorName ? sanitizeDisplayName(authorName) : undefined,
    kind,
    x: sanitizeFiniteNumber(item.x, 2500, 0, 5000),
    y: sanitizeFiniteNumber(item.y, 2500, 0, 5000),
    width: isConnector
      ? sanitizeFiniteNumber(item.width, 120, -5000, 5000)
      : sanitizeFiniteNumber(Math.abs(Number(item.width) || 120), 120, 8, 4000),
    height: isConnector
      ? sanitizeFiniteNumber(item.height, 0, -5000, 5000)
      : sanitizeFiniteNumber(Math.abs(Number(item.height) || 120), 120, 8, 4000),
    color: sanitizeColor(item.color, '#2563EB'),
    fillMode: ALLOWED_SHAPE_FILL_MODES.has(item.fillMode as NonNullable<ShapeItem['fillMode']>)
      ? (item.fillMode as NonNullable<ShapeItem['fillMode']>)
      : undefined,
    fillColor: item.fillColor ? sanitizeColor(item.fillColor, 'transparent') : undefined,
    strokeWidth:
      item.strokeWidth !== undefined
        ? sanitizeFiniteNumber(item.strokeWidth, 3, 0, 64)
        : undefined,
    strokeStyle: ALLOWED_SHAPE_STROKE_STYLES.has(
      item.strokeStyle as NonNullable<ShapeItem['strokeStyle']>
    )
      ? (item.strokeStyle as NonNullable<ShapeItem['strokeStyle']>)
      : undefined,
    customPoints,
    text: item.text !== undefined ? sanitizeBoardTextContent(item.text) : undefined,
    textStyle,
    opacity:
      item.opacity !== undefined
        ? sanitizeFiniteNumber(item.opacity, 1, 0.05, 1)
        : undefined,
    zIndex:
      item.zIndex !== undefined
        ? sanitizeFiniteNumber(item.zIndex, 8, 0, 10000)
        : undefined,
    layerBand,
    borderEnabled: typeof item.borderEnabled === 'boolean' ? item.borderEnabled : undefined,
    borderColor: item.borderColor ? sanitizeColor(item.borderColor, '#111827') : undefined,
    shadowEnabled: typeof item.shadowEnabled === 'boolean' ? item.shadowEnabled : undefined,
    borderRadius:
      item.borderRadius !== undefined
        ? sanitizeFiniteNumber(item.borderRadius, 0, 0, 200)
        : undefined,
  };
}

export function sanitizeStrokeItemPayload(
  raw: unknown,
  authorId: string,
  authorName?: string
): StrokeItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const id = sanitizeIdentifierId(item.id, 64);
  if (!id || !Array.isArray(item.points) || item.points.length === 0) return null;

  const rawPoints = item.points.slice(0, 6000);
  const points: StrokePoint[] = [];
  for (const pt of rawPoints) {
    if (!pt || typeof pt !== 'object') continue;
    const p = pt as Record<string, unknown>;
    const x = sanitizeFiniteNumber(p.x, NaN, 0, 5000);
    const y = sanitizeFiniteNumber(p.y, NaN, 0, 5000);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const point: StrokePoint = {
      x,
      y,
      pressure: sanitizeFiniteNumber(p.pressure, 0.5, 0.05, 1),
      timestamp: sanitizeFiniteNumber(p.timestamp, Date.now(), 0, Number.MAX_SAFE_INTEGER),
    };
    if (typeof p.tiltX === 'number' && Number.isFinite(p.tiltX)) {
      point.tiltX = sanitizeFiniteNumber(p.tiltX, 0, -90, 90);
    }
    if (typeof p.tiltY === 'number' && Number.isFinite(p.tiltY)) {
      point.tiltY = sanitizeFiniteNumber(p.tiltY, 0, -90, 90);
    }
    points.push(point);
  }
  if (points.length === 0) return null;

  const layerBand = ALLOWED_LAYER_BANDS.has(item.layerBand as ObjectLayerBand)
    ? (item.layerBand as ObjectLayerBand)
    : undefined;

  return {
    id,
    authorId,
    authorName: authorName ? sanitizeDisplayName(authorName) : undefined,
    tool:
      item.tool === 'highlighter'
        ? 'highlighter'
        : item.tool === 'eraser'
        ? 'eraser'
        : 'pen',
    color: sanitizeColor(item.color, '#111827'),
    baseWidth: sanitizeFiniteNumber(item.baseWidth, 4, 1, 120),
    opacity: sanitizeFiniteNumber(item.opacity, 1, 0.05, 1),
    markerBlendMode:
      item.tool === 'highlighter' &&
      (item.markerBlendMode === 'uniform' || item.markerBlendMode === 'layered')
        ? item.markerBlendMode
        : undefined,
    zIndex:
      item.zIndex !== undefined
        ? sanitizeFiniteNumber(item.zIndex, 6, 0, 10000)
        : undefined,
    layerBand,
    points,
    isPenInput: Boolean(item.isPenInput),
    groupId:
      typeof item.groupId === 'string' && item.groupId.trim().length > 0
        ? sanitizeIdentifierId(item.groupId, 64) || undefined
        : undefined,
    createdAt:
      item.createdAt !== undefined
        ? sanitizeFiniteNumber(item.createdAt, Date.now(), 0, Number.MAX_SAFE_INTEGER)
        : undefined,
  };
}

export function sanitizeBarrierItemPayload(
  raw: unknown,
  authorId: string,
  authorName?: string
): BarrierZoneItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const id = sanitizeIdentifierId(item.id, 64);
  if (!id) return null;

  return {
    id,
    authorId,
    authorName: authorName ? sanitizeDisplayName(authorName) : undefined,
    x: sanitizeFiniteNumber(item.x, 2200, 0, 4920),
    y: sanitizeFiniteNumber(item.y, 2200, 0, 4920),
    width: sanitizeFiniteNumber(Math.abs(Number(item.width) || 240), 240, 80, 2400),
    height: sanitizeFiniteNumber(Math.abs(Number(item.height) || 200), 200, 80, 2400),
    color: item.color ? sanitizeColor(item.color, '#2563EB') : undefined,
    opacity:
      item.opacity !== undefined
        ? sanitizeFiniteNumber(item.opacity, 0.2, 0.05, 1)
        : undefined,
    zIndex:
      item.zIndex !== undefined
        ? sanitizeFiniteNumber(item.zIndex, 4, 0, 10000)
        : undefined,
    label: item.label
      ? sanitizePlainText(item.label, 48, { allowNewlines: false, trim: true })
      : undefined,
  };
}

export function sanitizeNotriStylePayload(
  raw: unknown,
  options?: { preserveExistingAvatar?: string | null; avatarUpdatedAt?: number | null; allowCustomNameFont?: boolean }
): NotriStyleConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const base = normalizeNotriStyle(obj as Partial<NotriStyleConfig>);
  let customAvatarUrl: string | null = options?.preserveExistingAvatar ?? null;

  if (obj.customAvatarUrl === null) {
    customAvatarUrl = null;
  } else if (typeof obj.customAvatarUrl === 'string' && obj.customAvatarUrl.trim().length > 0) {
    const validated = validateAvatarDataUrl(obj.customAvatarUrl);
    if (validated.ok) {
      customAvatarUrl = validated.normalizedDataUrl;
    }
  }

  return {
    ...base,
    nameFontFamily: options?.allowCustomNameFont ? base.nameFontFamily : 'harmony',
    customAvatarUrl,
    avatarUpdatedAt: options?.avatarUpdatedAt ?? base.avatarUpdatedAt ?? null,
  };
}
