/**
 * Centralized Anva World configuration.
 * All [ĐỀ XUẤT] defaults are grouped here so product limits and timings can be tuned in one place.
 */

export const DEFAULT_PUBLIC_ROOM_ID = 'ANVA-PUBLIC' as const;

export const PUBLIC_ROOM_IDS = ['ANVA-PUBLIC', 'ANVA-STUDY'] as const;
export type PublicRoomId = (typeof PUBLIC_ROOM_IDS)[number];

export interface PublicRoomMeta {
  id: PublicRoomId;
  nameVi: string;
  nameEn: string;
  descVi: string;
  descEn: string;
}

export const PUBLIC_ROOMS_META: readonly PublicRoomMeta[] = [
  {
    id: 'ANVA-PUBLIC',
    nameVi: 'Phòng ANVA-PUBLIC',
    nameEn: 'ANVA-PUBLIC Room',
    descVi: 'Phòng chung cộng đồng — Không mở micro',
    descEn: 'Shared community room — Mic disabled',
  },
  {
    id: 'ANVA-STUDY',
    nameVi: 'Phòng ANVA-STUDY',
    nameEn: 'ANVA-STUDY Room',
    descVi: 'Phòng học tập chung — Không mở micro',
    descEn: 'Shared study room — Mic disabled',
  },
] as const;

export function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_PUBLIC_ROOM_ID;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
  return cleaned || DEFAULT_PUBLIC_ROOM_ID;
}

export function isPublicRoom(roomId: unknown): boolean {
  if (typeof roomId !== 'string') return true;
  const normalized = roomId.trim().toUpperCase();
  return (PUBLIC_ROOM_IDS as readonly string[]).includes(normalized);
}

export const ANVA_CONFIG = {
  security: {
    spamMaxActions: 5,
    spamWindowMs: 3000,
    spamCooldownMs: 10000,
    accountPasswordMinLength: 8,
    accountPasswordMaxLength: 128,
    roomPasswordMaxAttempts: 5,
    roomPasswordWindowMs: 5 * 60 * 1000,
    roomPasswordMinLength: 4,
    roomPasswordMaxLength: 64,
    publicRoomMaxUsers: 50,
    afkTimeoutMs: 5 * 60 * 1000,
    probationAfkTimeoutMs: 60 * 1000,
    afkWarningBeforeMs: 30 * 1000,
    maxConcurrentSocketsPerIp: 4,
    maxConcurrentSocketsPerUser: 4,
    maxJoinsPerWindow: 8,
    joinRateWindowMs: 60 * 1000,
    maxStrokesPerRoom: 8000,
    maxTextsPerRoom: 500,
    maxShapesPerRoom: 1000,
    maxImagesPerRoom: 300,
    maxBarriersPerRoom: 100,
    maxPrivateRoomsInMemory: 200,
    mediaSealMaxUploadsPerWindow: 60,
    mediaSealWindowMs: 15 * 60 * 1000,
    mediaSealMaxBytesPerIpPerHour: 120 * 1024 * 1024,
    mediaVaultMaxTotalBytes: 1024 * 1024 * 1024,
  },
  persistence: {
    // Stage 2 defaults
    maxSavedPrivateRooms: 1,
    privateRoomTtlMs: 24 * 60 * 60 * 1000,
    maxSavedBoardsPerUser: 20,
    maxSavedBoardBytes: 10 * 1024 * 1024,
    maxTotalSavedBoardsBytesPerUser: 50 * 1024 * 1024,
    publicAutoSaveDebounceMs: 2000,
    privateDraftDebounceMs: 2500,
    privateDraftMaxBytes: 12 * 1024 * 1024,
  },
  roomTools: {
    // Normal-mode pixel eraser down to 1px
    eraserMinSize: 1,
    eraserMaxSize: 64,
    eraserDefaultSize: 16,
    eraserPresets: [2, 12, 28] as readonly number[],
    strokeGroupTimeWindowMs: 2000,
    strokeGroupDistancePx: 120,
    emptyTextAutoDeleteMs: 60000,
    emptyTextSweepIntervalMs: 5000,
    maxBarriersPerUser: 1,
    barrierRevealCooldownMs: 60000,
    barrierRevealDurationMs: 2400,
    barrierProximityTriggerPx: 26,
    defaultCursorVisibility: 'off' as const,
  },
  imageModeration: {
    // Stage 4 defaults ([ĐỀ XUẤT])
    heartImmunityRatio: 0.5,
    deleteVoteMinMembers: 3,
    deleteVoteThresholdRatio: 0.7,
    deleteCountdownMs: 60000,
    chibiHeartProximityPx: 95,
    heartBlueShades: {
      base: '#60A5FA',
      active: '#2563EB',
      immune: '#1D4ED8',
    },
  },
} as const;
