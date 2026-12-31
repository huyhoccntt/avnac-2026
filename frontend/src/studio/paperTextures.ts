/**
 * Procedural seamless tileable paper heightfield generator for all 39 Anva Pro Studio
 * paper presets (Watercolor Hot/Cold Press/Rough/Torchon, Drawing/Bristol, Washi,
 * Newsprint, Canvas, Linen, Sanded, Wood, Concrete, Gesso, Laid, Crackle, etc.).
 * Used both as canvas paper grain overlay AND for physical dry/wet brush contact tooth.
 */

export interface PaperHeightfield {
  id: string;
  size: number;
  /** Height values 0..1 (1 = raised paper tooth peak, 0 = valley) */
  heights: Float32Array;
}

const TILE_SIZE = 128;
const heightfieldCache = new Map<string, PaperHeightfield>();
const patternCanvasCache = new Map<string, HTMLCanvasElement>();

function hash2d(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function periodicValueNoise(x: number, y: number, period: number, seed: number): number {
  const px = ((x % period) + period) % period;
  const py = ((y % period) + period) % period;
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  const fx = px - ix;
  const fy = py - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const ix1 = (ix + 1) % period;
  const iy1 = (iy + 1) % period;
  const a = hash2d(ix, iy, seed);
  const b = hash2d(ix1, iy, seed);
  const c = hash2d(ix, iy1, seed);
  const d = hash2d(ix1, iy1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbmTileable(
  u: number,
  v: number,
  baseFreq: number,
  octaves: number,
  seed: number,
  anisoX = 1,
  anisoY = 1
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let o = 0; o < octaves; o += 1) {
    const px = Math.max(2, Math.round(freq * anisoX));
    const py = Math.max(2, Math.round(freq * anisoY));
    sum += amp * periodicValueNoise(u * px, v * py, Math.max(px, py), seed + o * 37);
    norm += amp;
    amp *= 0.52;
    freq *= 2;
  }
  return norm > 0 ? sum / norm : 0.5;
}

function seedFromId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getPaperHeightfield(paperId: string): PaperHeightfield {
  const id = (paperId || 'none').toLowerCase().replace(/-/g, '_');
  const existing = heightfieldCache.get(id);
  if (existing) return existing;

  const heights = new Float32Array(TILE_SIZE * TILE_SIZE);
  const seed = seedFromId(id);

  if (id === 'none' || id === 'smooth') {
    heights.fill(0.5);
    const out = { id, size: TILE_SIZE, heights };
    heightfieldCache.set(id, out);
    return out;
  }

  for (let y = 0; y < TILE_SIZE; y += 1) {
    const v = y / TILE_SIZE;
    for (let x = 0; x < TILE_SIZE; x += 1) {
      const u = x / TILE_SIZE;
      let val = 0.5;

      if (id.includes('canvas') || id.includes('linen') || id.includes('fabric') || id.includes('burlap') || id.includes('woven') || id.includes('cloth')) {
        // Woven warp + weft thread relief
        const pitch = id.includes('fine') ? 22 : id.includes('coarse') || id.includes('burlap') ? 10 : 16;
        const warp = Math.sin(u * Math.PI * 2 * pitch) * 0.5 + 0.5;
        const weft = Math.sin(v * Math.PI * 2 * pitch) * 0.5 + 0.5;
        const checker = (Math.floor(u * pitch) + Math.floor(v * pitch)) & 1;
        const weave = checker ? warp * 0.72 + weft * 0.28 : weft * 0.72 + warp * 0.28;
        const micro = fbmTileable(u, v, 16, 3, seed);
        val = weave * 0.68 + micro * 0.32;
      } else if (id.includes('laid') || id.includes('ribbed') || id.includes('corrugated')) {
        const lines = Math.sin(v * Math.PI * 2 * 24) * 0.5 + 0.5;
        const chain = Math.pow(Math.abs(Math.sin(u * Math.PI * 2 * 3)), 18);
        const fiber = fbmTileable(u, v, 12, 3, seed);
        val = lines * 0.52 + fiber * 0.36 + (1 - chain) * 0.12;
      } else if (id.includes('wood') || id.includes('bark')) {
        const warp = fbmTileable(u, v, 4, 3, seed) * 0.18;
        const grain = Math.sin((u + warp) * Math.PI * 2 * 9) * 0.5 + 0.5;
        const fine = fbmTileable(u, v, 16, 3, seed + 19, 1, 0.3);
        val = grain * 0.62 + fine * 0.38;
      } else if (id.includes('honeycomb') || id.includes('quilt') || id.includes('grid')) {
        const gx = Math.abs(((u * 12) % 1) - 0.5) * 2;
        const gy = Math.abs(((v * 12) % 1) - 0.5) * 2;
        const cell = id.includes('grid')
          ? gx > 0.92 || gy > 0.92
            ? 0.15
            : 0.75
          : Math.min(1, Math.hypot(gx, gy));
        val = cell * 0.7 + fbmTileable(u, v, 16, 2, seed) * 0.3;
      } else if (id.includes('washi') || id.includes('handmade') || id.includes('mulberry') || id.includes('rice') || id.includes('papyrus')) {
        // Long organic crossing cellulose fibers
        const f1 = fbmTileable(u, v, 6, 4, seed, 3, 1);
        const f2 = fbmTileable(u, v, 6, 4, seed + 71, 1, 3);
        const base = fbmTileable(u, v, 10, 3, seed + 131);
        val = Math.max(f1, f2) * 0.58 + base * 0.42;
      } else if (id.includes('sanded') || id.includes('pastel') || id.includes('velour')) {
        // High-frequency abrasive sand tooth
        const fineGrit = periodicValueNoise(u * 64, v * 64, 64, seed);
        const mid = fbmTileable(u, v, 16, 3, seed + 29);
        val = fineGrit * 0.68 + mid * 0.32;
      } else if (id.includes('crackle') || id.includes('concrete') || id.includes('plaster') || id.includes('gesso')) {
        const macro = fbmTileable(u, v, 4, 4, seed);
        const ridge = 1 - Math.abs(fbmTileable(u, v, 8, 3, seed + 53) * 2 - 1);
        val = macro * 0.55 + ridge * 0.45;
      } else if (id.includes('rough') || id.includes('torchon')) {
        // Bold pillowy rough watercolor valleys & peaks
        const bold = fbmTileable(u, v, 7, 4, seed);
        const detail = fbmTileable(u, v, 24, 3, seed + 99);
        val = Math.pow(bold, 0.85) * 0.75 + detail * 0.25;
      } else if (id.includes('cold_press')) {
        const felt = fbmTileable(u, v, 11, 4, seed);
        const tooth = fbmTileable(u, v, 28, 2, seed + 41);
        val = felt * 0.68 + tooth * 0.32;
      } else if (id.includes('hot_press') || id.includes('bristol') || id.includes('newsprint')) {
        // Fine pressed smooth-tooth drawing stock
        const fine = fbmTileable(u, v, 22, 3, seed);
        val = 0.25 + fine * 0.5;
      } else {
        // General organic drawing / cartridge paper
        const n = fbmTileable(u, v, 14, 4, seed);
        val = n;
      }

      heights[y * TILE_SIZE + x] = Math.max(0, Math.min(1, val));
    }
  }

  const out = { id, size: TILE_SIZE, heights };
  heightfieldCache.set(id, out);
  return out;
}

/**
 * Samples stationary canvas-fixed paper tooth height at world pixel (x, y).
 */
export function samplePaperHeight(
  field: PaperHeightfield,
  x: number,
  y: number,
  scale = 1
): number {
  const s = Math.max(0.2, scale);
  const sz = field.size;
  const fx = ((((x / s) % sz) + sz) % sz);
  const fy = ((((y / s) % sz) + sz) % sz);
  const ix = Math.floor(fx) % sz;
  const iy = Math.floor(fy) % sz;
  return field.heights[iy * sz + ix];
}

/**
 * Builds a subtle tileable visual paper overlay canvas (light embossed relief)
 * to composite onto the viewport when paper texture is enabled.
 */
export function getPaperOverlayTileCanvas(paperId: string): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const id = (paperId || 'none').toLowerCase().replace(/-/g, '_');
  if (id === 'none' || id === 'smooth') return null;
  const cached = patternCanvasCache.get(id);
  if (cached) return cached;

  const field = getPaperHeightfield(id);
  const canvas = document.createElement('canvas');
  canvas.width = field.size;
  canvas.height = field.size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(field.size, field.size);
  const data = img.data;
  const sz = field.size;

  for (let y = 0; y < sz; y += 1) {
    const yUp = (y - 1 + sz) % sz;
    for (let x = 0; x < sz; x += 1) {
      const xLeft = (x - 1 + sz) % sz;
      const h = field.heights[y * sz + x];
      const dx = h - field.heights[y * sz + xLeft];
      const dy = h - field.heights[yUp * sz + x];
      const shade = 236 + (dx + dy) * 95 + (h - 0.5) * 24;
      const v = Math.max(198, Math.min(255, Math.round(shade)));
      const off = (y * sz + x) * 4;
      data[off] = v;
      data[off + 1] = Math.max(195, v - 1);
      data[off + 2] = Math.max(190, v - 3);
      data[off + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  patternCanvasCache.set(id, canvas);
  return canvas;
}
