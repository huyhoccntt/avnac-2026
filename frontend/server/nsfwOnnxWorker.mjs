import fs from 'node:fs';
import { parentPort } from 'node:worker_threads';
import * as ort from 'onnxruntime-web';

// Leave ort.env.wasm.numThreads at its runtime-tuned default (SIMD enabled) for ~2.5x faster EVA-02 inference.
ort.env.wasm.simd = true;

const MARQO_SIZE = 384;
const MARQO_MEAN = [0.5, 0.5, 0.5];
const MARQO_STD = [0.5, 0.5, 0.5];

const FREEPIK_SIZE = 448;
const FREEPIK_MEAN = [0.48145466, 0.4578275, 0.40821073];
const FREEPIK_STD = [0.26862954, 0.26130258, 0.27577711];

/** @type {Map<string, Promise<ort.InferenceSession>>} */
const sessionCache = new Map();

function getSession(modelPath) {
  let promise = sessionCache.get(modelPath);
  if (!promise) {
    promise = ort.InferenceSession.create(modelPath, {
      executionProviders: ['wasm'],
    }).catch((err) => {
      sessionCache.delete(modelPath);
      throw err;
    });
    sessionCache.set(modelPath, promise);
  }
  return promise;
}

function softmax(logits) {
  let max = -Infinity;
  for (let i = 0; i < logits.length; i += 1) {
    if (logits[i] > max) max = logits[i];
  }
  const exps = new Float64Array(logits.length);
  let sum = 0;
  for (let i = 0; i < logits.length; i += 1) {
    const e = Math.exp(logits[i] - max);
    exps[i] = e;
    sum += e;
  }
  const probs = new Array(logits.length);
  for (let i = 0; i < logits.length; i += 1) {
    probs[i] = sum > 0 ? exps[i] / sum : 0;
  }
  return probs;
}

function rgbToNchwTensor(rgbBytes, size, mean, std) {
  const plane = size * size;
  const float = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i += 1) {
    const off = i * 3;
    float[i] = (rgbBytes[off] / 255 - mean[0]) / std[0];
    float[plane + i] = (rgbBytes[off + 1] / 255 - mean[1]) / std[1];
    float[2 * plane + i] = (rgbBytes[off + 2] / 255 - mean[2]) / std[2];
  }
  return new ort.Tensor('float32', float, [1, 3, size, size]);
}

async function runClassification(msg) {
  const { marqoPath, freepikPath, marqoRgb, freepikRgb, isLowSaturation } = msg;
  const hasMarqo = typeof marqoPath === 'string' && marqoPath.length > 0 && fs.existsSync(marqoPath);
  const hasFreepik =
    typeof freepikPath === 'string' && freepikPath.length > 0 && fs.existsSync(freepikPath);

  if (!hasMarqo && !hasFreepik) {
    return { ok: false, reason: 'no_models_available' };
  }

  let marqoNsfw = null;

  // Stage 1: Fast ViT-Tiny gate (~200ms). Passes clearly safe images immediately.
  if (hasMarqo && marqoRgb && marqoRgb.byteLength === MARQO_SIZE * MARQO_SIZE * 3) {
    const sess = await getSession(marqoPath);
    const tensor = rgbToNchwTensor(marqoRgb, MARQO_SIZE, MARQO_MEAN, MARQO_STD);
    const out = await sess.run({ [sess.inputNames[0]]: tensor });
    const logits = out[sess.outputNames[0]].data;
    const probs = softmax(logits);
    // Marqo label_names: ["NSFW", "SFW"]
    marqoNsfw = Number(probs[0].toFixed(4));

    // Low-saturation / B&W manga uses a tighter fast-pass threshold so subtle manga NSFW is verified by EVA-02
    const fastPassThreshold = isLowSaturation ? 0.24 : 0.35;
    if (marqoNsfw < fastPassThreshold) {
      return {
        ok: true,
        blocked: false,
        engine: 'onnx-marqo',
        category: 'safe',
        confidence: Number((1 - marqoNsfw).toFixed(3)),
        scores: { marqoNsfw },
      };
    }
  }

  // Stage 2: Precision EVA-02 verifier (catches B&W manga, multi-panel hentai, and real photos;
  // eliminates false positives on cute anime/chibi art).
  if (hasFreepik && freepikRgb && freepikRgb.byteLength === FREEPIK_SIZE * FREEPIK_SIZE * 3) {
    const sess = await getSession(freepikPath);
    const tensor = rgbToNchwTensor(freepikRgb, FREEPIK_SIZE, FREEPIK_MEAN, FREEPIK_STD);
    const out = await sess.run({ [sess.inputNames[0]]: tensor });
    const logits = out[sess.outputNames[0]].data;
    const probs = softmax(logits);
    // Freepik EVA-02 labels: ["neutral", "low", "medium", "high"]
    const neutral = Number(probs[0].toFixed(4));
    const low = Number(probs[1].toFixed(4));
    const medium = Number(probs[2].toFixed(4));
    const high = Number(probs[3].toFixed(4));
    const explicitScore = Number((medium + high).toFixed(4));
    const blocked = explicitScore >= 0.45 || high >= 0.25;

    return {
      ok: true,
      blocked,
      engine: 'onnx-eva02',
      category: blocked ? (high >= 0.25 ? 'explicit_nsfw' : 'nsfw_adult') : 'safe',
      confidence: Number((blocked ? Math.max(explicitScore, high) : neutral).toFixed(3)),
      scores: { marqoNsfw, neutral, low, medium, high },
    };
  }

  // If Freepik verifier is not yet on disk, fail-through gracefully to heuristic fallback
  return { ok: false, reason: 'verifier_unavailable', scores: { marqoNsfw } };
}

if (parentPort) {
  parentPort.on('message', async (msg) => {
    if (!msg || typeof msg !== 'object') return;
    const id = msg.id;
    try {
      if (msg.type === 'warmup') {
        if (msg.marqoPath && fs.existsSync(msg.marqoPath)) {
          await getSession(msg.marqoPath);
        }
        parentPort.postMessage({ id, ok: true });
        return;
      }
      if (msg.type === 'classify') {
        const result = await runClassification(msg);
        parentPort.postMessage({ id, ...result });
        return;
      }
      parentPort.postMessage({ id, ok: false, reason: 'unknown_message' });
    } catch (err) {
      parentPort.postMessage({
        id,
        ok: false,
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  });
}
