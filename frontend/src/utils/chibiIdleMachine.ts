import { IdleAnimationKind } from '../types/board';

export interface IdleVariantMeta {
  id: IdleAnimationKind;
  label: string;
  shortLabel: string;
  durationMs: number;
  cssClass: string;
}

/**
 * 10 anime-game-inspired grounded idle animation states (inspired by Arknights & Blue Archive dorm chibis).
 * Feet remain planted on the board with expressive posture shifts, pose swaps, and comic emotes instead of rubbery bouncing.
 */
export const IDLE_VARIANTS: IdleVariantMeta[] = [
  {
    id: 'calmBreathe',
    label: 'Đứng lắc lư nhẹ',
    shortLabel: 'Lắc lư nhẹ',
    durationMs: 4200,
    cssClass: 'animate-anime-breathe',
  },
  {
    id: 'handsOnHips',
    label: 'Chống nạnh tự tin',
    shortLabel: 'Chống nạnh',
    durationMs: 4200,
    cssClass: 'animate-anime-hips',
  },
  {
    id: 'scratchHead',
    label: 'Gãi đầu suy nghĩ',
    shortLabel: 'Gãi đầu',
    durationMs: 3900,
    cssClass: 'animate-anime-scratch',
  },
  {
    id: 'stretchYawn',
    label: 'Vươn vai thư giãn',
    shortLabel: 'Vươn vai',
    durationMs: 4100,
    cssClass: 'animate-anime-stretch',
  },
  {
    id: 'daydream',
    label: 'Thả hồn mơ màng',
    shortLabel: 'Mơ màng',
    durationMs: 4600,
    cssClass: 'animate-anime-daydream',
  },
  {
    id: 'humMusic',
    label: 'Ngâm nga vui vẻ',
    shortLabel: 'Ngâm nga',
    durationMs: 3800,
    cssClass: 'animate-anime-hum',
  },
  {
    id: 'inspectBoard',
    label: 'Chăm chú xem bài',
    shortLabel: 'Xem bài',
    durationMs: 3700,
    cssClass: 'animate-anime-inspect',
  },
  {
    id: 'shyFidget',
    label: 'Ngại ngùng lắc nhẹ',
    shortLabel: 'Ngại ngùng',
    durationMs: 3600,
    cssClass: 'animate-anime-shy',
  },
  {
    id: 'dozeOff',
    label: 'Gà gật buồn ngủ',
    shortLabel: 'Gà gật',
    durationMs: 4800,
    cssClass: 'animate-anime-doze',
  },
  {
    id: 'smugNod',
    label: 'Gật gù đắc ý',
    shortLabel: 'Gật gù',
    durationMs: 3500,
    cssClass: 'animate-anime-nod',
  },
];

export const FEMME_SOUL_DRINK_VARIANTS: IdleVariantMeta[] = [
  {
    id: 'sipDrink',
    label: 'Nhấp rượu thư giãn',
    shortLabel: 'Nhấp rượu',
    durationMs: 3800,
    cssClass: 'animate-anime-sip',
  },
  {
    id: 'tipsySway',
    label: 'Ngà ngà say lắc lư',
    shortLabel: 'Ngà ngà',
    durationMs: 3600,
    cssClass: 'animate-anime-tipsy',
  },
  {
    id: 'drunkStagger',
    label: 'Say xỉn lảo đảo',
    shortLabel: 'Say xỉn',
    durationMs: 3200,
    cssClass: 'animate-anime-drunk',
  },
  {
    id: 'skullCoin',
    label: 'Tung xu đầu lâu',
    shortLabel: 'Tung xu',
    durationMs: 3400,
    cssClass: 'animate-anime-coin',
  },
];

export const MIN_SIGNATURE_VARIANTS: IdleVariantMeta[] = [
  {
    id: 'waveHello',
    label: 'Vẫy chào ngọt ngào',
    shortLabel: 'Vẫy chào',
    durationMs: 3600,
    cssClass: 'animate-anime-wave-hello',
  },
  {
    id: 'joyHop',
    label: 'Nhún nhảy vui vẻ',
    shortLabel: 'Nhún nhảy',
    durationMs: 3400,
    cssClass: 'animate-anime-joy-hop',
  },
  {
    id: 'sadPout',
    label: 'Mếu máo nũng nịu',
    shortLabel: 'Mếu máo',
    durationMs: 4000,
    cssClass: 'animate-anime-sad-pout',
  },
];

export const USAGI_SIGNATURE_VARIANTS: IdleVariantMeta[] = [
  {
    id: 'usagiYaha',
    label: 'Yaha! Phấn khích',
    shortLabel: 'Yaha!',
    durationMs: 3200,
    cssClass: 'animate-anime-usagi-yaha',
  },
  {
    id: 'usagiSquish',
    label: 'Tan chảy bánh mochi',
    shortLabel: 'Tan chảy',
    durationMs: 4400,
    cssClass: 'animate-anime-usagi-squish',
  },
];

const ALL_IDLE_VARIANTS: IdleVariantMeta[] = [
  ...IDLE_VARIANTS,
  ...FEMME_SOUL_DRINK_VARIANTS,
  ...MIN_SIGNATURE_VARIANTS,
  ...USAGI_SIGNATURE_VARIANTS,
];

export function getIdleMeta(kind: IdleAnimationKind | undefined): IdleVariantMeta {
  return ALL_IDLE_VARIANTS.find((v) => v.id === kind) ?? IDLE_VARIANTS[0];
}

/**
 * Returns the tailored 10-pose idle menu for a given character.
 * Femme Soule, Min, and Usagi feature their signature pose suites up front.
 */
export function getIdleVariantsForCharacter(avatarId?: string): IdleVariantMeta[] {
  if (avatarId === 'femme_soul') {
    const companionIds: IdleAnimationKind[] = [
      'calmBreathe',
      'handsOnHips',
      'humMusic',
      'daydream',
      'shyFidget',
      'dozeOff',
    ];
    const companions = companionIds
      .map((id) => IDLE_VARIANTS.find((v) => v.id === id))
      .filter((v): v is IdleVariantMeta => Boolean(v));
    return [...FEMME_SOUL_DRINK_VARIANTS, ...companions];
  }
  if (avatarId === 'min') {
    const companionIds: IdleAnimationKind[] = [
      'calmBreathe',
      'handsOnHips',
      'scratchHead',
      'humMusic',
      'smugNod',
      'daydream',
      'dozeOff',
    ];
    const companions = companionIds
      .map((id) => IDLE_VARIANTS.find((v) => v.id === id))
      .filter((v): v is IdleVariantMeta => Boolean(v));
    return [...MIN_SIGNATURE_VARIANTS, ...companions];
  }
  if (avatarId === 'usagi') {
    const companionIds: IdleAnimationKind[] = [
      'calmBreathe',
      'scratchHead',
      'humMusic',
      'handsOnHips',
      'dozeOff',
      'daydream',
      'smugNod',
      'shyFidget',
    ];
    const companions = companionIds
      .map((id) => IDLE_VARIANTS.find((v) => v.id === id))
      .filter((v): v is IdleVariantMeta => Boolean(v));
    return [...USAGI_SIGNATURE_VARIANTS, ...companions];
  }
  return IDLE_VARIANTS;
}

/**
 * Cycles sequentially through the active character's idle animations.
 */
export function cycleNextIdleVariant(
  current: IdleAnimationKind,
  avatarId?: string
): IdleAnimationKind {
  const pool = getIdleVariantsForCharacter(avatarId);
  const idx = pool.findIndex((v) => v.id === current);
  const nextIdx = (idx + 1) % pool.length;
  return pool[nextIdx].id;
}

/**
 * Anime dorm autonomous idle state machine:
 * - Never repeats the exact same idle state consecutively.
 * - Prefers each character's signature personality poses (75% cadence) while occasionally showcasing the rest of the 10-state repertoire.
 * - Rests cleanly in calmBreathe periodically so characters feel natural and grounded, not hyperactive.
 */
export function pickAutonomousIdleVariant(
  current: IdleAnimationKind,
  stepCount: number,
  seedHash = 1,
  preferredPool?: IdleAnimationKind[]
): IdleAnimationKind {
  // Every 3rd transition, return briefly to calm grounded breathing (classic anime dorm pacing)
  if (current !== 'calmBreathe' && stepCount % 3 === 2) {
    return 'calmBreathe';
  }

  const usePreferred =
    preferredPool && preferredPool.length > 1 && (stepCount + seedHash) % 4 !== 3;

  const sourceList: IdleAnimationKind[] = usePreferred
    ? preferredPool
    : IDLE_VARIANTS.map((v) => v.id);

  const candidates = sourceList.filter((id) => id !== current);
  if (candidates.length === 0) {
    return cycleNextIdleVariant(current);
  }
  const mixed = Math.abs((stepCount * 7 + seedHash * 13 + 3) % candidates.length);
  return candidates[mixed];
}

export function hashUserSeed(userId: string): number {
  let h = 0;
  for (let i = 0; i < userId.length; i++) {
    h = (h * 31 + userId.charCodeAt(i)) >>> 0;
  }
  return h || 1;
}

/**
 * Quiet ambient idle weights when the user hasn't manually triggered a pose or reaction:
 * - 50% Đứng lắc lư nhẹ (calmBreathe)
 * - 30% Gãi đầu (scratchHead)
 * - 20% Chống nạnh (handsOnHips)
 */
export const AMBIENT_IDLE_WEIGHTS: ReadonlyArray<{
  id: IdleAnimationKind;
  weight: number;
}> = [
  { id: 'calmBreathe', weight: 0.5 },
  { id: 'scratchHead', weight: 0.3 },
  { id: 'handsOnHips', weight: 0.2 },
];

export function pickWeightedAmbientIdle(roll01: number): IdleAnimationKind {
  const clamped = Math.max(0, Math.min(0.999999, Number.isFinite(roll01) ? roll01 : 0));
  if (clamped < 0.5) return 'calmBreathe';
  if (clamped < 0.8) return 'scratchHead';
  return 'handsOnHips';
}
