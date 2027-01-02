import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Worker } from 'node:worker_threads';
import sharp from 'sharp';
import { GoogleGenAI, HarmBlockThreshold, HarmCategory } from '@google/genai';

export interface NsfwScreeningResult {
  blocked: boolean;
  engine: 'disabled' | 'skip-tiny' | 'gemini' | 'onnx-marqo' | 'onnx-eva02' | 'heuristic';
  reason?: string;
  category?: string;
  confidence?: number;
  scores?: {
    marqoNsfw?: number | null;
    neutral?: number;
    low?: number;
    medium?: number;
    high?: number;
  };
  metrics?: {
    overallSkinRatio: number;
    centerSkinRatio: number;
    largestSkinComponentRatio: number;
    skinColorVariance: number;
  };
}

export const NSFW_BLOCKED_MESSAGE =
  'Ảnh bị từ chối bởi bộ lọc an toàn tự động (phát hiện nội dung 18+ / NSFW).';

const MARQO_INPUT_SIZE = 384;
const FREEPIK_INPUT_SIZE = 448;

interface OnnxModelSpec {
  filename: string;
  url: string;
  minBytes: number;
}

const ONNX_MODELS: { marqo: OnnxModelSpec; freepik: OnnxModelSpec } = {
  marqo: {
    filename: 'marqo-nsfw-384.onnx',
    url: 'https://huggingface.co/KanariKanaru/nsfw-image-detection-384-onnx/resolve/main/model.onnx',
    minBytes: 15 * 1024 * 1024,
  },
  freepik: {
    filename: 'freepik-eva02-q4f16.onnx',
    url: 'https://huggingface.co/sitatech/freepik_nsfw_detector_onnx/resolve/main/onnx/model_q4f16.onnx',
    minBytes: 40 * 1024 * 1024,
  },
};

function getNsfwModelDir(): string {
  const override = (process.env.ANVA_NSFW_MODEL_DIR || '').trim();
  if (override) return path.resolve(override);
  return path.resolve(process.cwd(), 'data', 'models', 'nsfw');
}

function isLocalMlEnabled(): boolean {
  return (process.env.ANVA_NSFW_ML || 'on').trim().toLowerCase() !== 'off';
}

function resolveValidModelPath(spec: OnnxModelSpec): string | null {
  try {
    const filePath = path.join(getNsfwModelDir(), spec.filename);
    const stat = fs.statSync(filePath);
    if (stat.isFile() && stat.size >= spec.minBytes) {
      return filePath;
    }
  } catch {
    // Model not cached yet
  }
  return null;
}

let modelDownloadPromise: Promise<void> | null = null;

async function downloadModelFile(spec: OnnxModelSpec): Promise<boolean> {
  if (resolveValidModelPath(spec)) return true;
  const dir = getNsfwModelDir();
  fs.mkdirSync(dir, { recursive: true });
  const targetPath = path.join(dir, spec.filename);
  const tmpPath = `${targetPath}.${process.pid}.tmp`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 180_000);
    try {
      const res = await fetch(spec.url, {
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'User-Agent': 'AnvaWorld-SafetyFilter/1.0' },
      });
      if (!res.ok || !res.body) {
        throw new Error(`HTTP ${res.status}`);
      }
      const ws = fs.createWriteStream(tmpPath);
      await pipeline(Readable.fromWeb(res.body as never), ws);
    } finally {
      clearTimeout(timer);
    }
    const stat = fs.statSync(tmpPath);
    if (stat.size < spec.minBytes) {
      throw new Error(`Incomplete download (${stat.size} bytes)`);
    }
    fs.renameSync(tmpPath, targetPath);
    console.log(`[nsfw] Cached local ONNX model: ${spec.filename} (${Math.round(stat.size / 1024 / 1024)} MB)`);
    return true;
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    console.warn(
      `[nsfw] Failed to cache ${spec.filename}:`,
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

/**
 * Non-blocking startup warmup: ensures local ONNX NSFW models are cached under `data/models/nsfw/`
 * so the server catches anime/manga/hentai and real-world NSFW completely offline without any API key.
 */
export function warmupNsfwModels(): Promise<void> {
  if (
    (process.env.ANVA_NSFW_FILTER || 'on').trim().toLowerCase() === 'off' ||
    !isLocalMlEnabled()
  ) {
    return Promise.resolve();
  }
  if (modelDownloadPromise) return modelDownloadPromise;

  modelDownloadPromise = (async () => {
    const hasMarqo = Boolean(resolveValidModelPath(ONNX_MODELS.marqo));
    const hasFreepik = Boolean(resolveValidModelPath(ONNX_MODELS.freepik));
    if (hasMarqo && hasFreepik) {
      return;
    }
    console.log('[nsfw] Initializing offline ONNX NSFW models in background...');
    await downloadModelFile(ONNX_MODELS.marqo);
    await downloadModelFile(ONNX_MODELS.freepik);
  })().finally(() => {
    // Allow retry later if a transient network error prevented caching
    if (!resolveValidModelPath(ONNX_MODELS.marqo) || !resolveValidModelPath(ONNX_MODELS.freepik)) {
      modelDownloadPromise = null;
    }
  });

  return modelDownloadPromise;
}

// ---------- Dedicated Worker Thread Manager for Non-Blocking ONNX Inference ----------

interface PendingWorkerJob {
  resolve: (value: WorkerClassifyReply) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface WorkerClassifyReply {
  ok: boolean;
  blocked?: boolean;
  engine?: 'onnx-marqo' | 'onnx-eva02';
  category?: string;
  confidence?: number;
  scores?: NsfwScreeningResult['scores'];
  reason?: string;
}

let onnxWorker: Worker | null = null;
let workerJobCounter = 0;
const pendingWorkerJobs = new Map<number, PendingWorkerJob>();
let workerQueue: Promise<void> = Promise.resolve();

function getOrSpawnOnnxWorker(): Worker {
  if (onnxWorker) return onnxWorker;
  const workerUrl = new URL('./nsfwOnnxWorker.mjs', import.meta.url);
  const w = new Worker(workerUrl);
  w.unref();

  w.on('message', (msg: { id?: number } & WorkerClassifyReply) => {
    if (!msg || typeof msg.id !== 'number') return;
    const job = pendingWorkerJobs.get(msg.id);
    if (!job) return;
    pendingWorkerJobs.delete(msg.id);
    clearTimeout(job.timer);
    if (pendingWorkerJobs.size === 0 && onnxWorker === w) {
      w.unref();
    }
    job.resolve(msg);
  });

  const handleWorkerDown = (reason: string) => {
    if (onnxWorker === w) onnxWorker = null;
    for (const [id, job] of pendingWorkerJobs.entries()) {
      clearTimeout(job.timer);
      job.reject(new Error(reason));
      pendingWorkerJobs.delete(id);
    }
  };

  w.on('error', (err) => {
    console.warn('[nsfw] ONNX worker error:', err instanceof Error ? err.message : String(err));
    handleWorkerDown('worker_error');
  });

  w.on('exit', (code) => {
    if (code !== 0) {
      handleWorkerDown(`worker_exit_${code}`);
    } else if (onnxWorker === w) {
      onnxWorker = null;
    }
  });

  onnxWorker = w;
  return w;
}

export async function disposeNsfwWorker(): Promise<void> {
  const w = onnxWorker;
  onnxWorker = null;
  for (const [id, job] of pendingWorkerJobs.entries()) {
    clearTimeout(job.timer);
    job.reject(new Error('worker_disposed'));
    pendingWorkerJobs.delete(id);
  }
  if (w) {
    try {
      await w.terminate();
    } catch {
      // ignore termination error
    }
  }
}

function detectLowSaturationRgb(rgb: Uint8Array): boolean {
  // Sample stride 12 pixels (~12k samples on 384x384) to detect B&W / monochrome manga pages quickly
  let chromaSum = 0;
  let samples = 0;
  for (let i = 0; i + 2 < rgb.length; i += 36) {
    const r = rgb[i];
    const g = rgb[i + 1];
    const b = rgb[i + 2];
    const max = r >= g ? (r >= b ? r : b) : g >= b ? g : b;
    const min = r <= g ? (r <= b ? r : b) : g <= b ? g : b;
    chromaSum += max - min;
    samples += 1;
  }
  const avgChroma = samples > 0 ? chromaSum / samples : 255;
  return avgChroma < 16;
}

async function screenWithLocalOnnx(buf: Buffer): Promise<NsfwScreeningResult | null> {
  if (!isLocalMlEnabled()) return null;

  const marqoPath = resolveValidModelPath(ONNX_MODELS.marqo);
  const freepikPath = resolveValidModelPath(ONNX_MODELS.freepik);
  if (!marqoPath && !freepikPath) {
    // Trigger background download if not already running; fail-through to heuristic while warming up
    void warmupNsfwModels();
    return null;
  }

  // Decode & prepare compact raw RGB tensors in parallel using native libvips (sharp)
  const [marqoRaw, freepikRaw] = await Promise.all([
    marqoPath
      ? sharp(buf, { animated: false })
          .flatten({ background: { r: 255, g: 255, b: 255 } })
          .resize(MARQO_INPUT_SIZE, MARQO_INPUT_SIZE, { fit: 'fill' })
          .removeAlpha()
          .raw()
          .toBuffer()
      : Promise.resolve(null),
    freepikPath
      ? sharp(buf, { animated: false })
          .flatten({ background: { r: 255, g: 255, b: 255 } })
          .resize(FREEPIK_INPUT_SIZE, FREEPIK_INPUT_SIZE, { fit: 'fill' })
          .removeAlpha()
          .raw()
          .toBuffer()
      : Promise.resolve(null),
  ]);

  const marqoRgb = marqoRaw
    ? new Uint8Array(marqoRaw.buffer, marqoRaw.byteOffset, marqoRaw.byteLength)
    : null;
  const freepikRgb = freepikRaw
    ? new Uint8Array(freepikRaw.buffer, freepikRaw.byteOffset, freepikRaw.byteLength)
    : null;
  const sampleRgb = marqoRgb ?? freepikRgb;
  const isLowSaturation = sampleRgb ? detectLowSaturationRgb(sampleRgb) : false;

  // Serialize calls into the single worker thread so memory stays bounded under burst uploads
  const runJob = (): Promise<WorkerClassifyReply> =>
    new Promise<WorkerClassifyReply>((resolve, reject) => {
      const worker = getOrSpawnOnnxWorker();
      worker.ref();
      const id = ++workerJobCounter;
      const timeoutMs = Number(process.env.ANVA_NSFW_ONNX_TIMEOUT_MS) || 25_000;
      const timer = setTimeout(() => {
        pendingWorkerJobs.delete(id);
        if (pendingWorkerJobs.size === 0 && onnxWorker === worker) {
          worker.unref();
        }
        reject(new Error('onnx_worker_timeout'));
      }, timeoutMs);

      pendingWorkerJobs.set(id, { resolve, reject, timer });
      worker.postMessage({
        id,
        type: 'classify',
        marqoPath,
        freepikPath,
        marqoRgb,
        freepikRgb,
        isLowSaturation,
      });
    });

  let reply: WorkerClassifyReply | null = null;
  const task = workerQueue.then(runJob, runJob);
  workerQueue = task.then(
    () => undefined,
    () => undefined
  );
  try {
    reply = await task;
  } catch (err) {
    console.warn('[nsfw] Local ONNX screening skipped:', err instanceof Error ? err.message : String(err));
    return null;
  }

  if (!reply || !reply.ok || !reply.engine) {
    return null;
  }

  const blocked = Boolean(reply.blocked);
  return {
    blocked,
    engine: reply.engine,
    category: reply.category || (blocked ? 'nsfw_adult' : 'safe'),
    confidence: reply.confidence,
    reason: blocked ? NSFW_BLOCKED_MESSAGE : undefined,
    scores: reply.scores,
  };
}

// ---------- Layer 3: Fast Pure-JS Spatial Skin Heuristic Fallback ----------

/**
 * Classifies whether an RGB pixel falls inside human skin chromaticity ranges
 * using combined YCbCr + RGB rules (robust across light, medium, and dark skin tones
 * while rejecting saturated yellows, reds, grays, and near-white backgrounds).
 */
export function isSkinToneRgb(r: number, g: number, b: number): boolean {
  if (r < 45 || g < 20 || b < 15) return false;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  if (delta < 14 || (r > 240 && g > 235 && b > 225)) return false;
  if (!(r > g && r > b)) return false;

  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  const inYCbCr = cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173;
  if (!inYCbCr) return false;

  const rgDiff = r - g;
  if (rgDiff < 12) return false;
  if (b > g + 18) return false;
  return true;
}

/**
 * Fast, pure-JS spatial skin-region analyzer (~5–15ms on a 160x160 RGB frame).
 * Used as Layer 3 fallback when neither Gemini Vision nor local ONNX models are available.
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

// ---------- Layer 1: Optional Gemini Vision Classifier (with Safety-Block Handling) ----------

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

interface GeminiSafetyRatingLike {
  category?: string;
  probability?: string;
  blocked?: boolean;
}

interface GeminiResponseLike {
  text?: string;
  promptFeedback?: {
    blockReason?: string;
    safetyRatings?: GeminiSafetyRatingLike[];
  };
  candidates?: Array<{
    finishReason?: string;
    safetyRatings?: GeminiSafetyRatingLike[];
  }>;
}

const SAFETY_BLOCK_REASONS = new Set([
  'SAFETY',
  'IMAGE_SAFETY',
  'PROHIBITED_CONTENT',
  'SEXUALLY_EXPLICIT',
  'BLOCKLIST',
]);

function hasExplicitSexualSafetyFlag(ratings?: GeminiSafetyRatingLike[]): boolean {
  if (!Array.isArray(ratings)) return false;
  return ratings.some((r) => {
    const cat = String(r?.category || '').toUpperCase();
    const prob = String(r?.probability || '').toUpperCase();
    const isSexualCat = cat.includes('SEXUALLY_EXPLICIT');
    if (!isSexualCat) return false;
    return Boolean(r?.blocked) || prob === 'MEDIUM' || prob === 'HIGH';
  });
}

/**
 * Evaluates a Gemini Vision moderation response, ensuring safety-filtered / refused
 * responses on explicit NSFW images are NEVER treated as safe fall-throughs.
 */
export function evaluateGeminiModerationResponse(
  response: GeminiResponseLike | null | undefined
): NsfwScreeningResult | null {
  if (!response) return null;

  const promptBlock = String(response.promptFeedback?.blockReason || '').toUpperCase();
  if (
    SAFETY_BLOCK_REASONS.has(promptBlock) ||
    hasExplicitSexualSafetyFlag(response.promptFeedback?.safetyRatings)
  ) {
    return {
      blocked: true,
      engine: 'gemini',
      category: 'sexually_explicit',
      confidence: 0.95,
      reason: NSFW_BLOCKED_MESSAGE,
    };
  }

  const firstCandidate = response.candidates?.[0];
  const finishReason = String(firstCandidate?.finishReason || '').toUpperCase();
  if (
    SAFETY_BLOCK_REASONS.has(finishReason) ||
    hasExplicitSexualSafetyFlag(firstCandidate?.safetyRatings)
  ) {
    return {
      blocked: true,
      engine: 'gemini',
      category: 'sexually_explicit',
      confidence: 0.95,
      reason: NSFW_BLOCKED_MESSAGE,
    };
  }

  const text = (response.text || '').trim();
  if (!text) return null;

  let parsed: { nsfw?: unknown; category?: unknown; confidence?: unknown };
  try {
    parsed = JSON.parse(text) as {
      nsfw?: unknown;
      category?: unknown;
      confidence?: unknown;
    };
  } catch {
    return null;
  }

  const isNsfw = parsed.nsfw === true;
  const confidence =
    typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
      ? parsed.confidence
      : isNsfw
      ? 0.85
      : 0.1;
  const category = typeof parsed.category === 'string' ? parsed.category : 'safe';
  const blocked = isNsfw && confidence >= 0.65;
  return {
    blocked,
    engine: 'gemini',
    category,
    confidence,
    reason: blocked ? NSFW_BLOCKED_MESSAGE : undefined,
  };
}

async function screenWithGeminiVision(
  jpegBuffer: Buffer
): Promise<NsfwScreeningResult | null> {
  const ai = getGeminiNsfwClient();
  if (!ai) return null;

  const model = (process.env.ANVA_NSFW_GEMINI_MODEL || 'gemini-2.5-flash').trim();
  const timeoutMs = 4500;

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
                'Classify whether this image contains 18+ NSFW / sexually explicit content in ANY medium — including real photos, color anime/hentai panels, black-and-white manga/doujinshi pages, exposed breasts/nipples/genitals, sexual acts, or extreme gore. ' +
                'Normal SFW anime characters, chibi sprites, portraits, clothed sketches, memes, and UI screenshots are SAFE. ' +
                'Respond ONLY with JSON: {"nsfw": boolean, "category": "safe"|"nudity"|"hentai"|"sexual"|"gore", "confidence": number between 0 and 1}.',
            },
          ],
        },
      ],
      config: {
        responseMimeType: 'application/json',
        temperature: 0,
        safetySettings: [
          {
            category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
            threshold: HarmBlockThreshold.BLOCK_NONE,
          },
          {
            category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
            threshold: HarmBlockThreshold.BLOCK_NONE,
          },
          {
            category: HarmCategory.HARM_CATEGORY_HARASSMENT,
            threshold: HarmBlockThreshold.BLOCK_NONE,
          },
          {
            category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
            threshold: HarmBlockThreshold.BLOCK_NONE,
          },
        ],
      },
    });
    return evaluateGeminiModerationResponse(response as GeminiResponseLike);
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

// ---------- In-Memory SHA-256 LRU Cache for Repeat Uploads ----------

const RESULT_CACHE_MAX = 256;
const resultCache = new Map<string, NsfwScreeningResult>();

function rememberScreeningResult(hash: string, result: NsfwScreeningResult): void {
  if (resultCache.has(hash)) {
    resultCache.delete(hash);
  }
  resultCache.set(hash, result);
  if (resultCache.size > RESULT_CACHE_MAX) {
    const oldest = resultCache.keys().next().value;
    if (oldest) resultCache.delete(oldest);
  }
}

/**
 * Three-layer automatic NSFW/18+ image filter:
 * 1. Optional Gemini Vision (if `GEMINI_API_KEY` is configured), with safety-block handling.
 * 2. Offline local ONNX neural cascade in a dedicated worker thread (ZERO API key required):
 *    Marqo ViT-Tiny 384 fast gate (~200ms) -> Freepik EVA-02 448 precision verifier (catches
 *    B&W manga NSFW, color multi-panel hentai, and real photos while keeping SFW anime/chibi safe).
 * 3. Instant local `sharp` RGB spatial skin-mass fallback when ML models are unavailable.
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

  const hash = crypto.createHash('sha256').update(imageBytes).digest('hex');
  const cached = resultCache.get(hash);
  if (cached) {
    return cached;
  }

  try {
    const buf = Buffer.from(imageBytes.buffer, imageBytes.byteOffset, imageBytes.byteLength);

    // Layer 1: Optional fast AI Vision check (if GEMINI_API_KEY is present)
    if ((process.env.GEMINI_API_KEY || '').trim().length > 0) {
      const thumbJpeg = await sharp(buf, { animated: false })
        .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 78 })
        .toBuffer();
      const aiResult = await screenWithGeminiVision(thumbJpeg);
      if (aiResult) {
        rememberScreeningResult(hash, aiResult);
        return aiResult;
      }
    }

    // Layer 2: Offline local ONNX neural cascade (Marqo-384 + Freepik EVA-02 in worker thread)
    const onnxResult = await screenWithLocalOnnx(buf);
    if (onnxResult) {
      rememberScreeningResult(hash, onnxResult);
      return onnxResult;
    }

    // Layer 3: Instant local sharp RGB spatial analyzer fallback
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
