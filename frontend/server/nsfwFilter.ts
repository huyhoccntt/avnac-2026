import sharp from 'sharp';
import { GoogleGenAI } from '@google/genai';

export interface NsfwScreeningResult {
  blocked: boolean;
  engine: 'disabled' | 'skip-tiny' | 'gemini' | 'heuristic';
  reason?: string;
  category?: string;
  confidence?: number;
  metrics?: {
    overallSkinRatio: number;
    centerSkinRatio: number;
    largestSkinComponentRatio: number;
    skinColorVariance: number;
  };
}

export const NSFW_BLOCKED_MESSAGE =
  'Ảnh bị từ chối bởi bộ lọc an toàn tự động (phát hiện nội dung 18+ / NSFW).';

/**
 * Classifies whether an RGB pixel falls inside human skin chromaticity ranges
 * using combined YCbCr + RGB rules (robust across light, medium, and dark skin tones
 * while rejecting saturated yellows, reds, grays, and near-white backgrounds).
 */
export function isSkinToneRgb(r: number, g: number, b: number): boolean {
  if (r < 45 || g < 20 || b < 15) return false;
  // Reject near-white / very desaturated gray pixels
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  if (delta < 14 || (r > 240 && g > 235 && b > 225)) return false;
  if (!(r > g && r > b)) return false;

  // Standard YCbCr skin chrominance bounds (Kovac / Chai-Ngan)
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  const inYCbCr = cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173;
  if (!inYCbCr) return false;

  // RGB dominance check to exclude orange/yellow cartoons & pure red objects
  const rgDiff = r - g;
  if (rgDiff < 12) return false;
  if (b > g + 18) return false;
  return true;
}

/**
 * Fast, pure-JS spatial skin-region analyzer (~5–15ms on a 160x160 RGB frame).
 * Calibrated conservatively to catch explicit large-area nudity while avoiding false positives
 * on SFW portraits, anime art, warm UI cards, sand, or wooden backgrounds.
 */
export function analyzeRawRgbForNsfw(
  rgb: Uint8Array,
  width: number,
  height: number
): NsfwScreeningResult {
  const totalPixels = width * height;
  if (totalPixels < 256 || rgb.length < totalPixels * 3) {
    return { blocked: false, engine: 'skip-tiny' };
  }

  const mask = new Uint8Array(totalPixels);
  let skinCount = 0;
  let centerTotal = 0;
  let centerSkin = 0;
  let sumLuma = 0;
  let sumLumaSq = 0;

  const cxMin = Math.floor(width * 0.18);
  const cxMax = Math.ceil(width * 0.82);
  const cyMin = Math.floor(height * 0.18);
  const cyMax = Math.ceil(height * 0.82);

  for (let y = 0; y < height; y += 1) {
    const inCenterY = y >= cyMin && y < cyMax;
    for (let x = 0; x < width; x += 1) {
      const idx = y * width + x;
      const off = idx * 3;
      const r = rgb[off];
      const g = rgb[off + 1];
      const b = rgb[off + 2];
      const inCenter = inCenterY && x >= cxMin && x < cxMax;
      if (inCenter) centerTotal += 1;

      if (isSkinToneRgb(r, g, b)) {
        mask[idx] = 1;
        skinCount += 1;
        if (inCenter) centerSkin += 1;
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        sumLuma += luma;
        sumLumaSq += luma * luma;
      }
    }
  }

  const overallSkinRatio = skinCount / totalPixels;
  const centerSkinRatio = centerTotal > 0 ? centerSkin / centerTotal : 0;
  const meanLuma = skinCount > 0 ? sumLuma / skinCount : 0;
  const skinColorVariance =
    skinCount > 0 ? Math.max(0, sumLumaSq / skinCount - meanLuma * meanLuma) : 0;

  // Quick exit when skin coverage is clearly below explicit-nudity threshold
  if (overallSkinRatio < 0.44 || centerSkinRatio < 0.56) {
    return {
      blocked: false,
      engine: 'heuristic',
      metrics: {
        overallSkinRatio,
        centerSkinRatio,
        largestSkinComponentRatio: 0,
        skinColorVariance,
      },
    };
  }

  // BFS largest connected skin region (explicit nudity forms a large contiguous central mass,
  // whereas scattered skin/sand/autumn leaves fragment into many small components)
  const visited = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  let largestComp = 0;

  for (let i = 0; i < totalPixels; i += 1) {
    if (mask[i] === 0 || visited[i] === 1) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    visited[i] = 1;
    let compSize = 0;
    while (head < tail) {
      const cur = queue[head++];
      compSize += 1;
      const x = cur % width;
      const y = (cur - x) / width;
      if (x + 1 < width) {
        const n = cur + 1;
        if (mask[n] === 1 && visited[n] === 0) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
      if (x > 0) {
        const n = cur - 1;
        if (mask[n] === 1 && visited[n] === 0) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
      if (y + 1 < height) {
        const n = cur + width;
        if (mask[n] === 1 && visited[n] === 0) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
      if (y > 0) {
        const n = cur - width;
        if (mask[n] === 1 && visited[n] === 0) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
    }
    if (compSize > largestComp) largestComp = compSize;
  }

  const largestSkinComponentRatio = largestComp / totalPixels;

  // Real skin shading has organic tonal variance (> 18) unlike flat solid peach/beige rectangles (~0)
  const hasOrganicSkinShading = skinColorVariance >= 18 && skinColorVariance <= 2600;
  const blocked =
    hasOrganicSkinShading &&
    overallSkinRatio >= 0.48 &&
    centerSkinRatio >= 0.62 &&
    largestSkinComponentRatio >= 0.38;

  return {
    blocked,
    engine: 'heuristic',
    category: blocked ? 'nudity_suspected' : 'safe',
    confidence: blocked ? Math.min(0.95, Number(centerSkinRatio.toFixed(2))) : 0,
    reason: blocked ? NSFW_BLOCKED_MESSAGE : undefined,
    metrics: {
      overallSkinRatio,
      centerSkinRatio,
      largestSkinComponentRatio,
      skinColorVariance,
    },
  };
}

let cachedGeminiClient: GoogleGenAI | null = null;
let cachedGeminiKey = '';

function getGeminiNsfwClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  if (cachedGeminiClient && cachedGeminiKey === apiKey) {
    return cachedGeminiClient;
  }
  cachedGeminiKey = apiKey;
  cachedGeminiClient = new GoogleGenAI({ apiKey });
  return cachedGeminiClient;
}

async function screenWithGeminiVision(
  jpegBuffer: Buffer
): Promise<NsfwScreeningResult | null> {
  const ai = getGeminiNsfwClient();
  if (!ai) return null;

  const model = (process.env.ANVA_NSFW_GEMINI_MODEL || 'gemini-2.5-flash').trim();
  const timeoutMs = 3500;

  const work = (async (): Promise<NsfwScreeningResult | null> => {
    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: 'image/jpeg',
                data: jpegBuffer.toString('base64'),
              },
            },
            {
              text:
                'Classify whether this image contains explicit 18+ NSFW content (explicit nudity, genitals, pornography, hentai/ecchi explicit sexual acts, or extreme gore). ' +
                'Normal anime art, portraits, swimsuits without nudity, drawings, memes, and screenshots are SAFE. ' +
                'Respond ONLY with JSON: {"nsfw": boolean, "category": "safe"|"nudity"|"hentai"|"sexual"|"gore", "confidence": number between 0 and 1}.',
            },
          ],
        },
      ],
      config: {
        responseMimeType: 'application/json',
        temperature: 0,
      },
    });
    const text = (response.text || '').trim();
    if (!text) return null;
    const parsed = JSON.parse(text) as {
      nsfw?: unknown;
      category?: unknown;
      confidence?: unknown;
    };
    const isNsfw = parsed.nsfw === true;
    const confidence =
      typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
        ? parsed.confidence
        : isNsfw
        ? 0.85
        : 0.1;
    const category = typeof parsed.category === 'string' ? parsed.category : 'safe';
    const blocked = isNsfw && confidence >= 0.72;
    return {
      blocked,
      engine: 'gemini',
      category,
      confidence,
      reason: blocked ? NSFW_BLOCKED_MESSAGE : undefined,
    };
  })();

  try {
    return await Promise.race([
      work,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
  } catch {
    return null;
  }
}

/**
 * Dual-layer automatic NSFW/18+ image filter:
 * 1. If `GEMINI_API_KEY` is configured, classifies via Gemini Flash Vision (accurate on both
 *    real photos and anime/hentai drawings with near-zero false positives).
 * 2. Always falls back to ultra-fast local `sharp` RGB spatial skin-mass analysis (~15-35ms).
 */
export async function screenImageBufferForNsfw(
  imageBytes: Uint8Array,
  _mimeType?: string
): Promise<NsfwScreeningResult> {
  if ((process.env.ANVA_NSFW_FILTER || 'on').trim().toLowerCase() === 'off') {
    return { blocked: false, engine: 'disabled' };
  }
  if (!imageBytes || imageBytes.byteLength < 256) {
    return { blocked: false, engine: 'skip-tiny' };
  }

  try {
    const buf = Buffer.from(imageBytes.buffer, imageBytes.byteOffset, imageBytes.byteLength);

    // Layer 1: Optional fast AI Vision check (if GEMINI_API_KEY is present)
    if ((process.env.GEMINI_API_KEY || '').trim().length > 0) {
      const thumbJpeg = await sharp(buf, { animated: false })
        .resize(384, 384, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 72 })
        .toBuffer();
      const aiResult = await screenWithGeminiVision(thumbJpeg);
      if (aiResult) {
        return aiResult;
      }
    }

    // Layer 2: Instant local sharp RGB spatial analyzer (~15-35ms, zero external API)
    const { data, info } = await sharp(buf, { animated: false })
      .resize(160, 160, { fit: 'inside', withoutEnlargement: true })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    if (info.width < 32 || info.height < 32 || info.channels < 3) {
      return { blocked: false, engine: 'skip-tiny' };
    }
    return analyzeRawRgbForNsfw(
      new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
      info.width,
      info.height
    );
  } catch {
    // Fail-open on corrupt/unreadable non-standard buffers so valid exotic uploads aren't broken
    return { blocked: false, engine: 'skip-tiny' };
  }
}
