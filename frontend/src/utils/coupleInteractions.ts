export type CoupleInteractionId =
  | 'coupleHug'
  | 'coupleForeheadKiss'
  | 'coupleHoldHands'
  | 'coupleCuddle'
  | 'coupleIrisGift'
  | 'coupleHairTuck'
  | 'coupleWaltz';

export interface CoupleInteractionMeta {
  id: CoupleInteractionId;
  labelVi: string;
  labelEn: string;
  durationMs: number;
  maleMotionClass: string;
  femaleMotionClass: string;
  /** Whether to show the dedicated 2D chibi embrace/forehead-kiss vignette illustration between them */
  showsCoupleIllustration?: boolean;
  accentColor: string;
}

export const COUPLE_PROXIMITY_RADIUS_PX = 170;
export const COUPLE_LEAVE_RADIUS_PX = 205;
/** Stand near each other for ~1 minute (60s) before secret couple interactions unlock */
export const COUPLE_TRIGGER_DWELL_SECONDS = 60;
/** Cooldown between consecutive secret interactions once warmed up (seconds) */
export const COUPLE_REPEAT_COOLDOWN_SECONDS = 8;

export const COUPLE_INTERACTIONS: ReadonlyArray<CoupleInteractionMeta> = [
  {
    id: 'coupleHug',
    labelVi: 'Ôm chặt ấm áp',
    labelEn: 'Warm Embrace',
    durationMs: 5600,
    maleMotionClass: 'animate-couple-hug-male',
    femaleMotionClass: 'animate-couple-hug-female',
    showsCoupleIllustration: true,
    accentColor: '#F472B6',
  },
  {
    id: 'coupleForeheadKiss',
    labelVi: 'Hôn trán dịu dàng',
    labelEn: 'Tender Forehead Kiss',
    durationMs: 5600,
    maleMotionClass: 'animate-couple-kiss-male',
    femaleMotionClass: 'animate-couple-kiss-female',
    showsCoupleIllustration: true,
    accentColor: '#A78BFA',
  },
  {
    id: 'coupleHoldHands',
    labelVi: 'Nắm tay đan ngón',
    labelEn: 'Intertwined Hands',
    durationMs: 5800,
    maleMotionClass: 'animate-couple-handhold-a',
    femaleMotionClass: 'animate-couple-handhold-b',
    accentColor: '#F59E0B',
  },
  {
    id: 'coupleCuddle',
    labelVi: 'Âu yếm tựa vai',
    labelEn: 'Sweet Shoulder Cuddle',
    durationMs: 5600,
    maleMotionClass: 'animate-couple-cuddle-male',
    femaleMotionClass: 'animate-couple-cuddle-female',
    accentColor: '#FB7185',
  },
  {
    id: 'coupleIrisGift',
    labelVi: 'Tặng hoa Diên Vĩ',
    labelEn: 'Iris Blossom Gift',
    durationMs: 5400,
    maleMotionClass: 'animate-couple-gift-male',
    femaleMotionClass: 'animate-couple-gift-female',
    accentColor: '#6366F1',
  },
  {
    id: 'coupleHairTuck',
    labelVi: 'Vén tóc dịu dàng',
    labelEn: 'Gentle Hair Tuck',
    durationMs: 5200,
    maleMotionClass: 'animate-couple-tuck-male',
    femaleMotionClass: 'animate-couple-tuck-female',
    accentColor: '#FBBF24',
  },
  {
    id: 'coupleWaltz',
    labelVi: 'Khiêu vũ ánh trăng',
    labelEn: 'Moonlit Waltz',
    durationMs: 6200,
    maleMotionClass: 'animate-couple-waltz-male',
    femaleMotionClass: 'animate-couple-waltz-female',
    accentColor: '#818CF8',
  },
];

export function getCoupleInteractionMeta(id: CoupleInteractionId): CoupleInteractionMeta {
  return COUPLE_INTERACTIONS.find((c) => c.id === id) ?? COUPLE_INTERACTIONS[0];
}

/**
 * Strict couple eligibility rule:
 * ONLY activates when one character is Tiêu Dật ('tieu_dat') and the other is Main Nữ ('main_nu').
 * Any other combination (same character, or any other roster character) returns false.
 */
export function isSecretCouplePair(avatarIdA: string, avatarIdB: string): boolean {
  return (
    (avatarIdA === 'tieu_dat' && avatarIdB === 'main_nu') ||
    (avatarIdA === 'main_nu' && avatarIdB === 'tieu_dat')
  );
}

export interface CoupleActorSnapshot {
  id: string;
  avatarId: string;
  x: number;
  y: number;
  isMoving?: boolean;
}

export interface ActiveCoupleEvent {
  pairKey: string;
  interactionId: CoupleInteractionId;
  maleUserId: string;
  femaleUserId: string;
  midpointX: number;
  midpointY: number;
  startedAt: number;
  expiresAt: number;
}

export interface CouplePairTracker {
  pairKey: string;
  maleUserId: string;
  femaleUserId: string;
  dwellSeconds: number;
  cooldownSeconds: number;
  lastInteractionId: CoupleInteractionId | null;
}

export interface CoupleProximityEngineState {
  pairs: Record<string, CouplePairTracker>;
  activeEvent: ActiveCoupleEvent | null;
}

export function createInitialCoupleProximityState(): CoupleProximityEngineState {
  return {
    pairs: {},
    activeEvent: null,
  };
}

export function pickNextCoupleInteraction(
  lastId: CoupleInteractionId | null,
  roll01: number
): CoupleInteractionMeta {
  const candidates = COUPLE_INTERACTIONS.filter((item) => item.id !== lastId);
  const clamped = Math.max(0, Math.min(0.999999, Number.isFinite(roll01) ? roll01 : 0));
  const idx = Math.floor(clamped * candidates.length);
  return candidates[idx] ?? COUPLE_INTERACTIONS[0];
}

/**
 * Advances the secret Tiêu Dật ❤️ Main Nữ proximity timer and triggers one of the 7 secret couple
 * animations once they have stood close together for at least 60 seconds (~1 minute).
 */
export function stepCoupleProximityState(
  prev: CoupleProximityEngineState,
  actors: CoupleActorSnapshot[],
  dtSeconds: number,
  nowMs: number,
  roll01: number
): CoupleProximityEngineState {
  const safeDt = Math.max(0, Math.min(2, dtSeconds));
  const nextPairs: Record<string, CouplePairTracker> = {};
  let nextActive: ActiveCoupleEvent | null = prev.activeEvent;

  // Expire finished couple event
  if (nextActive && nowMs >= nextActive.expiresAt) {
    nextActive = null;
  }

  const byId = new Map<string, CoupleActorSnapshot>();
  for (const a of actors) {
    byId.set(a.id, a);
  }

  // Cancel active event immediately if either partner left, changed avatar, moved away, or started running
  if (nextActive) {
    const male = byId.get(nextActive.maleUserId);
    const female = byId.get(nextActive.femaleUserId);
    if (
      !male ||
      !female ||
      !isSecretCouplePair(male.avatarId, female.avatarId) ||
      male.isMoving ||
      female.isMoving ||
      Math.hypot(male.x - female.x, male.y - female.y) > COUPLE_LEAVE_RADIUS_PX
    ) {
      nextActive = null;
    } else {
      nextActive = {
        ...nextActive,
        midpointX: (male.x + female.x) / 2,
        midpointY: (male.y + female.y) / 2,
      };
    }
  }

  // Inspect all unique eligible (Tiêu Dật, Main Nữ) pairs
  const tieuDatActors = actors.filter((a) => a.avatarId === 'tieu_dat');
  const mainNuActors = actors.filter((a) => a.avatarId === 'main_nu');

  for (const male of tieuDatActors) {
    for (const female of mainNuActors) {
      if (male.id === female.id) continue;
      const pairKey = `${male.id}::${female.id}`;
      const existing = prev.pairs[pairKey];
      const dist = Math.hypot(male.x - female.x, male.y - female.y);
      const radiusThreshold = existing && existing.dwellSeconds > 0
        ? COUPLE_LEAVE_RADIUS_PX
        : COUPLE_PROXIMITY_RADIUS_PX;

      if (dist <= radiusThreshold) {
        const bothStanding = !male.isMoving && !female.isMoving;
        const dwellSeconds = (existing?.dwellSeconds ?? 0) + (bothStanding ? safeDt : safeDt * 0.25);
        const cooldownSeconds = Math.max(0, (existing?.cooldownSeconds ?? 0) - safeDt);
        let lastInteractionId = existing?.lastInteractionId ?? null;

        const isThisPairActive = nextActive?.pairKey === pairKey;
        let nextCooldown = cooldownSeconds;

        // Unlock after ~1 minute (60s) of standing near each other
        if (
          !nextActive &&
          !isThisPairActive &&
          bothStanding &&
          dwellSeconds >= COUPLE_TRIGGER_DWELL_SECONDS &&
          cooldownSeconds <= 0
        ) {
          const chosen = pickNextCoupleInteraction(lastInteractionId, roll01);
          lastInteractionId = chosen.id;
          nextCooldown = COUPLE_REPEAT_COOLDOWN_SECONDS + chosen.durationMs / 1000;
          nextActive = {
            pairKey,
            interactionId: chosen.id,
            maleUserId: male.id,
            femaleUserId: female.id,
            midpointX: (male.x + female.x) / 2,
            midpointY: (male.y + female.y) / 2,
            startedAt: nowMs,
            expiresAt: nowMs + chosen.durationMs,
          };
        }

        nextPairs[pairKey] = {
          pairKey,
          maleUserId: male.id,
          femaleUserId: female.id,
          dwellSeconds,
          cooldownSeconds: nextCooldown,
          lastInteractionId,
        };
      }
      // If moved outside radiusThreshold, drop tracker so proximity timer resets cleanly
    }
  }

  return {
    pairs: nextPairs,
    activeEvent: nextActive,
  };
}
