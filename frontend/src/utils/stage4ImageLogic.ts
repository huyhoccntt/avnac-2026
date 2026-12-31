import { ANVA_CONFIG } from '../config/anvaConfig.ts';
import type {
  BoardImageItem,
  ImageHeartTier,
  ImageInteractionState,
} from '../types/board.ts';

export interface ImageModerationConfig {
  heartImmunityRatio: number;
  deleteVoteMinMembers: number;
  deleteVoteThresholdRatio: number;
  deleteCountdownMs: number;
}

export interface ImageModerationRecord {
  imageId: string;
  /** Map of userId -> displayName for users who hearted this image. */
  hearts: Map<string, string>;
  /** Set of userIds currently voting to delete this image. */
  deleteVoters: Set<string>;
  /** Per-voter ballot weights (e.g., NÔTRI = 2 votes, regular = 1 vote). */
  deleteVoterWeights?: Map<string, number>;
  /** Epoch ms when the 60s delete countdown finishes, or null if inactive. */
  deleteCountdownEndsAt: number | null;
  /** Set of userIds who reported this image in the current room session (for client UI state). */
  reportedByUserIds: Set<string>;
  /** Total persisted reports for this image in this room. */
  reportCount: number;
}

export interface ImageModerationEvaluation {
  state: ImageInteractionState;
  countdownChanged: boolean;
  countdownStarted: boolean;
  countdownCancelled: boolean;
}

export interface ImageDeleteVoteResult {
  ok: boolean;
  reason?: 'min-members' | 'immune';
  evaluation: ImageModerationEvaluation;
}

export function getDefaultImageModerationConfig(
  overrides?: Partial<ImageModerationConfig>
): ImageModerationConfig {
  return {
    heartImmunityRatio:
      overrides?.heartImmunityRatio ?? ANVA_CONFIG.imageModeration.heartImmunityRatio,
    deleteVoteMinMembers:
      overrides?.deleteVoteMinMembers ?? ANVA_CONFIG.imageModeration.deleteVoteMinMembers,
    deleteVoteThresholdRatio:
      overrides?.deleteVoteThresholdRatio ?? ANVA_CONFIG.imageModeration.deleteVoteThresholdRatio,
    deleteCountdownMs:
      overrides?.deleteCountdownMs ?? ANVA_CONFIG.imageModeration.deleteCountdownMs,
  };
}

export function createImageModerationRecord(
  imageId: string,
  initialReportCount = 0
): ImageModerationRecord {
  return {
    imageId,
    hearts: new Map(),
    deleteVoters: new Set(),
    deleteVoterWeights: new Map(),
    deleteCountdownEndsAt: null,
    reportedByUserIds: new Set(),
    reportCount: Math.max(0, initialReportCount),
  };
}

export function getWeightedDeleteVoteCount(record: ImageModerationRecord): number {
  let total = 0;
  for (const userId of record.deleteVoters) {
    const raw = record.deleteVoterWeights?.get(userId);
    total += typeof raw === 'number' && Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1;
  }
  return total;
}

export function serializeImageModerationRecord(
  record: ImageModerationRecord,
  roomMemberCount: number,
  configOverrides?: Partial<ImageModerationConfig>
): ImageInteractionState {
  const cfg = getDefaultImageModerationConfig(configOverrides);
  const safeMembers = Math.max(0, Math.floor(roomMemberCount));
  const heartRatio = safeMembers > 0 ? record.hearts.size / safeMembers : 0;
  const isImmune = safeMembers > 0 && heartRatio >= cfg.heartImmunityRatio;
  const deleteVoteCount = getWeightedDeleteVoteCount(record);
  const deleteVoteRatio = safeMembers > 0 ? Math.min(1, deleteVoteCount / safeMembers) : 0;

  return {
    imageId: record.imageId,
    hearts: Array.from(record.hearts.entries()).map(([userId, userName]) => ({
      userId,
      userName,
    })),
    deleteVoterIds: Array.from(record.deleteVoters),
    deleteVoteCount,
    roomMemberCount: safeMembers,
    isImmune,
    deleteVoteRatio,
    deleteCountdownEndsAt: isImmune ? null : record.deleteCountdownEndsAt,
    reportCount: record.reportCount,
    reportedByIds: Array.from(record.reportedByUserIds),
  };
}

export function evaluateImageModeration(
  record: ImageModerationRecord,
  roomMemberCount: number,
  nowMs: number,
  configOverrides?: Partial<ImageModerationConfig>
): ImageModerationEvaluation {
  const cfg = getDefaultImageModerationConfig(configOverrides);
  const safeMembers = Math.max(0, Math.floor(roomMemberCount));
  const prevEndsAt = record.deleteCountdownEndsAt;

  const heartRatio = safeMembers > 0 ? record.hearts.size / safeMembers : 0;
  const isImmune = safeMembers > 0 && heartRatio >= cfg.heartImmunityRatio;
  const deleteVoteCount = getWeightedDeleteVoteCount(record);
  const deleteVoteRatio = safeMembers > 0 ? Math.min(1, deleteVoteCount / safeMembers) : 0;

  const meetsDeleteThreshold =
    !isImmune &&
    safeMembers >= cfg.deleteVoteMinMembers &&
    deleteVoteRatio > cfg.deleteVoteThresholdRatio;

  let countdownStarted = false;
  let countdownCancelled = false;

  if (meetsDeleteThreshold) {
    if (record.deleteCountdownEndsAt === null) {
      record.deleteCountdownEndsAt = nowMs + cfg.deleteCountdownMs;
      countdownStarted = true;
    }
  } else if (record.deleteCountdownEndsAt !== null) {
    record.deleteCountdownEndsAt = null;
    countdownCancelled = true;
  }

  return {
    state: serializeImageModerationRecord(record, safeMembers, cfg),
    countdownChanged: prevEndsAt !== record.deleteCountdownEndsAt,
    countdownStarted,
    countdownCancelled,
  };
}

/**
 * Toggles a user's heart on an image.
 * Enforces mutual exclusion: hearting an image automatically withdraws any delete vote by the same user.
 */
export function toggleImageHeart(
  record: ImageModerationRecord,
  userId: string,
  userName: string,
  roomMemberCount: number,
  nowMs: number,
  configOverrides?: Partial<ImageModerationConfig>
): ImageModerationEvaluation {
  if (record.hearts.has(userId)) {
    record.hearts.delete(userId);
  } else {
    record.hearts.set(userId, userName || 'Thành viên');
    // Mutual exclusion: cannot simultaneously heart and vote to delete
    record.deleteVoters.delete(userId);
    record.deleteVoterWeights?.delete(userId);
  }
  return evaluateImageModeration(record, roomMemberCount, nowMs, configOverrides);
}

export function toggleImageDeleteVote(
  record: ImageModerationRecord,
  userId: string,
  roomMemberCount: number,
  nowMs: number,
  configOverrides?: Partial<ImageModerationConfig>,
  voteWeight = 1
): ImageDeleteVoteResult {
  const cfg = getDefaultImageModerationConfig(configOverrides);
  const safeMembers = Math.max(0, Math.floor(roomMemberCount));

  // Always allow withdrawing an existing delete vote
  if (record.deleteVoters.has(userId)) {
    record.deleteVoters.delete(userId);
    record.deleteVoterWeights?.delete(userId);
    return {
      ok: true,
      evaluation: evaluateImageModeration(record, safeMembers, nowMs, cfg),
    };
  }

  if (safeMembers < cfg.deleteVoteMinMembers) {
    return {
      ok: false,
      reason: 'min-members',
      evaluation: evaluateImageModeration(record, safeMembers, nowMs, cfg),
    };
  }

  const currentHeartRatio = safeMembers > 0 ? record.hearts.size / safeMembers : 0;
  if (currentHeartRatio >= cfg.heartImmunityRatio) {
    return {
      ok: false,
      reason: 'immune',
      evaluation: evaluateImageModeration(record, safeMembers, nowMs, cfg),
    };
  }

  // Mutual exclusion: casting a delete vote removes any heart from this user
  record.hearts.delete(userId);
  record.deleteVoters.add(userId);
  if (!record.deleteVoterWeights) {
    record.deleteVoterWeights = new Map();
  }
  const safeWeight =
    typeof voteWeight === 'number' && Number.isFinite(voteWeight) && voteWeight >= 1
      ? Math.floor(voteWeight)
      : 1;
  record.deleteVoterWeights.set(userId, safeWeight);
  return {
    ok: true,
    evaluation: evaluateImageModeration(record, safeMembers, nowMs, cfg),
  };
}

export function reconcileImageOnMemberLeave(
  record: ImageModerationRecord,
  departedUserId: string,
  newRoomMemberCount: number,
  nowMs: number,
  configOverrides?: Partial<ImageModerationConfig>
): ImageModerationEvaluation {
  record.deleteVoters.delete(departedUserId);
  record.deleteVoterWeights?.delete(departedUserId);
  return evaluateImageModeration(record, newRoomMemberCount, nowMs, configOverrides);
}

/**
 * Reconciles heart immunity and delete-vote countdown when a member joins a room.
 */
export function reconcileImageOnMemberJoin(
  record: ImageModerationRecord,
  newRoomMemberCount: number,
  nowMs: number,
  configOverrides?: Partial<ImageModerationConfig>
): ImageModerationEvaluation {
  return evaluateImageModeration(record, newRoomMemberCount, nowMs, configOverrides);
}

/**
 * Maps an image's heart state to Anva World's 3 signature Blue shades:
 * - `'immune'` (`#1D4ED8`): popular image (>= 50% room hearts, delete-immune)
 * - `'active'` (`#2563EB`): current user hearted or image has active hearts
 * - `'base'` (`#60A5FA`): subtle default state (0 hearts)
 */
export function resolveHeartBlueTier(
  heartCount: number,
  isSelfHearted: boolean,
  isImmune: boolean
): ImageHeartTier {
  if (isImmune && heartCount > 0) return 'immune';
  if (isSelfHearted || heartCount > 0) return 'active';
  return 'base';
}

export function getHeartBlueHex(tier: ImageHeartTier): string {
  return ANVA_CONFIG.imageModeration.heartBlueShades[tier];
}

/**
 * Checks whether a chibi actor position (px, py) is within interaction proximity of an image rect.
 */
export function isChibiNearImage(
  px: number,
  py: number,
  img: Pick<BoardImageItem, 'x' | 'y' | 'width' | 'height'>,
  proximityPx: number = ANVA_CONFIG.imageModeration.chibiHeartProximityPx
): boolean {
  const x1 = Math.min(img.x, img.x + img.width);
  const y1 = Math.min(img.y, img.y + img.height);
  const x2 = Math.max(img.x, img.x + img.width);
  const y2 = Math.max(img.y, img.y + img.height);
  const dx = px < x1 ? x1 - px : px > x2 ? px - x2 : 0;
  const dy = py < y1 ? y1 - py : py > y2 ? py - y2 : 0;
  return Math.hypot(dx, dy) <= proximityPx;
}
