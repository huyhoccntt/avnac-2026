import crypto from 'node:crypto';

export type CaptchaCategoryId =
  | 'cat'
  | 'star'
  | 'key'
  | 'rocket'
  | 'crown'
  | 'umbrella'
  | 'anchor'
  | 'bell';

interface CaptchaCategoryMeta {
  id: CaptchaCategoryId;
  labelVi: string;
  labelEn: string;
  renderGlyph: (primary: string, accent: string) => string;
}

const CATEGORIES: CaptchaCategoryMeta[] = [
  {
    id: 'cat',
    labelVi: 'con mèo',
    labelEn: 'a cat',
    renderGlyph: (primary, accent) => `
      <path d="M24 34 L28 16 L40 26 C44 25 56 25 60 26 L72 16 L76 34 C81 41 82 52 78 62 C73 74 62 80 50 80 C38 80 27 74 22 62 C18 52 19 41 24 34 Z" fill="${primary}" stroke="#1E1F22" stroke-width="3.2" stroke-linejoin="round"/>
      <polygon points="30,23 36,28 28,32" fill="${accent}"/>
      <polygon points="70,23 64,28 72,32" fill="${accent}"/>
      <circle cx="39" cy="50" r="4.2" fill="#1E1F22"/>
      <circle cx="61" cy="50" r="4.2" fill="#1E1F22"/>
      <polygon points="50,55 45.5,60 54.5,60" fill="${accent}"/>
      <path d="M44 64 Q50 69 56 64" fill="none" stroke="#1E1F22" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M16 54 L29 56 M16 62 L29 61 M84 54 L71 56 M84 62 L71 61" stroke="#1E1F22" stroke-width="2.4" stroke-linecap="round"/>
    `,
  },
  {
    id: 'star',
    labelVi: 'ngôi sao',
    labelEn: 'a star',
    renderGlyph: (primary, accent) => `
      <polygon points="50,14 60.8,36.5 85.5,39.8 67.4,57 72,81.5 50,69.5 28,81.5 32.6,57 14.5,39.8 39.2,36.5" fill="${primary}" stroke="#1E1F22" stroke-width="3.2" stroke-linejoin="round"/>
      <polygon points="50,28 55.6,40.5 69,42.3 59.2,51.6 61.6,65 50,58.5 38.4,65 40.8,51.6 31,42.3 44.4,40.5" fill="${accent}" opacity="0.65"/>
    `,
  },
  {
    id: 'key',
    labelVi: 'chìa khóa',
    labelEn: 'a key',
    renderGlyph: (primary, accent) => `
      <g stroke="#1E1F22" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round">
        <circle cx="34" cy="50" r="16" fill="${primary}"/>
        <circle cx="34" cy="50" r="6.5" fill="${accent}"/>
        <path d="M50 45 H84 V55 H75 V64 H67 V55 H60 V61 H52 V55 H50 Z" fill="${primary}"/>
      </g>
    `,
  },
  {
    id: 'rocket',
    labelVi: 'tên lửa',
    labelEn: 'a rocket',
    renderGlyph: (primary, accent) => `
      <path d="M50 14 C62 24 66 42 64 62 L36 62 C34 42 38 24 50 14 Z" fill="${primary}" stroke="#1E1F22" stroke-width="3.2" stroke-linejoin="round"/>
      <path d="M36 48 L22 64 L35 64 Z" fill="${accent}" stroke="#1E1F22" stroke-width="3" stroke-linejoin="round"/>
      <path d="M64 48 L78 64 L65 64 Z" fill="${accent}" stroke="#1E1F22" stroke-width="3" stroke-linejoin="round"/>
      <circle cx="50" cy="40" r="7.5" fill="#FFFFFF" stroke="#1E1F22" stroke-width="3"/>
      <path d="M42 66 L50 85 L58 66 Z" fill="#FACC15" stroke="#1E1F22" stroke-width="2.6" stroke-linejoin="round"/>
    `,
  },
  {
    id: 'crown',
    labelVi: 'vương miện',
    labelEn: 'a crown',
    renderGlyph: (primary, accent) => `
      <path d="M18 70 L14 34 L34 50 L50 24 L66 50 L86 34 L82 70 Z" fill="${primary}" stroke="#1E1F22" stroke-width="3.2" stroke-linejoin="round"/>
      <rect x="18" y="69" width="64" height="9" rx="3" fill="${accent}" stroke="#1E1F22" stroke-width="3"/>
      <circle cx="50" cy="22" r="4.5" fill="${accent}" stroke="#1E1F22" stroke-width="2.4"/>
      <circle cx="14" cy="32" r="4" fill="${accent}" stroke="#1E1F22" stroke-width="2.4"/>
      <circle cx="86" cy="32" r="4" fill="${accent}" stroke="#1E1F22" stroke-width="2.4"/>
    `,
  },
  {
    id: 'umbrella',
    labelVi: 'chiếc ô',
    labelEn: 'an umbrella',
    renderGlyph: (primary, accent) => `
      <path d="M16 52 C18 28 34 18 50 18 C66 18 82 28 84 52 Q72 44 62 52 Q50 44 38 52 Q28 44 16 52 Z" fill="${primary}" stroke="#1E1F22" stroke-width="3.2" stroke-linejoin="round"/>
      <path d="M50 18 C43 28 40 39 38 52 M50 18 C57 28 60 39 62 52" fill="none" stroke="${accent}" stroke-width="2.6"/>
      <path d="M50 13 V72 C50 79 44 83 39 81 C35 79.5 34 75.5 35.5 72" fill="none" stroke="#1E1F22" stroke-width="3.6" stroke-linecap="round"/>
    `,
  },
  {
    id: 'anchor',
    labelVi: 'mỏ neo',
    labelEn: 'an anchor',
    renderGlyph: (primary, accent) => `
      <g fill="none" stroke="#1E1F22" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="50" cy="24" r="7.5" fill="${accent}"/>
        <line x1="50" y1="32" x2="50" y2="78"/>
        <line x1="34" y1="44" x2="66" y2="44" stroke="${primary}" stroke-width="5.5"/>
        <line x1="34" y1="44" x2="66" y2="44" stroke="#1E1F22" stroke-width="2.2"/>
        <path d="M24 58 C26 73 37 80 50 80 C63 80 74 73 76 58" stroke="${primary}" stroke-width="6.5"/>
        <path d="M24 58 C26 73 37 80 50 80 C63 80 74 73 76 58" stroke="#1E1F22" stroke-width="2.4"/>
        <polyline points="18,62 24,56 30,63"/>
        <polyline points="70,63 76,56 82,62"/>
      </g>
    `,
  },
  {
    id: 'bell',
    labelVi: 'chiếc chuông',
    labelEn: 'a bell',
    renderGlyph: (primary, accent) => `
      <circle cx="50" cy="76" r="7.5" fill="${accent}" stroke="#1E1F22" stroke-width="3"/>
      <path d="M50 18 C34 18 26 30 26 48 L20 66 H80 L74 48 C74 30 66 18 50 18 Z" fill="${primary}" stroke="#1E1F22" stroke-width="3.2" stroke-linejoin="round"/>
      <path d="M36 32 C33 38 32 45 31 54" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" opacity="0.7"/>
      <circle cx="50" cy="15" r="4.5" fill="${accent}" stroke="#1E1F22" stroke-width="2.6"/>
    `,
  },
];

const TILE_PALETTES: Array<{ bg1: string; bg2: string; primary: string; accent: string }> = [
  { bg1: '#EEF2FF', bg2: '#E0E7FF', primary: '#5865F2', accent: '#FACC15' },
  { bg1: '#EFF6FF', bg2: '#DBEAFE', primary: '#2563EB', accent: '#38BDF8' },
  { bg1: '#FEF9C3', bg2: '#FDE68A', primary: '#F59E0B', accent: '#EF4444' },
  { bg1: '#ECFDF5', bg2: '#D1FAE5', primary: '#10B981', accent: '#FBBF24' },
  { bg1: '#FDF2F8', bg2: '#FCE7F3', primary: '#EC4899', accent: '#818CF8' },
  { bg1: '#F1F5F9', bg2: '#E2E8F0', primary: '#334155', accent: '#38BDF8' },
];

function randomInt(min: number, max: number): number {
  return crypto.randomInt(min, max + 1);
}

function shuffleArray<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function buildTileSvgDataUri(category: CaptchaCategoryMeta, isSample = false): string {
  const palette = TILE_PALETTES[crypto.randomInt(0, TILE_PALETTES.length)];
  const angle = isSample ? 0 : randomInt(-18, 18);
  const scale = isSample ? 0.92 : (84 + randomInt(0, 16)) / 100;
  const tx = isSample ? 0 : randomInt(-5, 5);
  const ty = isSample ? 0 : randomInt(-5, 5);

  const noiseDots = isSample
    ? ''
    : Array.from({ length: 7 }, () => {
        const cx = randomInt(8, 92);
        const cy = randomInt(8, 92);
        const r = (12 + randomInt(0, 22)) / 10;
        const opacity = (12 + randomInt(0, 18)) / 100;
        return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#1E1F22" opacity="${opacity}"/>`;
      }).join('');

  const noiseLines = isSample
    ? ''
    : Array.from({ length: 2 }, () => {
        const x1 = randomInt(0, 35);
        const y1 = randomInt(10, 90);
        const x2 = randomInt(65, 100);
        const y2 = randomInt(10, 90);
        return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#475569" stroke-width="1.2" opacity="0.18" stroke-dasharray="3 3"/>`;
      }).join('');

  const gradId = `g${crypto.randomBytes(3).toString('hex')}`;
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="120" height="120">`,
    `<defs><linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">`,
    `<stop offset="0%" stop-color="${palette.bg1}"/><stop offset="100%" stop-color="${palette.bg2}"/>`,
    `</linearGradient></defs>`,
    `<rect width="100" height="100" fill="url(#${gradId})"/>`,
    noiseLines,
    `<g transform="translate(${50 + tx} ${50 + ty}) rotate(${angle}) scale(${scale}) translate(-50 -50)">`,
    category.renderGlyph(palette.primary, palette.accent),
    `</g>`,
    noiseDots,
    `</svg>`,
  ].join('');

  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

export interface PublicCaptchaTile {
  id: string;
  imageDataUri: string;
}

export interface PublicCaptchaChallenge {
  challengeId: string;
  targetCategory: CaptchaCategoryId;
  promptVi: string;
  promptEn: string;
  sampleImageDataUri: string;
  tiles: PublicCaptchaTile[];
  expiresInSec: number;
}

interface StoredCaptchaChallenge {
  challengeId: string;
  ip: string;
  targetCategory: CaptchaCategoryId;
  correctTileIds: Set<string>;
  attempts: number;
  expiresAt: number;
}

interface IssuedCaptchaTokenRecord {
  ip: string;
  expiresAt: number;
  used: boolean;
}

export class PrivateRoomCaptchaManager {
  private readonly secret: string;
  private readonly challengeTtlMs: number;
  private readonly tokenTtlMs: number;
  private readonly challenges = new Map<string, StoredCaptchaChallenge>();
  private readonly tokens = new Map<string, IssuedCaptchaTokenRecord>();

  constructor(options?: { secret?: string; challengeTtlMs?: number; tokenTtlMs?: number }) {
    this.secret =
      options?.secret ||
      process.env.APP_AUTH_SECRET ||
      process.env.VPS_AUTH_SECRET ||
      crypto.randomBytes(32).toString('hex');
    this.challengeTtlMs = options?.challengeTtlMs ?? 120_000;
    this.tokenTtlMs = options?.tokenTtlMs ?? 180_000;
  }

  public cleanup(nowMs = Date.now()): void {
    for (const [id, rec] of this.challenges.entries()) {
      if (rec.expiresAt <= nowMs) this.challenges.delete(id);
    }
    for (const [tok, rec] of this.tokens.entries()) {
      if (rec.used || rec.expiresAt <= nowMs) this.tokens.delete(tok);
    }
  }

  public createChallenge(ip: string, nowMs = Date.now()): PublicCaptchaChallenge {
    this.cleanup(nowMs);
    const cleanIp = (ip || 'unknown').trim() || 'unknown';
    const targetIdx = crypto.randomInt(0, CATEGORIES.length);
    const target = CATEGORIES[targetIdx];
    const distractors = CATEGORIES.filter((c) => c.id !== target.id);

    const targetCount = randomInt(3, 4);
    const totalTiles = 9;
    const rawTiles: Array<{ id: string; isTarget: boolean; category: CaptchaCategoryMeta }> = [];

    for (let i = 0; i < targetCount; i += 1) {
      rawTiles.push({
        id: `t_${crypto.randomBytes(5).toString('hex')}`,
        isTarget: true,
        category: target,
      });
    }
    for (let i = targetCount; i < totalTiles; i += 1) {
      const decoy = distractors[crypto.randomInt(0, distractors.length)];
      rawTiles.push({
        id: `t_${crypto.randomBytes(5).toString('hex')}`,
        isTarget: false,
        category: decoy,
      });
    }

    const shuffled = shuffleArray(rawTiles);
    const challengeId = `cap_${crypto.randomBytes(12).toString('hex')}`;
    const correctTileIds = new Set(shuffled.filter((t) => t.isTarget).map((t) => t.id));

    this.challenges.set(challengeId, {
      challengeId,
      ip: cleanIp,
      targetCategory: target.id,
      correctTileIds,
      attempts: 0,
      expiresAt: nowMs + this.challengeTtlMs,
    });

    return {
      challengeId,
      targetCategory: target.id,
      promptVi: `Hãy chọn tất cả hình có chứa ${target.labelVi}`,
      promptEn: `Please click each image containing ${target.labelEn}`,
      sampleImageDataUri: buildTileSvgDataUri(target, true),
      tiles: shuffled.map((t) => ({
        id: t.id,
        imageDataUri: buildTileSvgDataUri(t.category, false),
      })),
      expiresInSec: Math.round(this.challengeTtlMs / 1000),
    };
  }

  public verifyChallenge(
    challengeId: string,
    selectedTileIds: string[],
    ip: string,
    nowMs = Date.now()
  ):
    | { ok: true; captchaToken: string; expiresInSec: number }
    | { ok: false; error: string; nextChallenge: PublicCaptchaChallenge } {
    this.cleanup(nowMs);
    const cleanIp = (ip || 'unknown').trim() || 'unknown';
    const rec = typeof challengeId === 'string' ? this.challenges.get(challengeId.trim()) : undefined;

    if (!rec || rec.expiresAt <= nowMs || rec.ip !== cleanIp) {
      if (rec) this.challenges.delete(rec.challengeId);
      return {
        ok: false,
        error: 'Phiên xác minh đã hết hạn. Vui lòng thử lại với bộ hình mới.',
        nextChallenge: this.createChallenge(cleanIp, nowMs),
      };
    }

    const uniqueSelected = new Set(
      (Array.isArray(selectedTileIds) ? selectedTileIds : [])
        .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        .map((id) => id.trim())
    );

    const exactMatch =
      uniqueSelected.size === rec.correctTileIds.size &&
      Array.from(rec.correctTileIds).every((id) => uniqueSelected.has(id));

    // Single-use challenge: consume regardless of pass/fail to prevent brute-force guessing on same grid
    this.challenges.delete(rec.challengeId);

    if (!exactMatch) {
      return {
        ok: false,
        error: 'Xác minh chưa chính xác. Vui lòng thử lại với bộ hình mới.',
        nextChallenge: this.createChallenge(cleanIp, nowMs),
      };
    }

    const nonce = crypto.randomBytes(16).toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.secret)
      .update(`${nonce}:${cleanIp}:${nowMs}`)
      .digest('base64url')
      .slice(0, 24);
    const captchaToken = `anvacap.${nonce}.${sig}`;

    this.tokens.set(captchaToken, {
      ip: cleanIp,
      expiresAt: nowMs + this.tokenTtlMs,
      used: false,
    });

    return {
      ok: true,
      captchaToken,
      expiresInSec: Math.round(this.tokenTtlMs / 1000),
    };
  }

  public verifyAndConsumeToken(
    captchaToken: string | undefined | null,
    ip: string,
    nowMs = Date.now()
  ): boolean {
    this.cleanup(nowMs);
    if (typeof captchaToken !== 'string' || !captchaToken.trim()) return false;
    const cleanToken = captchaToken.trim();
    const cleanIp = (ip || 'unknown').trim() || 'unknown';
    const record = this.tokens.get(cleanToken);
    if (!record || record.used || record.expiresAt <= nowMs) {
      return false;
    }
    if (record.ip !== cleanIp) {
      return false;
    }
    record.used = true;
    this.tokens.delete(cleanToken);
    return true;
  }

  /** Test helper exposing exact solution tile IDs without changing production payload */
  public getSolutionForTesting(challengeId: string): string[] | null {
    const rec = this.challenges.get(challengeId);
    return rec ? Array.from(rec.correctTileIds) : null;
  }
}
