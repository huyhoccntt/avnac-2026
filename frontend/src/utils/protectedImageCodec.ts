const ENVELOPE_PREFIX = 'anva-media:v1:';
const PROTECTED_MEDIA_PATH_PREFIX = '/api/media/v/';
const MAGIC_0 = 0x41; // 'A'
const MAGIC_1 = 0x4e; // 'N'
const MAGIC_2 = 0x56; // 'V'
const MAGIC_3 = 0x4d; // 'M'
const PACKET_VERSION = 1;
const HEADER_BYTES = 20;

const MIME_TO_CODE: Record<string, number> = {
  'image/png': 1,
  'image/jpeg': 2,
  'image/webp': 3,
  'image/gif': 4,
};

const CODE_TO_MIME: Record<number, string> = {
  1: 'image/png',
  2: 'image/jpeg',
  3: 'image/webp',
  4: 'image/gif',
};

export interface TileGridSpec {
  cols: number;
  rows: number;
  seed: number;
}

export interface UnpackedProtectedMedia {
  scrambled: boolean;
  cols: number;
  rows: number;
  seed: number;
  mimeType: string;
  origWidth: number;
  origHeight: number;
  imageBytes: Uint8Array;
}

export function isProtectedMediaUrl(src: string): boolean {
  return typeof src === 'string' && src.startsWith(PROTECTED_MEDIA_PATH_PREFIX);
}

export function isProtectedMediaEnvelope(src: string): boolean {
  return typeof src === 'string' && src.startsWith(ENVELOPE_PREFIX);
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  const b64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  if (typeof atob === 'function') {
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(padded, 'base64'));
}

export function computeTilePermutation(cols: number, rows: number, seed: number): number[] {
  const total = Math.max(1, cols * rows);
  const perm = Array.from({ length: total }, (_, idx) => idx);
  let state = (seed >>> 0) || 0x9e3779b9;
  for (let i = total - 1; i > 0; i -= 1) {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const rand = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    const j = Math.floor(rand * (i + 1));
    const tmp = perm[i];
    perm[i] = perm[j];
    perm[j] = tmp;
  }
  return perm;
}

export function computeTileSliceBounds(totalPx: number, count: number): Array<{ start: number; size: number }> {
  const safeCount = Math.max(1, count);
  const bounds: Array<{ start: number; size: number }> = [];
  for (let i = 0; i < safeCount; i += 1) {
    const start = Math.floor((i * totalPx) / safeCount);
    const end = Math.floor(((i + 1) * totalPx) / safeCount);
    bounds.push({ start, size: Math.max(1, end - start) });
  }
  return bounds;
}

function deriveStreamState(nonce: Uint8Array, context: string): [number, number, number, number] {
  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;

  const mixByte = (b: number) => {
    h0 = Math.imul(h0 ^ b, 0x01000193) >>> 0;
    h1 = Math.imul(h1 ^ ((b + 31) & 0xff), 0x85ebca6b) >>> 0;
    h2 = Math.imul(h2 ^ ((b * 7 + 13) & 0xff), 0xc2b2ae35) >>> 0;
    h3 = (h3 + h0 + ((h1 << 7) | (h1 >>> 25))) >>> 0;
  };

  for (let i = 0; i < nonce.length; i += 1) mixByte(nonce[i]);
  for (let i = 0; i < context.length; i += 1) mixByte(context.charCodeAt(i) & 0xff);
  return [h0 || 1, h1 || 2, h2 || 3, h3 || 4];
}

export function applyStreamCipher(data: Uint8Array, nonce: Uint8Array, context: string): Uint8Array {
  const out = new Uint8Array(data.length);
  let [s0, s1, s2, s3] = deriveStreamState(nonce, context);
  let word = 0;
  for (let i = 0; i < data.length; i += 1) {
    const lane = i & 3;
    if (lane === 0) {
      const t = (s1 << 9) >>> 0;
      s2 = (s2 ^ s0) >>> 0;
      s3 = (s3 ^ s1) >>> 0;
      s1 = (s1 ^ s2) >>> 0;
      s0 = (s0 ^ s3) >>> 0;
      s2 = (s2 ^ t) >>> 0;
      s3 = ((s3 << 11) | (s3 >>> 21)) >>> 0;
      word = (Math.imul(s0, 0x9e3779b1) ^ s3) >>> 0;
    }
    const maskByte = (word >>> (lane * 8)) & 0xff;
    out[i] = data[i] ^ maskByte;
  }
  return out;
}

export function computeTag32(data: Uint8Array, nonce: Uint8Array, context: string): number {
  let [h0, h1] = deriveStreamState(nonce, `${context}:tag`);
  for (let i = 0; i < data.length; i += 1) {
    h0 = Math.imul(h0 ^ data[i], 0x01000193) >>> 0;
    h1 = (Math.imul(h1 ^ (data[i] + i), 0x85ebca6b) ^ (h0 >>> 13)) >>> 0;
  }
  return (h0 ^ h1) >>> 0;
}

export function packProtectedMediaBytes(params: {
  imageBytes: Uint8Array;
  mimeType: string;
  scrambled: boolean;
  cols: number;
  rows: number;
  seed: number;
  origWidth: number;
  origHeight: number;
}): Uint8Array {
  const out = new Uint8Array(HEADER_BYTES + params.imageBytes.length);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  out[0] = MAGIC_0;
  out[1] = MAGIC_1;
  out[2] = MAGIC_2;
  out[3] = MAGIC_3;
  out[4] = PACKET_VERSION;
  out[5] = params.scrambled ? 1 : 0;
  out[6] = Math.max(1, Math.min(32, params.cols));
  out[7] = Math.max(1, Math.min(32, params.rows));
  view.setUint32(8, params.seed >>> 0, false);
  view.setUint16(12, Math.max(1, Math.min(65535, Math.round(params.origWidth))), false);
  view.setUint16(14, Math.max(1, Math.min(65535, Math.round(params.origHeight))), false);
  out[16] = MIME_TO_CODE[params.mimeType.toLowerCase()] ?? 1;
  out[17] = 0;
  out[18] = 0;
  out[19] = 0;
  out.set(params.imageBytes, HEADER_BYTES);
  return out;
}

export function unpackProtectedMediaBytes(raw: Uint8Array): UnpackedProtectedMedia | null {
  if (raw.length <= HEADER_BYTES) return null;
  if (raw[0] !== MAGIC_0 || raw[1] !== MAGIC_1 || raw[2] !== MAGIC_2 || raw[3] !== MAGIC_3) {
    return null;
  }
  if (raw[4] !== PACKET_VERSION) return null;
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const scrambled = (raw[5] & 1) === 1;
  const cols = Math.max(1, raw[6]);
  const rows = Math.max(1, raw[7]);
  const seed = view.getUint32(8, false);
  const origWidth = view.getUint16(12, false);
  const origHeight = view.getUint16(14, false);
  const mimeType = CODE_TO_MIME[raw[16]] ?? 'image/png';
  const imageBytes = raw.subarray(HEADER_BYTES);
  return {
    scrambled,
    cols,
    rows,
    seed,
    mimeType,
    origWidth,
    origHeight,
    imageBytes,
  };
}

export function sealEnvelopeString(packedPayload: Uint8Array, context = 'anva-envelope'): string {
  const nonce = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(nonce);
  } else {
    for (let i = 0; i < nonce.length; i += 1) {
      nonce[i] = Math.floor(Math.random() * 256);
    }
  }
  const cipher = applyStreamCipher(packedPayload, nonce, context);
  const tag = computeTag32(cipher, nonce, context);
  const combined = new Uint8Array(12 + 4 + cipher.length);
  const view = new DataView(combined.buffer);
  combined.set(nonce, 0);
  view.setUint32(12, tag, false);
  combined.set(cipher, 16);
  return `${ENVELOPE_PREFIX}${bytesToBase64Url(combined)}`;
}

export function openEnvelopeString(envelope: string, context = 'anva-envelope'): Uint8Array | null {
  if (!isProtectedMediaEnvelope(envelope)) return null;
  try {
    const raw = base64UrlToBytes(envelope.slice(ENVELOPE_PREFIX.length));
    if (raw.length <= 16) return null;
    const nonce = raw.subarray(0, 12);
    const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    const expectedTag = view.getUint32(12, false);
    const cipher = raw.subarray(16);
    const actualTag = computeTag32(cipher, nonce, context);
    if (expectedTag !== actualTag) return null;
    return applyStreamCipher(cipher, nonce, context);
  } catch {
    return null;
  }
}

export async function decryptAesGcmPacket(
  encryptedPayload: Uint8Array,
  nonceBytes: Uint8Array,
  keyMaterial: string
): Promise<Uint8Array | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  try {
    const enc = new TextEncoder();
    const keyHash = await crypto.subtle.digest('SHA-256', enc.encode(keyMaterial));
    const cryptoKey = await crypto.subtle.importKey('raw', keyHash, { name: 'AES-GCM' }, false, [
      'decrypt',
    ]);
    const iv = new Uint8Array(nonceBytes);
    const cipherCopy = new Uint8Array(encryptedPayload);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      cryptoKey,
      cipherCopy
    );
    return new Uint8Array(plainBuf);
  } catch {
    return null;
  }
}

export function parseDataImageUrl(dataUrl: string): { mimeType: string; bytes: Uint8Array } | null {
  const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i.exec(
    dataUrl.trim()
  );
  if (!match) return null;
  const rawMime = match[1].toLowerCase();
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const cleanedB64 = match[2].replace(/\s+/g, '');
  try {
    if (typeof atob === 'function') {
      const binary = atob(cleanedB64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      return { mimeType, bytes };
    }
    return { mimeType, bytes: new Uint8Array(Buffer.from(cleanedB64, 'base64')) };
  } catch {
    return null;
  }
}

async function decodeBytesToBitmap(bytes: Uint8Array, mimeType: string): Promise<ImageBitmap> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mimeType });
  return createImageBitmap(blob);
}

async function normalizeOversizedOrExoticImage(
  bitmap: ImageBitmap,
  originalMime: string
): Promise<{ bytes: Uint8Array; mimeType: string; width: number; height: number } | null> {
  if (typeof document === 'undefined') return null;
  const maxEdge = 2560;
  let targetW = Math.max(1, bitmap.width);
  let targetH = Math.max(1, bitmap.height);
  if (targetW > maxEdge || targetH > maxEdge) {
    const scale = maxEdge / Math.max(targetW, targetH);
    targetW = Math.max(1, Math.round(targetW * scale));
    targetH = Math.max(1, Math.round(targetH * scale));
  }
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, targetW, targetH);

  const outMime = originalMime === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, outMime, outMime === 'image/jpeg' ? 0.9 : 0.92)
  );
  canvas.width = 0;
  canvas.height = 0;
  if (!blob) return null;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return { bytes, mimeType: blob.type || outMime, width: targetW, height: targetH };
}

export async function scrambleAndPackDataUrl(dataUrl: string): Promise<{
  width: number;
  height: number;
  packedBytes: Uint8Array;
  envelope: string;
} | null> {
  const parsed = parseDataImageUrl(dataUrl);
  let imageBytes: Uint8Array | null = parsed?.bytes ?? null;
  let mimeType = parsed?.mimeType ?? 'image/png';

  let bitmap: ImageBitmap | null = null;
  try {
    if (imageBytes) {
      bitmap = await decodeBytesToBitmap(imageBytes, mimeType);
    } else if (dataUrl.trim().toLowerCase().startsWith('data:image/')) {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      bitmap = await createImageBitmap(blob);
    } else {
      return null;
    }

    let width = Math.max(1, bitmap.width);
    let height = Math.max(1, bitmap.height);

    // Normalize exotic formats (AVIF/BMP/SVG/etc.) or huge >8MB images so they always pack
    // cleanly within server limits while keeping normal PNG/JPEG/WebP/GIF lossless byte-exact.
    if (!imageBytes || imageBytes.byteLength > 8 * 1024 * 1024) {
      const normalized = await normalizeOversizedOrExoticImage(bitmap, mimeType);
      if (!normalized) {
        if (!imageBytes) return null;
      } else {
        imageBytes = normalized.bytes;
        mimeType = normalized.mimeType;
        width = normalized.width;
        height = normalized.height;
      }
    }

    // Keep original pixel-exact image bytes inside the encrypted ANVM container (protected by
    // AES-256-GCM / XStream transport cipher, MAC-sealed envelope, origin-locked vault, and
    // hardened canvas) — avoids lossy JPEG tile re-encoding and subpixel grid seam stripes.
    const packedBytes = packProtectedMediaBytes({
      imageBytes,
      mimeType,
      scrambled: false,
      cols: 1,
      rows: 1,
      seed: 0,
      origWidth: width,
      origHeight: height,
    });

    return {
      width,
      height,
      packedBytes,
      envelope: sealEnvelopeString(packedBytes),
    };
  } catch {
    return null;
  } finally {
    bitmap?.close();
  }
}

const LOCAL_PACKED_MEDIA_CACHE_MAX = 64;
const localPackedMediaCache = new Map<string, Uint8Array>();

export interface ProtectedMediaSocketFetchResponse {
  ok: boolean;
  mode?: 'aes-gcm' | 'xstream';
  nonceB64?: string;
  salt?: string;
  mimeType?: string;
  body?: Uint8Array | ArrayBuffer;
  error?: string;
}

export type ProtectedMediaSocketFetcher = (
  mediaId: string,
  preferAesGcm: boolean
) => Promise<ProtectedMediaSocketFetchResponse | null>;

let activeSocketMediaFetcher: ProtectedMediaSocketFetcher | null = null;

export function setProtectedMediaSocketFetcher(
  fetcher: ProtectedMediaSocketFetcher | null
): void {
  activeSocketMediaFetcher = fetcher;
}

export function cacheLocalProtectedMedia(key: string, packedBytes: Uint8Array): void {
  if (!key || packedBytes.byteLength === 0) return;
  if (localPackedMediaCache.has(key)) {
    localPackedMediaCache.delete(key);
  }
  localPackedMediaCache.set(key, packedBytes);
  if (localPackedMediaCache.size > LOCAL_PACKED_MEDIA_CACHE_MAX) {
    const oldest = localPackedMediaCache.keys().next().value;
    if (oldest) localPackedMediaCache.delete(oldest);
  }
}

export function aliasLocalProtectedMedia(oldKey: string, newKey: string): void {
  if (!oldKey || !newKey || oldKey === newKey) return;
  const existing = localPackedMediaCache.get(oldKey);
  if (existing) {
    cacheLocalProtectedMedia(newKey, existing);
  }
}

export async function sealImageToVault(
  apiBaseUrl: string,
  dataUrl: string,
  roomId?: string
): Promise<{ width: number; height: number; src: string; blocked?: boolean; error?: string } | null> {
  const prepared = await scrambleAndPackDataUrl(dataUrl);
  if (!prepared) return null;

  try {
    const res = await fetch(`${apiBaseUrl}/api/media/seal`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Anva-Media-Req': '1',
        ...(roomId ? { 'X-Anva-Room-Id': roomId } : {}),
      },
      body: prepared.packedBytes.buffer.slice(
        prepared.packedBytes.byteOffset,
        prepared.packedBytes.byteOffset + prepared.packedBytes.byteLength
      ) as ArrayBuffer,
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (res.status === 422) {
      const json = (await res.json().catch(() => ({}))) as { code?: string; error?: string };
      return {
        width: prepared.width,
        height: prepared.height,
        src: '',
        blocked: true,
        error:
          json.error ||
          'Ảnh bị từ chối bởi bộ lọc an toàn tự động (phát hiện nội dung 18+ / NSFW).',
      };
    }
    if (res.ok) {
      const json = (await res.json()) as { mediaUrl?: string };
      if (typeof json.mediaUrl === 'string' && isProtectedMediaUrl(json.mediaUrl)) {
        cacheLocalProtectedMedia(json.mediaUrl, prepared.packedBytes);
        return {
          width: prepared.width,
          height: prepared.height,
          src: json.mediaUrl,
        };
      }
    }
  } catch {
    // Fallback to client-side encrypted envelope when offline
  }

  cacheLocalProtectedMedia(prepared.envelope, prepared.packedBytes);
  return {
    width: prepared.width,
    height: prepared.height,
    src: prepared.envelope,
  };
}

export async function decodeImageDimensionsSafe(
  src: string
): Promise<{ width: number; height: number } | null> {
  if (isProtectedMediaEnvelope(src)) {
    const packed = openEnvelopeString(src);
    if (!packed) return null;
    const unpacked = unpackProtectedMediaBytes(packed);
    if (unpacked && unpacked.origWidth > 0 && unpacked.origHeight > 0) {
      return { width: unpacked.origWidth, height: unpacked.origHeight };
    }
  }
  const parsed = parseDataImageUrl(src);
  if (parsed) {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await decodeBytesToBitmap(parsed.bytes, parsed.mimeType);
      return { width: bitmap.width, height: bitmap.height };
    } catch {
      return null;
    } finally {
      bitmap?.close();
    }
  }
  try {
    const res = await fetch(src, { cache: 'no-store', credentials: 'same-origin' });
    if (!res.ok) return null;
    const blob = await res.blob();
    const bitmap = await createImageBitmap(blob);
    const dims = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return dims;
  } catch {
    return null;
  }
}

export interface DecodedDrawableMedia {
  bitmap: ImageBitmap;
  scrambled: boolean;
  cols: number;
  rows: number;
  seed: number;
  width: number;
  height: number;
}

async function decodePackedBytesToDrawable(
  packed: Uint8Array
): Promise<DecodedDrawableMedia | null> {
  const unpacked = unpackProtectedMediaBytes(packed);
  if (!unpacked) return null;
  try {
    const bitmap = await decodeBytesToBitmap(unpacked.imageBytes, unpacked.mimeType);
    return {
      bitmap,
      scrambled: unpacked.scrambled,
      cols: unpacked.cols,
      rows: unpacked.rows,
      seed: unpacked.seed,
      width: unpacked.origWidth || bitmap.width,
      height: unpacked.origHeight || bitmap.height,
    };
  } catch {
    return null;
  }
}

export async function resolveProtectedMediaToBitmap(
  src: string,
  apiBaseUrl = ''
): Promise<DecodedDrawableMedia | null> {
  if (!src) return null;

  const cachedPacked = localPackedMediaCache.get(src);
  if (cachedPacked) {
    const decoded = await decodePackedBytesToDrawable(cachedPacked);
    if (decoded) return decoded;
  }

  if (isProtectedMediaEnvelope(src)) {
    const packed = openEnvelopeString(src);
    if (!packed) return null;
    const decoded = await decodePackedBytesToDrawable(packed);
    if (decoded) {
      cacheLocalProtectedMedia(src, packed);
    }
    return decoded;
  }

  if (isProtectedMediaUrl(src)) {
    const supportsAes = typeof crypto !== 'undefined' && Boolean(crypto.subtle);
    const cipherMode = supportsAes ? 'aes-gcm' : 'xstream';
    const mediaId = src.slice(PROTECTED_MEDIA_PATH_PREFIX.length).split('?')[0];

    const decodeEncryptedPacket = async (
      encryptedBytes: Uint8Array,
      nonceB64: string,
      mode: string,
      salt: string,
      fallbackMime: string
    ): Promise<DecodedDrawableMedia | null> => {
      if (!nonceB64 || !salt || encryptedBytes.byteLength === 0) return null;
      const nonce = base64UrlToBytes(nonceB64);
      const keyContext = `${mediaId}:${salt}`;

      let plainBytes: Uint8Array | null = null;
      if (mode === 'aes-gcm') {
        plainBytes = await decryptAesGcmPacket(encryptedBytes, nonce, keyContext);
      } else {
        plainBytes = applyStreamCipher(encryptedBytes, nonce, keyContext);
      }
      if (!plainBytes) return null;

      const decoded = await decodePackedBytesToDrawable(plainBytes);
      if (decoded) {
        cacheLocalProtectedMedia(src, plainBytes);
        return decoded;
      }

      const bitmap = await decodeBytesToBitmap(plainBytes, fallbackMime || 'image/png');
      return {
        bitmap,
        scrambled: false,
        cols: 1,
        rows: 1,
        seed: 0,
        width: bitmap.width,
        height: bitmap.height,
      };
    };

    // Primary path: HTTP GET /api/media/v/:id (fast binary stream)
    try {
      const url = `${apiBaseUrl}${src}`;
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          'X-Anva-Media-Req': '1',
          'X-Anva-Cipher': cipherMode,
        },
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (res.ok) {
        const nonceB64 = res.headers.get('X-Anva-Media-Nonce') || '';
        const mode = res.headers.get('X-Anva-Media-Mode') || 'xstream';
        const salt = res.headers.get('X-Anva-Media-Salt') || '';
        const fallbackMime = res.headers.get('X-Anva-Media-Kind') || 'image/png';
        const encryptedBytes = new Uint8Array(await res.arrayBuffer());
        const decoded = await decodeEncryptedPacket(
          encryptedBytes,
          nonceB64,
          mode,
          salt,
          fallbackMime
        );
        if (decoded) return decoded;
      }
    } catch {
      // Fall through to encrypted Socket.IO fallback below
    }

    // Automatic resilient fallback: encrypted `media:fetch` over the active Socket.IO connection
    // (keeps full AES-GCM / XStream encryption even if a reverse proxy or Cloudflare rule blocks `/api/media/*`)
    if (activeSocketMediaFetcher) {
      try {
        const sockRes = await activeSocketMediaFetcher(mediaId, supportsAes);
        if (sockRes?.ok && sockRes.body && sockRes.nonceB64 && sockRes.salt) {
          const encryptedBytes =
            sockRes.body instanceof Uint8Array
              ? sockRes.body
              : new Uint8Array(sockRes.body);
          const decoded = await decodeEncryptedPacket(
            encryptedBytes,
            sockRes.nonceB64,
            sockRes.mode || 'xstream',
            sockRes.salt,
            sockRes.mimeType || 'image/png'
          );
          if (decoded) return decoded;
        }
      } catch {
        // ignore fallback error
      }
    }
    return null;
  }

  const parsed = parseDataImageUrl(src);
  if (parsed) {
    try {
      const bitmap = await decodeBytesToBitmap(parsed.bytes, parsed.mimeType);
      return {
        bitmap,
        scrambled: false,
        cols: 1,
        rows: 1,
        seed: 0,
        width: bitmap.width,
        height: bitmap.height,
      };
    } catch {
      return null;
    }
  }

  try {
    const res = await fetch(src, { cache: 'no-store', referrerPolicy: 'no-referrer' });
    if (!res.ok) return null;
    const blob = await res.blob();
    const bitmap = await createImageBitmap(blob);
    return {
      bitmap,
      scrambled: false,
      cols: 1,
      rows: 1,
      seed: 0,
      width: bitmap.width,
      height: bitmap.height,
    };
  } catch {
    return null;
  }
}

export function drawDecodedMediaOntoCanvas(
  canvas: HTMLCanvasElement,
  media: DecodedDrawableMedia,
  displayWidth: number,
  displayHeight: number,
  dpr = 1
): void {
  const safeW = Math.max(1, Math.round(displayWidth));
  const safeH = Math.max(1, Math.round(displayHeight));
  const safeDpr = Math.max(1, Math.min(2.5, dpr));
  const pixelW = Math.max(1, Math.round(safeW * safeDpr));
  const pixelH = Math.max(1, Math.round(safeH * safeDpr));

  if (canvas.width !== pixelW) canvas.width = pixelW;
  if (canvas.height !== pixelH) canvas.height = pixelH;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.clearRect(0, 0, pixelW, pixelH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const srcW = Math.max(1, media.bitmap.width);
  const srcH = Math.max(1, media.bitmap.height);
  const scale = Math.min(pixelW / srcW, pixelH / srcH);
  const drawW = srcW * scale;
  const drawH = srcH * scale;
  const offsetX = (pixelW - drawW) / 2;
  const offsetY = (pixelH - drawH) / 2;

  if (!media.scrambled || (media.cols <= 1 && media.rows <= 1)) {
    ctx.drawImage(media.bitmap, 0, 0, srcW, srcH, offsetX, offsetY, drawW, drawH);
    ctx.restore();
    return;
  }

  const perm = computeTilePermutation(media.cols, media.rows, media.seed);
  const xBounds = computeTileSliceBounds(srcW, media.cols);
  const yBounds = computeTileSliceBounds(srcH, media.rows);

  // Legacy scrambled media: unscramble 1:1 on an exact integer offscreen buffer without
  // interpolation first, then scale once onto the display canvas to eliminate subpixel seams.
  if (typeof document !== 'undefined') {
    const offCanvas = document.createElement('canvas');
    offCanvas.width = srcW;
    offCanvas.height = srcH;
    const offCtx = offCanvas.getContext('2d');
    if (offCtx) {
      offCtx.imageSmoothingEnabled = false;
      for (let scrambledIdx = 0; scrambledIdx < perm.length; scrambledIdx += 1) {
        const origIdx = perm[scrambledIdx];
        const sc = scrambledIdx % media.cols;
        const sr = Math.floor(scrambledIdx / media.cols);
        const oc = origIdx % media.cols;
        const or = Math.floor(origIdx / media.cols);
        offCtx.drawImage(
          media.bitmap,
          xBounds[sc].start,
          yBounds[sr].start,
          xBounds[sc].size,
          yBounds[sr].size,
          xBounds[oc].start,
          yBounds[or].start,
          xBounds[oc].size,
          yBounds[or].size
        );
      }
      ctx.drawImage(offCanvas, 0, 0, srcW, srcH, offsetX, offsetY, drawW, drawH);
      offCanvas.width = 0;
      offCanvas.height = 0;
      ctx.restore();
      return;
    }
  }

  for (let scrambledIdx = 0; scrambledIdx < perm.length; scrambledIdx += 1) {
    const origIdx = perm[scrambledIdx];
    const sc = scrambledIdx % media.cols;
    const sr = Math.floor(scrambledIdx / media.cols);
    const oc = origIdx % media.cols;
    const or = Math.floor(origIdx / media.cols);

    const sx = xBounds[sc].start;
    const sy = yBounds[sr].start;
    const sw = xBounds[sc].size;
    const sh = yBounds[sr].size;

    const dx = offsetX + xBounds[oc].start * scale;
    const dy = offsetY + yBounds[or].start * scale;
    const dw = xBounds[oc].size * scale;
    const dh = yBounds[or].size * scale;

    ctx.drawImage(media.bitmap, sx, sy, sw, sh, dx, dy, dw, dh);
  }
  ctx.restore();
}
