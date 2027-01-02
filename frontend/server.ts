import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';
import { WebSocketServer, WebSocket as RawWebSocket } from 'ws';
import { createAccountApiRouter } from './server/accountAuthRoutes.ts';
import type { PublishNotice, WorldNotice } from './src/types/notification.ts';
import { createNotriCreditRouter } from './server/notriCreditRoute.ts';
import { NotriGmailReceiptService } from './server/notriGmailReceipts.ts';
import { AccountDatabase, type AccountUserRecord } from './server/accountDatabase.ts';
import { verifyFirebaseIdToken } from './server/firebaseTokenVerifier.ts';
import {
  sanitizeBarrierItemPayload,
  sanitizeBoardTitle,
  sanitizeChatText,
  sanitizeColor,
  sanitizeDisplayName,
  sanitizeFiniteNumber,
  sanitizeIdentifierId,
  sanitizeImageItemPayload,
  sanitizeNotriStylePayload,
  sanitizePlainText,
  sanitizeReactionPayload,
  sanitizeReportReason,
  sanitizeRoomId,
  sanitizeSafeUrl,
  sanitizeShapeItemPayload,
  sanitizeStrokeItemPayload,
  sanitizeTextItemPayload,
} from './server/inputSanitizer.ts';
import { AntiIdleBotGuard } from './server/antiBotGuard.ts';
import { PrivateRoomCaptchaManager } from './server/privateRoomCaptcha.ts';
import {
  createAnvaFontRouter,
  resolveAnvaFontDirectoryCandidates,
} from './server/anvaFontLibrary.ts';
import { createProtectedMediaRouter, ProtectedMediaVault } from './server/protectedMediaVault.ts';
import {
  disposeNsfwWorker,
  screenImageBufferForNsfw,
  warmupNsfwModels,
} from './server/nsfwFilter.ts';
import { RIFT_TICK_MS, RiftArenaEngine } from './server/riftArenaEngine.ts';
import {
  createRiftSessionId,
  signRiftCloudTicket,
  verifyRiftResultReceipt,
} from './server/riftCloudAuth.ts';
import { encodeRiftDeltaBinary } from './src/utils/riftBinaryCodec.ts';
import {
  RIFT_BIN_OP_EJECT,
  RIFT_BIN_OP_INPUT,
  RIFT_BIN_OP_LEAVE,
  RIFT_BIN_OP_PING,
  RIFT_BIN_OP_RESPAWN,
  RIFT_BIN_OP_SPLIT,
  RIFT_RETURN_DEFAULT_X,
  RIFT_RETURN_DEFAULT_Y,
  RIFT_RETURN_MAX_X,
  RIFT_RETURN_MAX_Y,
  RIFT_RETURN_MIN_X,
  RIFT_RETURN_MIN_Y,
} from './src/types/rift.ts';
import {
  isProtectedMediaEnvelope,
  openEnvelopeString,
  parseDataImageUrl,
  unpackProtectedMediaBytes,
} from './src/utils/protectedImageCodec.ts';
import { PublicRoomPersistenceManager } from './server/publicRoomPersistence.ts';
import { FixedWindowAttemptLimiter, SlidingWindowCooldownLimiter } from './server/rateLimiter.ts';
import { resolveSocketClientIp } from './server/clientIp.ts';
import {
  normalizeClientDeviceId,
  resolveGuestDeviceUserId,
} from './server/singleSession.ts';
import {
  fetchSoundCloudPlaylist,
  fetchSpotifyPlaylist,
  formatTrackDisplayTitle,
  resolveMusicTrackMetadata,
  resolvePlaylistTrackStream,
  resolveSoundCloudShortlink,
} from './server/musicResolver.ts';
import {
  createApiBotGuardMiddleware,
  createScannerTrapMiddleware,
  createSecurityHeadersMiddleware,
  evaluateAutomatedClientHeaders,
} from './server/scannerDefense.ts';
import { ANVA_CONFIG, isPublicRoom, PUBLIC_ROOM_IDS } from './src/config/anvaConfig.ts';
import type {
  AuthorBoardSlice,
  BarrierZoneItem,
  BoardImageItem,
  ChatMessage,
  ChibiUser,
  ClientMoveActionPacket,
  CursorPacket,
  CursorVisibilityMode,
  DailyImageQuota,
  ImageInteractionState,
  InfoCenterNotice,
  MusicPlatform,
  NotriStyleConfig,
  PlaylistPlayMode,
  PlaylistTrackEntry,
  PositionPacket,
  ProActivityMode,
  ProLiveChatMessage,
  ProLiveCursorPacket,
  ProLiveToolStatus,
  ProLiveViewer,
  ReactionBurst,
  RoomMusicState,
  RoomMusicTrack,
  RoomSnapshot,
  ShapeItem,
  StrokeGroupModerationState,
  StrokeItem,
  SummonRequestPayload,
  TextItem,
  WorldPositionEntry,
} from './src/types/board.ts';
import {
  clampRectToWorld,
  mergeAuthorBoardSlice,
  resolveRoomHost,
} from './src/utils/boardSyncLogic.ts';
import { sanitizeInfoCenterNotice } from './src/utils/infoCenter.ts';
import {
  evaluateSkipVotes,
  parseMusicUrl,
  ROOM_MUSIC_MAX_QUEUE,
} from './src/utils/roomMusicLogic.ts';
import {
  formatCooldownVietnamese,
  getNotriVoteWeight,
  hasNotriAccess,
  LOGGED_IN_PUBLIC_WINDOW_IMAGE_LIMIT,
  NOTRI_PRO_PUBLIC_WINDOW_IMAGE_LIMIT,
  NOTRI_PUBLIC_WINDOW_IMAGE_LIMIT,
  REGULAR_DAILY_IMAGE_LIMIT,
  resolveImageQuotaPolicy,
  validateAvatarDataUrl,
} from './src/utils/notriLogic.ts';
import { getXpGainPerMinute } from './src/utils/levelSystem.ts';
import {
  EASTER_EGG_TOTAL,
  getEasterEgg,
  parseEasterChatCommand,
} from './src/data/easterEggs.ts';
import {
  normalizeClientCursorVisibility,
  shouldAutoDeleteEmptyText,
  shouldEmitOwnCursor,
  shouldForwardCursorToRecipient,
  syncTextEmptyTimestamp,
} from './src/utils/stage3ToolsLogic.ts';
import {
  createImageModerationRecord,
  evaluateImageModeration,
  reconcileImageOnMemberJoin,
  reconcileImageOnMemberLeave,
  serializeImageModerationRecord,
  toggleImageDeleteVote,
  toggleImageHeart,
  type ImageModerationConfig,
  type ImageModerationEvaluation,
  type ImageModerationRecord,
} from './src/utils/stage4ImageLogic.ts';
import {
  buildWorldPositionsPacket,
  SERVER_POSITION_TICK_MS,
  validateServerPositionPacket,
} from './src/utils/mmorpgNet.ts';
import {
  advanceServerActorMotion,
  createServerActorMotionState,
  processClientMoveAction,
  type ServerActorMotionState,
} from './src/utils/serverMoveProcessor.ts';
import {
  findNearestWalkablePoint,
  INFO_CENTER_OBSTACLES,
  isInsideInfoCenterAfkZone,
} from './src/utils/worldCollision.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface ProLiveSessionState {
  artistId: string;
  viewers: Map<string, ProLiveViewer>;
  messages: ProLiveChatMessage[];
  cursor: ProLiveCursorPacket | null;
  toolStatus: ProLiveToolStatus | null;
  canvasWidth: number;
  canvasHeight: number;
}

interface ServerPlaylistRuntime {
  playlistName: string;
  playMode: PlaylistPlayMode;
  tracks: PlaylistTrackEntry[];
  order: number[];
  cursor: number;
}

interface ServerRoomState {
  roomId: string;
  title: string;
  strokes: StrokeItem[];
  texts: TextItem[];
  images: BoardImageItem[];
  shapes: ShapeItem[];
  barriers: BarrierZoneItem[];
  infoCenter: InfoCenterNotice | null;
  users: Map<string, ChibiUser>;
  motionStates: Map<string, ServerActorMotionState>;
  socketToUserId: Map<string, string>;
  socketCursorVisibility: Map<string, CursorVisibilityMode>;
  dirtyPositions: Map<string, WorldPositionEntry>;
  summonCooldowns: Map<string, number>;
  teleportCooldowns: Map<string, number>;
  targetedUserId: string | null;
  firstUserId: string | null;
  hostId: string | null;
  chatMessages: ChatMessage[];
  imageInteractions: Map<string, ImageModerationRecord>;
  imageDeleteTimers: Map<string, ReturnType<typeof setTimeout>>;
  strokeGroupInteractions: Map<string, ImageModerationRecord>;
  strokeGroupDeleteTimers: Map<string, ReturnType<typeof setTimeout>>;
  proPreviews: Map<string, { dataUrl: string; updatedAt: number; canvasWidth: number; canvasHeight: number }>;
  proSessions: Map<string, ProLiveSessionState>;
  musicCurrentTrack: RoomMusicTrack | null;
  musicQueue: RoomMusicTrack[];
  musicStartedAt: number | null;
  musicSkipVoters: Set<string>;
  musicPlaylistSkipVoters: Set<string>;
  musicPlaylistRuntimes: Map<string, ServerPlaylistRuntime>;
  musicAdvancingKey: string | null;
  musicAutoAdvanceTimer: ReturnType<typeof setTimeout> | null;
  musicTrackStatuses: Map<string, 'queued' | 'playing' | 'skipped' | 'ended'>;
  riftArena: RiftArenaEngine | null;
  riftTickTimer: ReturnType<typeof setTimeout> | null;
  riftDeltaSocketIds: Set<string>;
  riftRawSockets: Map<string, { ws: RawWebSocket; sentNetIds: Set<number> }>;
  lastActiveAt: number;
}

function buildPlaylistOrder(length: number, playMode: PlaylistPlayMode): number[] {
  const order = Array.from({ length }, (_, idx) => idx);
  if (playMode === 'random') {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
  }
  return order;
}

const SUMMON_COOLDOWN_MS = 30_000;
const TELEPORT_COOLDOWN_MS = 10_000;
const DEFAULT_CHAT_CLEAR_INTERVAL_MS = 60 * 60 * 1000;
const BARRIER_LOCKED_MESSAGE = 'Tính năng kết giới hiện đang tạm khóa.';

const rooms = new Map<string, ServerRoomState>();

function getOrCreateRoom(
  roomId: string,
  publicPersistence?: PublicRoomPersistenceManager,
  accountDb?: AccountDatabase
): ServerRoomState {
  const cleanId = sanitizeRoomId(roomId);
  let room = rooms.get(cleanId);
  if (!room) {
    room = {
      roomId: cleanId,
      title: 'Anva World',
      strokes: [],
      texts: [],
      images: [],
      shapes: [],
      barriers: [],
      infoCenter: null,
      users: new Map(),
      motionStates: new Map(),
      socketToUserId: new Map(),
      socketCursorVisibility: new Map(),
      dirtyPositions: new Map(),
      summonCooldowns: new Map(),
      teleportCooldowns: new Map(),
      targetedUserId: null,
      firstUserId: null,
      hostId: null,
      chatMessages: [],
      imageInteractions: new Map(),
      imageDeleteTimers: new Map(),
      strokeGroupInteractions: new Map(),
      strokeGroupDeleteTimers: new Map(),
      proPreviews: new Map(),
      proSessions: new Map(),
      musicCurrentTrack: null,
      musicQueue: [],
      musicStartedAt: null,
      musicSkipVoters: new Set(),
      musicPlaylistSkipVoters: new Set(),
      musicPlaylistRuntimes: new Map(),
      musicAdvancingKey: null,
      musicAutoAdvanceTimer: null,
      musicTrackStatuses: new Map(),
      riftArena: null,
      riftTickTimer: null,
      riftDeltaSocketIds: new Set(),
      riftRawSockets: new Map(),
      lastActiveAt: Date.now(),
    };
    if (publicPersistence && isPublicRoom(cleanId)) {
      publicPersistence.hydrateRoom(room);
    }
    if (accountDb) {
      const savedHearts = accountDb.loadRoomImageHearts(cleanId);
      for (const [imageId, entries] of Object.entries(savedHearts)) {
        const rec = createImageModerationRecord(
          imageId,
          accountDb.countImageReports(cleanId, imageId)
        );
        for (const entry of entries) {
          rec.hearts.set(entry.userId, entry.userName);
        }
        room.imageInteractions.set(imageId, rec);
      }
    }
    rooms.set(cleanId, room);
  }
  return room;
}

function getUserVoteWeight(user?: ChibiUser | null): number {
  if (!user) return 1;
  return getNotriVoteWeight(user.name, {
    isNotri: user.isNotri,
    isNotriPro: user.isNotriPro,
  });
}

function buildRoomVoteWeights(room: ServerRoomState): Map<string, number> {
  const weights = new Map<string, number>();
  for (const [uid, user] of room.users.entries()) {
    weights.set(uid, getUserVoteWeight(user));
  }
  return weights;
}

function serializeRoomMusicState(room: ServerRoomState): RoomMusicState {
  const memberCount = Math.max(1, room.users.size);
  const voterWeights = buildRoomVoteWeights(room);
  const skipVote = room.musicCurrentTrack
    ? evaluateSkipVotes(
        room.musicCurrentTrack.id,
        room.musicSkipVoters,
        memberCount,
        'active',
        voterWeights
      )
    : null;
  const playlistSkipVote = room.musicCurrentTrack?.isPlaylist
    ? evaluateSkipVotes(
        room.musicCurrentTrack.id,
        room.musicPlaylistSkipVoters,
        memberCount,
        'active',
        voterWeights
      )
    : null;
  const trackStatuses: Record<string, 'queued' | 'playing' | 'skipped' | 'ended'> = {};
  for (const [tid, status] of room.musicTrackStatuses.entries()) {
    trackStatuses[tid] = status;
  }
  return {
    currentTrack: room.musicCurrentTrack,
    queue: room.musicQueue,
    startedAt: room.musicStartedAt,
    skipVote,
    playlistSkipVote,
    trackStatuses,
  };
}

function getStrokeGroupKey(stroke: Pick<StrokeItem, 'id' | 'groupId'>): string {
  return stroke.groupId || `grp_${stroke.id}`;
}

function serializeStrokeGroupModeration(
  rec: ImageModerationRecord,
  memberCount: number
): StrokeGroupModerationState {
  const s = serializeImageModerationRecord(rec, memberCount);
  return {
    groupId: rec.imageId,
    deleteVoterIds: s.deleteVoterIds,
    deleteVoteCount: s.deleteVoteCount,
    roomMemberCount: s.roomMemberCount,
    deleteVoteRatio: s.deleteVoteRatio,
    deleteCountdownEndsAt: s.deleteCountdownEndsAt,
  };
}

function serializeRoom(room: ServerRoomState): RoomSnapshot {
  const imageInteractions: Record<string, ImageInteractionState> = {};
  for (const im of room.images) {
    const rec = room.imageInteractions.get(im.id);
    if (rec) {
      imageInteractions[im.id] = serializeImageModerationRecord(rec, room.users.size);
    }
  }
  const strokeGroupModerations: Record<string, StrokeGroupModerationState> = {};
  for (const [groupId, rec] of room.strokeGroupInteractions.entries()) {
    strokeGroupModerations[groupId] = serializeStrokeGroupModeration(rec, room.users.size);
  }
  return {
    roomId: room.roomId,
    title: room.title,
    strokes: room.strokes,
    texts: room.texts,
    images: room.images,
    shapes: room.shapes,
    barriers: room.barriers,
    infoCenter: room.infoCenter,
    users: Array.from(room.users.values()),
    targetedUserId: room.targetedUserId,
    hostId: room.hostId,
    firstUserId: room.firstUserId,
    chatMessages: room.chatMessages.slice(-60),
    imageInteractions,
    strokeGroupModerations,
    musicState: serializeRoomMusicState(room),
  };
}

function getUserIdForSocket(room: ServerRoomState, socketId: string): string {
  return room.socketToUserId.get(socketId) || socketId;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(createSecurityHeadersMiddleware());
  app.use(createScannerTrapMiddleware());

  const accountDb = new AccountDatabase();
  const guestIdSalt = (
    process.env.APP_AUTH_SECRET ||
    process.env.VPS_AUTH_SECRET ||
    crypto.randomBytes(16).toString('hex')
  ).trim();
  let gmailReceiptService: NotriGmailReceiptService | null = null;
  const mediaVault = new ProtectedMediaVault(accountDb);
  const publicPersistence = new PublicRoomPersistenceManager(accountDb);
  const spamLimiter = new SlidingWindowCooldownLimiter();
  const roomPasswordLimiter = new FixedWindowAttemptLimiter();
  const privateRoomCaptcha = new PrivateRoomCaptchaManager();
  const requirePrivateRoomCaptcha = process.env.ANVA_DISABLE_PRIVATE_ROOM_CAPTCHA !== 'true';

  const handleShutdownFlush = (signal: string) => {
    try {
      gmailReceiptService?.stop();
      publicPersistence.flushAll();
      accountDb.close();
    } catch {
      // best effort flush on exit
    }
    process.exit(signal === 'SIGINT' ? 0 : 0);
  };
  process.once('SIGINT', () => handleShutdownFlush('SIGINT'));
  process.once('SIGTERM', () => handleShutdownFlush('SIGTERM'));

  setInterval(() => {
    const now = Date.now();
    spamLimiter.cleanup(now);
    roomPasswordLimiter.cleanup(now);
    privateRoomCaptcha.cleanup(now);
  }, 5 * 60 * 1000).unref?.();

  const envSocketOrigins = (
    process.env.ALLOWED_ORIGINS ||
    process.env.VPS_ALLOWED_ORIGINS ||
    ''
  )
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const appUrlOrigin = (() => {
    const raw = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
    if (!raw) return null;
    try {
      return new URL(raw).origin;
    } catch {
      return null;
    }
  })();
  const allowedSocketOrigins = Array.from(
    new Set([...envSocketOrigins, ...(appUrlOrigin ? [appUrlOrigin] : [])])
  );
  const allowedSocketOriginSet = new Set(allowedSocketOrigins);
  if (allowedSocketOriginSet.size === 0 && process.env.NODE_ENV === 'production') {
    console.warn(
      '[security] ALLOWED_ORIGINS / APP_URL is empty; Socket.IO will only accept same-host origins.'
    );
  }

  const isSocketOriginAllowed = (
    origin: string | undefined,
    hostHeader: string | undefined
  ): boolean => {
    if (!origin) return true;
    const normalized = origin.trim().replace(/\/+$/, '');
    if (allowedSocketOriginSet.size > 0) {
      return allowedSocketOriginSet.has(normalized);
    }
    if (!hostHeader) return false;
    try {
      const parsed = new URL(normalized);
      return parsed.host === hostHeader.trim();
    } catch {
      return false;
    }
  };

  const httpServer = http.createServer(app);
  // Disable TCP Nagle's algorithm & enable keep-alive so 30Hz Rift frames never stall in kernel buffers
  httpServer.on('connection', (tcpSocket) => {
    tcpSocket.setNoDelay(true);
    tcpSocket.setKeepAlive(true, 15_000);
  });

  const io = new Server(httpServer, {
    perMessageDeflate: false, // Zero zlib compression delay on low-latency WebSocket frames
    destroyUpgrade: false, // Allow dedicated raw `/ws-rift` fast-lane WebSocket upgrades alongside Socket.IO
    cors: {
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        const normalized = origin.trim().replace(/\/+$/, '');
        if (allowedSocketOriginSet.size > 0) {
          callback(null, allowedSocketOriginSet.has(normalized));
          return;
        }
        callback(null, false);
      },
    },
    allowRequest: (req, callback) => {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
      const host = typeof req.headers.host === 'string' ? req.headers.host : undefined;
      if (!isSocketOriginAllowed(origin, host)) {
        callback('Origin not allowed', false);
        return;
      }
      const botCheck = evaluateAutomatedClientHeaders(req.headers, { isSocketHandshake: true });
      if (botCheck.blocked) {
        console.warn(`[security] blocked Socket.IO handshake (${botCheck.reason})`);
        callback('Client not allowed', false);
        return;
      }
      callback(null, true);
    },
    maxHttpBufferSize: 16 * 1024 * 1024, // Support imported board images up to 16MB
  });

  const privateRoomTtlMs = (() => {
    const envVal = Number(process.env.ANVA_PRIVATE_ROOM_TTL_MS);
    return Number.isFinite(envVal) && envVal >= 100
      ? Math.floor(envVal)
      : ANVA_CONFIG.persistence.privateRoomTtlMs;
  })();

  const maxPrivateRoomsInMemory = (() => {
    const envVal = Number(process.env.ANVA_MAX_PRIVATE_ROOMS);
    return Number.isFinite(envVal) && envVal >= 1
      ? Math.floor(envVal)
      : ANVA_CONFIG.security.maxPrivateRoomsInMemory;
  })();

  const evictExpiredPrivateRooms = (nowMs = Date.now()): number => {
    let evicted = 0;
    for (const [id, room] of Array.from(rooms.entries())) {
      if (isPublicRoom(id)) continue;
      if (room.users.size > 0) continue;
      if (nowMs - room.lastActiveAt < privateRoomTtlMs) continue;
      for (const timer of room.imageDeleteTimers.values()) {
        clearTimeout(timer);
      }
      room.imageDeleteTimers.clear();
      for (const timer of room.strokeGroupDeleteTimers.values()) {
        clearTimeout(timer);
      }
      room.strokeGroupDeleteTimers.clear();
      if (room.musicAutoAdvanceTimer) {
        clearTimeout(room.musicAutoAdvanceTimer);
        room.musicAutoAdvanceTimer = null;
      }
      rooms.delete(id);
      accountDb.deleteImageHeartsForRoom(id);
      mediaVault.purgeRoomMedia(id);
      evicted += 1;
    }
    return evicted;
  };

  const countPrivateRoomsInMemory = (): number => {
    let count = 0;
    for (const id of rooms.keys()) {
      if (!isPublicRoom(id)) count += 1;
    }
    return count;
  };

  const publicRoomMaxUsers = (() => {
    const envVal = Number(process.env.ANVA_PUBLIC_ROOM_MAX_USERS);
    return Number.isFinite(envVal) && envVal >= 1
      ? Math.floor(envVal)
      : ANVA_CONFIG.security.publicRoomMaxUsers;
  })();

  const antiBotGuard = new AntiIdleBotGuard({
    afkTimeoutMs: (() => {
      const v = Number(process.env.ANVA_AFK_TIMEOUT_MS);
      return Number.isFinite(v) && v >= 150 ? Math.floor(v) : ANVA_CONFIG.security.afkTimeoutMs;
    })(),
    probationAfkTimeoutMs: (() => {
      const v = Number(process.env.ANVA_PROBATION_AFK_MS);
      return Number.isFinite(v) && v >= 100
        ? Math.floor(v)
        : ANVA_CONFIG.security.probationAfkTimeoutMs;
    })(),
    afkWarningBeforeMs: (() => {
      const v = Number(process.env.ANVA_AFK_WARNING_MS);
      return Number.isFinite(v) && v >= 0
        ? Math.floor(v)
        : ANVA_CONFIG.security.afkWarningBeforeMs;
    })(),
    maxConcurrentSocketsPerIp: (() => {
      const v = Number(process.env.ANVA_MAX_SOCKETS_PER_IP);
      return Number.isFinite(v) && v >= 1 ? Math.floor(v) : 10;
    })(),
    maxJoinsPerWindow: (() => {
      const v = Number(process.env.ANVA_MAX_JOINS_PER_WINDOW);
      return Number.isFinite(v) && v >= 1
        ? Math.floor(v)
        : ANVA_CONFIG.security.maxJoinsPerWindow;
    })(),
  });

  interface SocketActivitySession {
    socket: import('socket.io').Socket;
    ip: string;
    connectedAt: number;
    lastActivityAt: number;
    realActionCount: number;
    warningSent: boolean;
    kickedForAfk: boolean;
    superseded: boolean;
    supersede?: (incomingRoomId: string) => void;
    joinedRoomId: string | null;
    accountUserId: string | null;
  }
  const activeSessions = new Map<string, SocketActivitySession>();
  const activeUserSockets = new Map<string, Set<string>>();

  const supersedeOtherSocketsForUser = (
    userId: string,
    keepSocketId: string,
    targetRoomId: string
  ): number => {
    const victims = new Set<string>();
    for (const room of rooms.values()) {
      for (const [sid, uid] of room.socketToUserId.entries()) {
        if (uid === userId && sid !== keepSocketId) {
          victims.add(sid);
        }
      }
    }
    let supersededCount = 0;
    for (const victimSocketId of victims) {
      const victimSession = activeSessions.get(victimSocketId);
      if (victimSession?.supersede) {
        victimSession.supersede(targetRoomId);
        supersededCount += 1;
      }
    }
    return supersededCount;
  };
  const maxConcurrentSocketsPerUser = (() => {
    const v = Number(process.env.ANVA_MAX_SOCKETS_PER_USER);
    return Number.isFinite(v) && v >= 1
      ? Math.floor(v)
      : ANVA_CONFIG.security.maxConcurrentSocketsPerUser;
  })();

  const registerUserSocket = (userId: string, socketId: string): boolean => {
    let set = activeUserSockets.get(userId);
    if (!set) {
      set = new Set();
      activeUserSockets.set(userId, set);
    }
    if (!set.has(socketId) && set.size >= maxConcurrentSocketsPerUser) {
      return false;
    }
    set.add(socketId);
    return true;
  };

  const unregisterUserSocket = (userId: string | null, socketId: string): void => {
    if (!userId) return;
    const set = activeUserSockets.get(userId);
    if (!set) return;
    set.delete(socketId);
    if (set.size === 0) activeUserSockets.delete(userId);
  };

  const GENUINE_ACTIVITY_EVENTS = new Set([
    'stroke:add',
    'stroke:update',
    'stroke:delete',
    'stroke:batch-delete',
    'stroke:move-batch',
    'text:upsert',
    'text:delete',
    'shape:upsert',
    'shape:delete',
    'image:upsert',
    'image:delete',
    'image:heart',
    'image:vote-delete',
    'barrier:upsert',
    'barrier:delete',
    'actor:move-action',
    'pos:update',
    'chat:send',
    'music:add',
    'music:vote-skip',
    'reaction:send',
    'avatar:update',
    'notri:update-style',
    'pro:status',
    'pro:preview',
    'pro:cursor',
    'rift:join',
    'rift:leave',
    'rift:input',
    'rift:split',
    'rift:eject',
    'rift:respawn',
    'pro:live-chat',
    'pro:spectate-leave',
    'magic:summon-cast',
    'magic:teleport',
  ]);

  const publishNotice: PublishNotice = (recipientId, kind, message) => {
    const item = accountDb.addNotification(recipientId, kind, message);
    for (const client of io.sockets.sockets.values()) client.data.deliverNotice?.(recipientId, item);
  };
  gmailReceiptService = new NotriGmailReceiptService(accountDb, publishNotice, process.env, fetch, (user) => {
    for (const client of io.sockets.sockets.values()) client.data.refreshNotri?.(user);
  });
  gmailReceiptService.start();

  // Signed machine-to-machine routes with dedicated HMAC authentication (mounted before browser bot guard)
  const riftCloudWsUrl = (process.env.RIFT_CLOUD_WS_URL || '').trim();
  const riftCloudSecret = (process.env.RIFT_CLOUD_SECRET || '').trim();
  const isRiftCloudEnabled = Boolean(riftCloudWsUrl && riftCloudSecret.length >= 16);

  app.post('/api/internal/rift-result', express.json({ limit: '64kb' }), (req, res) => {
    if (riftCloudSecret.length < 16) {
      res.status(503).json({ ok: false, error: 'Rift Cloud result reporting is not configured.' });
      return;
    }
    const receipt = typeof req.body?.receipt === 'string' ? req.body.receipt : '';
    const verified = verifyRiftResultReceipt(receipt, riftCloudSecret);
    if (!verified) {
      res.status(401).json({ ok: false, error: 'Invalid or expired Rift result receipt.' });
      return;
    }
    const saved = accountDb.recordRiftSessionResult(verified);
    res.json({ ok: true, inserted: saved.inserted, stats: saved.stats });
  });

  app.use(createNotriCreditRouter(accountDb, (user) => {
    for (const client of io.sockets.sockets.values()) client.data.refreshNotri?.(user);
    if (user.notriExpiresAt) {
      const date = new Date(user.notriExpiresAt).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
      publishNotice(user.id, 'notri', 'Thanh toán thành công. NOTRI có hiệu lực đến ' + date + '.');
    }
  }));
  setInterval(() => {
    for (const client of io.sockets.sockets.values()) client.data.refreshNotri?.();
  }, 15_000).unref();
  const anvaFontCandidates = resolveAnvaFontDirectoryCandidates(
    __dirname,
    process.env,
    accountDb.getDbPath()
  );
  const anvaFontRouter = createAnvaFontRouter(anvaFontCandidates);
  // Public font asset route mounted before `/api` bot guard & WAF rules
  app.use('/anva-fonts', anvaFontRouter);

  app.use('/api', createApiBotGuardMiddleware());

  app.get('/api/rift/stats', (req, res) => {
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const user = token ? accountDb.verifySessionToken(token) : null;
    if (!user) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }
    res.json({
      ok: true,
      stats: accountDb.getRiftPlayerStats(user.id),
      recentSessions: accountDb.getRiftRecentSessions(user.id, 10),
    });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/rooms/public-status', (_req, res) => {
    res.json({
      maxUsers: publicRoomMaxUsers,
      rooms: PUBLIC_ROOM_IDS.map((id) => ({
        roomId: id,
        userCount: rooms.get(id)?.users.size ?? 0,
        maxUsers: publicRoomMaxUsers,
      })),
    });
  });

  app.use('/api/fonts', anvaFontRouter);
  app.use('/api/media', createProtectedMediaRouter(mediaVault));
  app.use('/api', createAccountApiRouter(accountDb, undefined, privateRoomCaptcha, publishNotice, gmailReceiptService));
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  const imageModConfig: Partial<ImageModerationConfig> = (() => {
    const envCountdown = Number(process.env.ANVA_IMAGE_DELETE_COUNTDOWN_MS);
    return {
      deleteCountdownMs:
        Number.isFinite(envCountdown) && envCountdown >= 150
          ? envCountdown
          : ANVA_CONFIG.imageModeration.deleteCountdownMs,
    };
  })();

  const getOrCreateImageInteraction = (
    room: ServerRoomState,
    imageId: string
  ): ImageModerationRecord => {
    let rec = room.imageInteractions.get(imageId);
    if (!rec) {
      rec = createImageModerationRecord(
        imageId,
        accountDb.countImageReports(room.roomId, imageId)
      );
      room.imageInteractions.set(imageId, rec);
    }
    return rec;
  };

  const clearImageInteraction = (room: ServerRoomState, imageId: string) => {
    const existingTimer = room.imageDeleteTimers.get(imageId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      room.imageDeleteTimers.delete(imageId);
    }
    room.imageInteractions.delete(imageId);
  };

  const pruneOrphanImageInteractions = (room: ServerRoomState) => {
    const activeIds = new Set(room.images.map((im) => im.id));
    for (const imageId of Array.from(room.imageInteractions.keys())) {
      if (!activeIds.has(imageId)) {
        clearImageInteraction(room, imageId);
      }
    }
  };

  const guestImageTtlMs = (() => {
    const envVal = Number(process.env.ANVA_GUEST_IMAGE_TTL_MS);
    return Number.isFinite(envVal) && envVal >= 100
      ? Math.floor(envVal)
      : 24 * 60 * 60 * 1000;
  })();

  const purgeExpiredGuestImages = (room: ServerRoomState, nowMs = Date.now()): number => {
    if (room.images.length === 0) return 0;
    const expired: BoardImageItem[] = [];
    room.images = room.images.filter((im) => {
      if (typeof im.expiresAt === 'number' && im.expiresAt > 0 && im.expiresAt <= nowMs) {
        expired.push(im);
        return false;
      }
      return true;
    });
    if (expired.length === 0) return 0;
    for (const im of expired) {
      mediaVault.deleteByUrl(im.src);
      clearImageInteraction(room, im.id);
      accountDb.deleteImageHearts(room.roomId, im.id);
      io.to(room.roomId).emit('image:delete', im.id);
    }
    publicPersistence.scheduleSave(room);
    return expired.length;
  };

  const getOrCreateStrokeGroupInteraction = (
    room: ServerRoomState,
    groupId: string
  ): ImageModerationRecord => {
    let rec = room.strokeGroupInteractions.get(groupId);
    if (!rec) {
      rec = createImageModerationRecord(groupId, 0);
      room.strokeGroupInteractions.set(groupId, rec);
    }
    return rec;
  };

  const clearStrokeGroupInteraction = (room: ServerRoomState, groupId: string) => {
    const existingTimer = room.strokeGroupDeleteTimers.get(groupId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      room.strokeGroupDeleteTimers.delete(groupId);
    }
    room.strokeGroupInteractions.delete(groupId);
  };

  const pruneOrphanStrokeGroupInteractions = (room: ServerRoomState) => {
    const activeGroups = new Set(
      room.strokes.filter((s) => s.tool !== 'eraser').map((s) => getStrokeGroupKey(s))
    );
    for (const groupId of Array.from(room.strokeGroupInteractions.keys())) {
      if (!activeGroups.has(groupId)) {
        clearStrokeGroupInteraction(room, groupId);
      }
    }
  };

  const syncStrokeGroupModerationAndBroadcast = (
    room: ServerRoomState,
    groupId: string,
    evaluation: ImageModerationEvaluation
  ) => {
    const existingTimer = room.strokeGroupDeleteTimers.get(groupId);
    const endsAt = evaluation.state.deleteCountdownEndsAt;

    if (endsAt === null) {
      if (existingTimer) {
        clearTimeout(existingTimer);
        room.strokeGroupDeleteTimers.delete(groupId);
      }
    } else if (!existingTimer || evaluation.countdownChanged) {
      if (existingTimer) {
        clearTimeout(existingTimer);
        room.strokeGroupDeleteTimers.delete(groupId);
      }
      const delayMs = Math.max(40, endsAt - Date.now());
      const targetRoomId = room.roomId;
      const timer = setTimeout(() => {
        const liveRoom = rooms.get(targetRoomId);
        if (!liveRoom) return;
        liveRoom.strokeGroupDeleteTimers.delete(groupId);
        const matchingIds = liveRoom.strokes
          .filter((s) => s.tool !== 'eraser' && getStrokeGroupKey(s) === groupId)
          .map((s) => s.id);
        const liveRec = liveRoom.strokeGroupInteractions.get(groupId);
        if (matchingIds.length === 0 || !liveRec) {
          clearStrokeGroupInteraction(liveRoom, groupId);
          return;
        }
        const finalEval = evaluateImageModeration(
          liveRec,
          liveRoom.users.size,
          Date.now(),
          imageModConfig
        );
        if (finalEval.state.deleteCountdownEndsAt !== null) {
          const deleteSet = new Set(matchingIds);
          liveRoom.strokes = liveRoom.strokes.filter((s) => !deleteSet.has(s.id));
          clearStrokeGroupInteraction(liveRoom, groupId);
          publicPersistence.scheduleSave(liveRoom);
          io.to(targetRoomId).emit('stroke:delete-batch', { ids: matchingIds });
          io.to(targetRoomId).emit('stroke-group:moderation-deleted', {
            groupId,
            ids: matchingIds,
          });
        } else {
          io.to(targetRoomId).emit(
            'stroke-group:moderation-updated',
            serializeStrokeGroupModeration(liveRec, liveRoom.users.size)
          );
        }
      }, delayMs);
      timer.unref?.();
      room.strokeGroupDeleteTimers.set(groupId, timer);
    }

    const rec = room.strokeGroupInteractions.get(groupId);
    if (rec) {
      io.to(room.roomId).emit(
        'stroke-group:moderation-updated',
        serializeStrokeGroupModeration(rec, room.users.size)
      );
    }
  };

  const syncImageModerationAndBroadcast = (
    room: ServerRoomState,
    imageId: string,
    evaluation: ImageModerationEvaluation
  ) => {
    const existingTimer = room.imageDeleteTimers.get(imageId);
    const endsAt = evaluation.state.deleteCountdownEndsAt;

    if (endsAt === null) {
      if (existingTimer) {
        clearTimeout(existingTimer);
        room.imageDeleteTimers.delete(imageId);
      }
    } else if (!existingTimer || evaluation.countdownChanged) {
      if (existingTimer) {
        clearTimeout(existingTimer);
        room.imageDeleteTimers.delete(imageId);
      }
      const delayMs = Math.max(40, endsAt - Date.now());
      const targetRoomId = room.roomId;
      const timer = setTimeout(() => {
        const liveRoom = rooms.get(targetRoomId);
        if (!liveRoom) return;
        liveRoom.imageDeleteTimers.delete(imageId);
        const stillExists = liveRoom.images.some((im) => im.id === imageId);
        const liveRec = liveRoom.imageInteractions.get(imageId);
        if (!stillExists || !liveRec) {
          clearImageInteraction(liveRoom, imageId);
          return;
        }
        const finalEval = evaluateImageModeration(
          liveRec,
          liveRoom.users.size,
          Date.now(),
          imageModConfig
        );
        if (finalEval.state.deleteCountdownEndsAt !== null && !finalEval.state.isImmune) {
          const targetImg = liveRoom.images.find((im) => im.id === imageId);
          liveRoom.images = liveRoom.images.filter((im) => im.id !== imageId);
          if (targetImg) {
            mediaVault.deleteByUrl(targetImg.src);
          }
          clearImageInteraction(liveRoom, imageId);
          accountDb.deleteImageHearts(liveRoom.roomId, imageId);
          publicPersistence.scheduleSave(liveRoom);
          io.to(targetRoomId).emit('image:delete', imageId);
          io.to(targetRoomId).emit('image:moderation-deleted', { imageId });
        } else {
          io.to(targetRoomId).emit('image:interaction-updated', finalEval.state);
        }
      }, delayMs);
      timer.unref?.();
      room.imageDeleteTimers.set(imageId, timer);
    }

    io.to(room.roomId).emit('image:interaction-updated', evaluation.state);
  };

  const reconcileRoomImages = (room: ServerRoomState, departedUserId?: string) => {
    const nowMs = Date.now();
    for (const im of room.images) {
      const rec = room.imageInteractions.get(im.id);
      if (!rec) continue;
      const evaluation = departedUserId
        ? reconcileImageOnMemberLeave(rec, departedUserId, room.users.size, nowMs, imageModConfig)
        : reconcileImageOnMemberJoin(rec, room.users.size, nowMs, imageModConfig);
      syncImageModerationAndBroadcast(room, im.id, evaluation);
    }
    for (const [groupId, rec] of Array.from(room.strokeGroupInteractions.entries())) {
      const evaluation = departedUserId
        ? reconcileImageOnMemberLeave(rec, departedUserId, room.users.size, nowMs, imageModConfig)
        : reconcileImageOnMemberJoin(rec, room.users.size, nowMs, imageModConfig);
      syncStrokeGroupModerationAndBroadcast(room, groupId, evaluation);
    }
  };

  const trimMusicStatusHistory = (room: ServerRoomState) => {
    if (room.musicTrackStatuses.size > 100) {
      const keys = Array.from(room.musicTrackStatuses.keys());
      for (const oldKey of keys.slice(0, keys.length - 100)) {
        room.musicTrackStatuses.delete(oldKey);
      }
    }
  };

  const prewarmNextPlaylistSong = (runtime: ServerPlaylistRuntime) => {
    const nextIdx = runtime.cursor + 1;
    if (nextIdx >= runtime.order.length) return;
    const nextEntry = runtime.tracks[runtime.order[nextIdx]];
    if (!nextEntry || nextEntry.playbackYoutubeId) return;
    if (nextEntry.soundcloudUrl && !nextEntry.soundcloudIsPreview && nextEntry.title) return;
    void resolvePlaylistTrackStream(nextEntry).catch(() => {});
  };

  const activateQueuedPlaylistHead = async (room: ServerRoomState, track: RoomMusicTrack) => {
    if (!track.isPlaylist) return;
    const runtime = room.musicPlaylistRuntimes.get(track.id);
    if (!runtime || runtime.order.length === 0) return;
    const entry = runtime.tracks[runtime.order[runtime.cursor]];
    if (!entry) return;
    const meta = await resolvePlaylistTrackStream(entry);
    track.title = meta.title;
    track.artist = meta.artist;
    track.durationSec = meta.durationSec;
    track.playbackYoutubeId = meta.playbackYoutubeId;
    track.fallbackYoutubeIds = meta.fallbackYoutubeIds;
    track.playbackSoundCloudUrl = meta.playbackSoundCloudUrl;
    track.playlistCurrentNumber = runtime.cursor + 1;
    track.activeSongId = `${track.id}_${runtime.cursor}`;
    prewarmNextPlaylistSong(runtime);
  };

  const musicAutoAdvanceBufferMs = (() => {
    const envVal = Number(process.env.ANVA_MUSIC_AUTO_ADVANCE_BUFFER_MS);
    return Number.isFinite(envVal) && envVal >= 0 ? Math.floor(envVal) : 5000;
  })();

  const musicAutoAdvanceOverrideMs = (() => {
    const envVal = Number(process.env.ANVA_MUSIC_AUTO_ADVANCE_OVERRIDE_MS);
    return Number.isFinite(envVal) && envVal >= 200 ? Math.floor(envVal) : null;
  })();

  const musicMinEndMs = (() => {
    const envVal = Number(process.env.ANVA_MUSIC_MIN_END_MS);
    return Number.isFinite(envVal) && envVal >= 0 ? Math.floor(envVal) : 4000;
  })();

  // Dedicated Raw Binary WebSocket Fast-Lane (`/ws-rift`) isolated from room chat/images/Pro previews
  const riftWsTickets = new Map<
    string,
    { roomId: string; userId: string; socketId: string; expiresAt: number }
  >();
  const riftWss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    maxPayload: 2048,
  });

  httpServer.on('upgrade', (req, socket, head) => {
    const rawUrl = req.url || '';
    if (!rawUrl.startsWith('/ws-rift')) return;

    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    const host = typeof req.headers.host === 'string' ? req.headers.host : undefined;
    if (!isSocketOriginAllowed(origin, host)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }

    let ticket = '';
    try {
      const parsed = new URL(rawUrl, `http://${host || 'localhost'}`);
      ticket = parsed.searchParams.get('ticket') || '';
    } catch {
      ticket = '';
    }

    const grant = ticket ? riftWsTickets.get(ticket) : undefined;
    if (grant) riftWsTickets.delete(ticket);
    if (!grant || grant.expiresAt < Date.now()) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    const room = rooms.get(grant.roomId);
    if (!room?.riftArena || !room.riftArena.hasPlayer(grant.userId)) {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    }

    riftWss.handleUpgrade(req, socket, head, (ws) => {
      const prev = room.riftRawSockets.get(grant.socketId);
      if (prev && prev.ws !== ws) {
        try {
          prev.ws.close();
        } catch {
          // ignore close race
        }
      }
      const entry = { ws, sentNetIds: new Set<number>() };
      room.riftRawSockets.set(grant.socketId, entry);

      ws.on('message', (data, isBinary) => {
        if (!room.riftArena) return;
        if (isBinary) {
          const buf = Buffer.isBuffer(data)
            ? data
            : Array.isArray(data)
            ? Buffer.concat(data)
            : Buffer.from(data as ArrayBuffer);
          if (buf.length === 0) return;
          const op = buf.readUInt8(0);
          if (op === RIFT_BIN_OP_PING && buf.length >= 5) {
            if (ws.readyState === RawWebSocket.OPEN) {
              ws.send(buf, { binary: true });
            }
            return;
          }
          if (op === RIFT_BIN_OP_INPUT && buf.length >= 5) {
            room.riftArena.setPlayerInput(grant.userId, buf.readUInt16LE(1), buf.readUInt16LE(3));
            return;
          }
          if (op === RIFT_BIN_OP_SPLIT && buf.length >= 5) {
            room.riftArena.setPlayerInput(grant.userId, buf.readUInt16LE(1), buf.readUInt16LE(3));
            room.riftArena.splitPlayer(grant.userId);
            return;
          }
          if (op === RIFT_BIN_OP_EJECT && buf.length >= 5) {
            room.riftArena.setPlayerInput(grant.userId, buf.readUInt16LE(1), buf.readUInt16LE(3));
            room.riftArena.ejectPlayerMass(grant.userId);
            return;
          }
          if (op === RIFT_BIN_OP_RESPAWN) {
            room.riftArena.respawnPlayer(grant.userId);
            return;
          }
        }
      });

      const cleanupRaw = () => {
        if (room.riftRawSockets.get(grant.socketId) === entry) {
          room.riftRawSockets.delete(grant.socketId);
        }
      };
      ws.on('close', cleanupRaw);
      ws.on('error', cleanupRaw);
    });
  });

  const getRiftChannel = (roomId: string): string => `rift:${roomId}`;

  const closeRiftRawSocket = (room: ServerRoomState, socketId: string): void => {
    const rawEntry = room.riftRawSockets.get(socketId);
    if (!rawEntry) return;
    room.riftRawSockets.delete(socketId);
    try {
      rawEntry.ws.close();
    } catch {
      // ignore close race
    }
  };

  const stopRiftLoopIfEmpty = (room: ServerRoomState): void => {
    if (!room.riftArena) return;
    if (room.riftArena.getHumanCount() > 0) return;
    if (room.riftTickTimer) {
      clearTimeout(room.riftTickTimer);
      room.riftTickTimer = null;
    }
  };

  const ensureRiftArenaRunning = (room: ServerRoomState): RiftArenaEngine => {
    if (!room.riftArena) {
      room.riftArena = new RiftArenaEngine();
    }
    if (!room.riftTickTimer) {
      const channel = getRiftChannel(room.roomId);
      let nextTickAt = performance.now() + RIFT_TICK_MS;

      const runTick = () => {
        room.riftTickTimer = null;
        if (!room.riftArena || room.riftArena.getHumanCount() === 0) {
          stopRiftLoopIfEmpty(room);
          return;
        }
        room.riftArena.step();
        const socketIds = io.sockets.adapter.rooms.get(channel);
        if (socketIds && socketIds.size > 0) {
          for (const sid of socketIds) {
            const uid = room.socketToUserId.get(sid);
            if (!uid) continue;

            // Fast-Lane: dedicated raw binary WebSocket (`/ws-rift`) — ~200–380B pure binary frames!
            const rawEntry = room.riftRawSockets.get(sid);
            if (rawEntry && rawEntry.ws.readyState === RawWebSocket.OPEN) {
              if (rawEntry.ws.bufferedAmount > 4096) {
                continue; // Backpressure protection: skip stale frame without desyncing delta tracker
              }
              const { delta } = room.riftArena.getDeltaForPlayer(uid);
              const binFrame = encodeRiftDeltaBinary(delta, {
                getNetId: (pid) => room.riftArena!.getPlayerNetId(pid),
                sentNetIds: rawEntry.sentNetIds,
              });
              rawEntry.ws.send(binFrame, { binary: true });
              continue;
            }

            const targetSock = io.sockets.sockets.get(sid);
            if (!targetSock) continue;

            if (room.riftDeltaSocketIds.has(sid)) {
              const transport = (targetSock.conn as unknown as { transport?: { writable?: boolean } })
                ?.transport;
              if (transport && transport.writable === false) {
                continue;
              }
              const { delta } = room.riftArena.getDeltaForPlayer(uid);
              targetSock.emit('rift:delta', delta);
            } else {
              const snap = room.riftArena.getSnapshotForPlayer(uid);
              targetSock.emit('rift:state', snap);
            }
          }
        }
        room.riftArena.clearPendingEvents();

        // Drift-compensating 30Hz scheduler (reduces Windows 15.6ms setInterval timer jitter!)
        const now = performance.now();
        nextTickAt += RIFT_TICK_MS;
        if (nextTickAt < now - RIFT_TICK_MS * 2) {
          nextTickAt = now + RIFT_TICK_MS;
        }
        const delayMs = Math.max(1, Math.round(nextTickAt - now));
        const nextTimer = setTimeout(runTick, delayMs);
        nextTimer.unref?.();
        room.riftTickTimer = nextTimer;
      };

      const firstTimer = setTimeout(runTick, RIFT_TICK_MS);
      firstTimer.unref?.();
      room.riftTickTimer = firstTimer;
    }
    return room.riftArena;
  };

  const clearMusicAutoAdvanceTimer = (room: ServerRoomState) => {
    if (room.musicAutoAdvanceTimer) {
      clearTimeout(room.musicAutoAdvanceTimer);
      room.musicAutoAdvanceTimer = null;
    }
  };

  const scheduleMusicAutoAdvance = (room: ServerRoomState) => {
    clearMusicAutoAdvanceTimer(room);
    const current = room.musicCurrentTrack;
    if (!current) return;

    const hasKnownDuration =
      typeof current.durationSec === 'number' &&
      Number.isFinite(current.durationSec) &&
      current.durationSec >= 1 &&
      current.durationSec <= 3600;
    if (!hasKnownDuration && musicAutoAdvanceOverrideMs === null) return;

    const elapsedMs = room.musicStartedAt ? Math.max(0, Date.now() - room.musicStartedAt) : 0;
    const delayMs =
      musicAutoAdvanceOverrideMs !== null
        ? musicAutoAdvanceOverrideMs
        : Math.max(500, (current.durationSec ?? 180) * 1000 + musicAutoAdvanceBufferMs - elapsedMs);

    const targetRoomId = room.roomId;
    const expectedTrackId = current.id;
    const expectedSongId = current.activeSongId;
    const timer = setTimeout(() => {
      const liveRoom = rooms.get(targetRoomId);
      if (!liveRoom) return;
      liveRoom.musicAutoAdvanceTimer = null;
      const liveTrack = liveRoom.musicCurrentTrack;
      if (!liveTrack || liveTrack.id !== expectedTrackId) return;
      if (expectedSongId && liveTrack.activeSongId !== expectedSongId) return;

      // Do not burn YouTube lookups advancing playlists inside an abandoned empty room
      if (liveRoom.users.size === 0) {
        liveRoom.musicTrackStatuses.set(liveTrack.id, 'ended');
        liveRoom.musicPlaylistRuntimes.clear();
        liveRoom.musicCurrentTrack = null;
        liveRoom.musicQueue = [];
        liveRoom.musicStartedAt = null;
        liveRoom.musicSkipVoters.clear();
        liveRoom.musicPlaylistSkipVoters.clear();
        return;
      }

      void advanceRoomMusic(liveRoom, 'ended', 'track');
    }, delayMs);
    timer.unref?.();
    room.musicAutoAdvanceTimer = timer;
  };

  const advanceRoomMusic = async (
    room: ServerRoomState,
    finishedStatus: 'skipped' | 'ended',
    scope: 'track' | 'playlist' = 'track'
  ) => {
    const current = room.musicCurrentTrack;
    if (!current) return;
    const lockKey = `${scope}:${current.activeSongId || current.id}`;
    if (room.musicAdvancingKey === lockKey) return;
    room.musicAdvancingKey = lockKey;
    clearMusicAutoAdvanceTimer(room);

    try {
      // Advance to next song INSIDE the active playlist when skipping 1 song or song ended naturally
      if (scope === 'track' && current.isPlaylist) {
        const runtime = room.musicPlaylistRuntimes.get(current.id);
        if (runtime && runtime.cursor + 1 < runtime.order.length) {
          runtime.cursor += 1;
          const nextEntry = runtime.tracks[runtime.order[runtime.cursor]];
          let meta: {
            title: string;
            artist?: string;
            durationSec?: number;
            playbackYoutubeId?: string;
            fallbackYoutubeIds?: string[];
            playbackSoundCloudUrl?: string;
          };
          try {
            meta = await resolvePlaylistTrackStream(nextEntry);
          } catch {
            meta = {
              title: formatTrackDisplayTitle(nextEntry.title, nextEntry.artist),
              artist: nextEntry.artist || undefined,
              durationSec:
                nextEntry.durationMs && nextEntry.durationMs > 0
                  ? Math.round(nextEntry.durationMs / 1000)
                  : undefined,
              playbackSoundCloudUrl: nextEntry.soundcloudUrl,
            };
          }
          if (room.musicCurrentTrack?.id !== current.id) return;
          room.musicCurrentTrack = {
            ...current,
            title: meta.title,
            artist: meta.artist,
            durationSec: meta.durationSec,
            playbackYoutubeId: meta.playbackYoutubeId,
            fallbackYoutubeIds: meta.fallbackYoutubeIds,
            playbackSoundCloudUrl: meta.playbackSoundCloudUrl,
            playlistCurrentNumber: runtime.cursor + 1,
            activeSongId: `${current.id}_${runtime.cursor}`,
          };
          room.musicStartedAt = Date.now();
          room.musicSkipVoters.clear();
          prewarmNextPlaylistSong(runtime);
          scheduleMusicAutoAdvance(room);
          io.to(room.roomId).emit('music:state', serializeRoomMusicState(room));
          return;
        }
      }

      // Advance to the next queue slot (single track finished/skipped OR entire playlist finished/skipped)
      room.musicTrackStatuses.set(current.id, finishedStatus);
      room.musicPlaylistRuntimes.delete(current.id);
      const nextTrack = room.musicQueue.shift() ?? null;
      if (nextTrack?.isPlaylist && !nextTrack.playbackYoutubeId && !nextTrack.playbackSoundCloudUrl) {
        try {
          await activateQueuedPlaylistHead(room, nextTrack);
        } catch {
          // keep fallback metadata so queue advances cleanly
        }
      }
      room.musicCurrentTrack = nextTrack;
      room.musicStartedAt = nextTrack ? Date.now() : null;
      room.musicSkipVoters.clear();
      room.musicPlaylistSkipVoters.clear();
      if (nextTrack) {
        room.musicTrackStatuses.set(nextTrack.id, 'playing');
        scheduleMusicAutoAdvance(room);
      } else {
        clearMusicAutoAdvanceTimer(room);
      }
      trimMusicStatusHistory(room);
      io.to(room.roomId).emit('music:state', serializeRoomMusicState(room));
    } finally {
      if (room.musicAdvancingKey === lockKey) {
        room.musicAdvancingKey = null;
      }
    }
  };

  const resolveSocketAuthUser = async (rawToken: string): Promise<AccountUserRecord | null> => {
    const clean = (rawToken || '').trim();
    if (!clean) return null;
    const localUser = accountDb.verifySessionToken(clean);
    if (localUser) return localUser;
    // Support Firebase Google Sign-In ID tokens on Socket.IO as well
    if (clean.split('.').length === 3) {
      try {
        const fbIdentity = await verifyFirebaseIdToken(clean);
        if (fbIdentity) {
          return (
            accountDb.getUserByFirebaseUid(fbIdentity.uid) ??
            accountDb.upsertFirebaseUser({
              firebaseUid: fbIdentity.uid,
              email: fbIdentity.email,
              emailVerified: fbIdentity.emailVerified,
              displayName: fbIdentity.displayName,
            })
          );
        }
      } catch {
        return null;
      }
    }
    return null;
  };

  io.on('connection', (socket) => {
    const rawAuthToken =
      typeof socket.handshake.auth?.token === 'string'
        ? socket.handshake.auth.token.trim()
        : '';
    let authenticatedUser: AccountUserRecord | null = rawAuthToken
      ? accountDb.verifySessionToken(rawAuthToken)
      : null;

    type EditableKind = 'stroke' | 'text' | 'image' | 'shape' | 'barrier';
    let joinedRoomId: string | null = null;
    let activeUserId: string = authenticatedUser ? authenticatedUser.id : socket.id;
    let socketDeviceId: string | null = null;
    let socketEditGrant: { kind: EditableKind; id: string } | null = null;
    const authenticatedPrivateRooms = new Set<string>();
    const socketIp = resolveSocketClientIp(socket);
    let trackedAuthUserId: string | null = null;

    if (authenticatedUser) {
      if (!registerUserSocket(authenticatedUser.id, socket.id)) {
        socket.emit('server:bot-blocked', {
          reason: 'user_concurrent_limit',
          message: 'Tài khoản của bạn đang mở quá nhiều kết nối đồng thời. Vui lòng đóng bớt tab rồi thử lại.',
        });
        socket.disconnect(true);
        return;
      }
      trackedAuthUserId = authenticatedUser.id;
    }

    const connectAdmission = antiBotGuard.registerSocketConnect(socketIp, socket.id);
    if (!connectAdmission.allowed) {
      unregisterUserSocket(trackedAuthUserId, socket.id);
      socket.emit('server:bot-blocked', {
        reason: 'concurrent_limit',
        message: 'Quá nhiều kết nối đồng thời từ cùng một mạng. Vui lòng đóng bớt tab rồi thử lại.',
      });
      socket.disconnect(true);
      return;
    }

    const session: SocketActivitySession = {
      socket,
      ip: socketIp,
      connectedAt: Date.now(),
      lastActivityAt: Date.now(),
      realActionCount: 0,
      warningSent: false,
      kickedForAfk: false,
      superseded: false,
      joinedRoomId: null,
      accountUserId: authenticatedUser?.id ?? null,
    };
    activeSessions.set(socket.id, session);

    socket.onAny((eventName: string) => {
      const now = Date.now();
      if (GENUINE_ACTIVITY_EVENTS.has(eventName)) {
        session.lastActivityAt = now;
        session.warningSent = false;
        session.realActionCount += 1;
        antiBotGuard.recordGenuineActivity(socketIp, session.realActionCount, now);
      } else if (eventName === 'pro:spectate') {
        session.lastActivityAt = now;
        session.warningSent = false;
      }
    });

    const getQuotaOwnerKey = (): string =>
      authenticatedUser ? `acct:${authenticatedUser.id}` : `ip:${socketIp}`;

    const buildDailyImageQuota = (
      user?: ChibiUser | null,
      targetRoomId?: string | null
    ): DailyImageQuota => {
      const effectiveRoomId = targetRoomId ?? joinedRoomId;
      const isPrivateRoom = Boolean(effectiveRoomId && !isPublicRoom(effectiveRoomId));
      const policy = resolveImageQuotaPolicy({
        isPrivateRoom,
        isAdmin: isAdminSession(),
        isAuthenticated: Boolean(authenticatedUser),
        isNotri: Boolean(authenticatedUser?.isNotri || user?.isNotri),
        isNotriPro: Boolean(authenticatedUser?.isNotriPro || user?.isNotriPro),
      });
      if (policy.unlimited) {
        return {
          used: 0,
          limit: 0,
          unlimited: true,
          windowType: 'unlimited',
          resetAt: null,
          isPrivateRoom,
        };
      }
      if (policy.windowType === '5h') {
        const win = accountDb.getWindowImageUploadState(getQuotaOwnerKey());
        return {
          used: win.used,
          limit: policy.limit,
          unlimited: false,
          windowType: '5h',
          resetAt: win.resetAt,
          isPrivateRoom: false,
        };
      }
      const used = accountDb.getDailyImageUploadCount(getQuotaOwnerKey());
      return {
        used,
        limit: policy.limit,
        unlimited: false,
        windowType: 'daily',
        resetAt: null,
        isPrivateRoom: false,
      };
    };

    const isAdminSession = (): boolean => Boolean(authenticatedUser?.isAdmin);

    socket.data.deliverNotice = (recipientId: string | null, item: WorldNotice) => {
      if (recipientId !== null && recipientId !== authenticatedUser?.id) return;
      socket.emit('server:notification', { recipientId, items: [item], live: true });
    };

    const emitNoticeHistory = () => {
      const recipientId = authenticatedUser?.id ?? null;
      socket.emit('server:notification', { recipientId, items: accountDb.notificationHistory(recipientId), live: false });
    };

    const emitMembership = () => {
      if (!authenticatedUser) return;
      const { id, isNotri, isNotriPro, notriExpiresAt } = authenticatedUser;
      socket.emit('notri:membership', { id, isNotri, isNotriPro, notriExpiresAt });
    };

    socket.data.refreshNotri = (paid?: AccountUserRecord) => {
      if (!authenticatedUser || (paid && paid.id !== authenticatedUser.id)) return;
      const expiry = authenticatedUser.notriExpiresAt;
      if (!paid && (!expiry || Date.parse(expiry) > Date.now())) return;
      const updated = paid ?? accountDb.getUserById(authenticatedUser.id);
      if (!updated) return;
      authenticatedUser = updated;
      emitMembership();
      const room = joinedRoomId && rooms.get(joinedRoomId);
      if (!room) return;
      const user = room.users.get(updated.id);
      if (!user) return;
      user.isNotri = hasNotriAccess(user.name, updated);
      user.isNotriPro = updated.isNotriPro;
      if (!user.isNotri) {
        user.notriStyle = undefined;
      }
      user.customAvatarUrl = updated.customAvatarUrl ?? null;
      socket.emit('image:quota-updated', buildDailyImageQuota(user, room.roomId));
      io.to(room.roomId).emit('avatar:updated', {
        user, hostId: room.hostId, firstUserId: room.firstUserId,
      });
    };

    const isPrivateRoomHost = (room: ServerRoomState, uid: string): boolean =>
      !isPublicRoom(room.roomId) && room.hostId === uid;

    const isModeratorInRoom = (room: ServerRoomState, uid: string): boolean =>
      isAdminSession() || isPrivateRoomHost(room, uid);

    const canModifyExisting = (
      room: ServerRoomState,
      uid: string,
      kind: EditableKind,
      existing: { id: string; authorId?: string }
    ): boolean => {
      if (isAdminSession()) return true;
      if (!existing.authorId || existing.authorId === uid) return true;
      return (
        isPrivateRoomHost(room, uid) &&
        socketEditGrant !== null &&
        socketEditGrant.kind === kind &&
        socketEditGrant.id === existing.id
      );
    };

    const syncRoomHostAndRoles = (room: ServerRoomState): void => {
      if (isPublicRoom(room.roomId)) {
        room.hostId = null;
        room.firstUserId = null;
        for (const member of room.users.values()) {
          member.role = 'student';
        }
        return;
      }
      room.hostId = resolveRoomHost(room.users.keys(), room.roomId);
      if (!room.firstUserId || !room.users.has(room.firstUserId)) {
        room.firstUserId = room.hostId;
      }
      for (const [memberId, member] of room.users.entries()) {
        member.role = memberId === room.hostId ? 'teacher' : 'student';
      }
    };

    // Allow an active socket to upgrade or drop its verified account session cleanly without losing state
    socket.on(
      'auth:sync',
      async (
        payload: { token?: string | null },
        ack?: (res: { ok: boolean; isAdmin: boolean; isNotri?: boolean; selfId: string }) => void
      ) => {
        const nextToken = typeof payload?.token === 'string' ? payload.token.trim() : '';
        authenticatedUser = nextToken ? await resolveSocketAuthUser(nextToken) : null;
        session.accountUserId = authenticatedUser?.id ?? null;
        emitMembership();
        emitNoticeHistory();
        const nextUserId = authenticatedUser
          ? authenticatedUser.id
          : resolveGuestDeviceUserId(socketDeviceId, socketIp, guestIdSalt) || socket.id;
        const prevUserId = activeUserId;
        activeUserId = nextUserId;

        if (joinedRoomId) {
          supersedeOtherSocketsForUser(nextUserId, socket.id, joinedRoomId);
          const room = rooms.get(joinedRoomId);
          if (room) {
            const currentUser = room.users.get(prevUserId);
            if (currentUser) {
              const syncedName = authenticatedUser?.displayName || currentUser.name;
              const syncedIsNotriPro = Boolean(authenticatedUser?.isNotriPro);
              const syncedIsNotri = hasNotriAccess(syncedName, {
                isNotri: Boolean(authenticatedUser?.isNotri),
                isNotriPro: syncedIsNotriPro,
              });
              if (prevUserId !== nextUserId) {
                const orderedEntries = Array.from(room.users.entries());
                room.users.clear();
                for (const [entryId, entryUser] of orderedEntries) {
                  if (entryId === prevUserId) {
                    const syncedCustomAvatar = authenticatedUser?.customAvatarUrl ?? (syncedIsNotri ? entryUser.customAvatarUrl ?? null : null);
                    const syncedStyle = syncedIsNotri
                      ? sanitizeNotriStylePayload(authenticatedUser?.notriStyle ?? entryUser.notriStyle, {
                          preserveExistingAvatar: syncedCustomAvatar,
                          avatarUpdatedAt: accountDb.getAvatarUpdatedAt(getQuotaOwnerKey()),
                          allowCustomNameFont: syncedIsNotriPro,
                        })
                      : undefined;
                    const migrated: ChibiUser = {
                      ...entryUser,
                      id: nextUserId,
                      username: authenticatedUser?.username,
                      xp: authenticatedUser?.xp ?? 0,
                      isAdmin: Boolean(authenticatedUser?.isAdmin),
                      isNotri: syncedIsNotri,
                      isNotriPro: syncedIsNotriPro,
                      notriStyle: syncedStyle,
                      customAvatarUrl: syncedCustomAvatar,
                      presenceStatus: authenticatedUser?.presenceStatus ?? 'online',
                      bioStatus: authenticatedUser?.bioStatus ?? null,
                      profileBannerColor: authenticatedUser?.profileBannerColor ?? null,
                      profileBorderId: authenticatedUser?.profileBorderId ?? null,
                      name: syncedName,
                    };
                    room.users.set(nextUserId, migrated);
                  } else if (entryId !== nextUserId) {
                    room.users.set(entryId, entryUser);
                  }
                }
                const prevMotion = room.motionStates.get(prevUserId);
                if (prevMotion) {
                  room.motionStates.delete(prevUserId);
                  room.motionStates.set(nextUserId, { ...prevMotion, id: nextUserId });
                }
                if (room.firstUserId === prevUserId) room.firstUserId = nextUserId;
                if (room.hostId === prevUserId) room.hostId = nextUserId;
                if (room.targetedUserId === prevUserId) room.targetedUserId = nextUserId;
                socket.to(room.roomId).emit('user:left', {
                  userId: prevUserId,
                  hostId: room.hostId,
                  firstUserId: room.firstUserId,
                });
              } else {
                const syncedCustomAvatar = authenticatedUser?.customAvatarUrl ?? (syncedIsNotri ? currentUser.customAvatarUrl ?? null : null);
                currentUser.username = authenticatedUser?.username;
                currentUser.xp = authenticatedUser?.xp ?? 0;
                currentUser.isAdmin = Boolean(authenticatedUser?.isAdmin);
                currentUser.isNotri = syncedIsNotri;
                currentUser.isNotriPro = syncedIsNotriPro;
                currentUser.customAvatarUrl = syncedCustomAvatar;
                currentUser.presenceStatus = authenticatedUser?.presenceStatus ?? 'online';
                currentUser.bioStatus = authenticatedUser?.bioStatus ?? null;
                currentUser.profileBannerColor = authenticatedUser?.profileBannerColor ?? null;
                currentUser.profileBorderId = authenticatedUser?.profileBorderId ?? null;
                if (syncedIsNotri && authenticatedUser?.notriStyle) {
                  currentUser.notriStyle = sanitizeNotriStylePayload(authenticatedUser.notriStyle, {
                    preserveExistingAvatar: syncedCustomAvatar,
                    avatarUpdatedAt: accountDb.getAvatarUpdatedAt(getQuotaOwnerKey()),
                    allowCustomNameFont: syncedIsNotriPro,
                  });
                }
                if (authenticatedUser?.displayName) {
                  currentUser.name = authenticatedUser.displayName;
                }
              }
              room.socketToUserId.set(socket.id, nextUserId);
              syncRoomHostAndRoles(room);
              const syncedUser = room.users.get(nextUserId);
              if (syncedUser) {
                socket.to(room.roomId).emit(
                  prevUserId !== nextUserId ? 'user:joined' : 'avatar:updated',
                  {
                    user: syncedUser,
                    hostId: room.hostId,
                    firstUserId: room.firstUserId,
                  }
                );
              }
              socket.emit('room:state', {
                selfId: nextUserId,
                hasPassword:
                  !isPublicRoom(room.roomId) && accountDb.hasPrivateRoomPassword(room.roomId),
                dailyImageQuota: buildDailyImageQuota(syncedUser, room.roomId),
                avatarUpdatedAt: accountDb.getAvatarUpdatedAt(getQuotaOwnerKey()),
                snapshot: serializeRoom(room),
              });
            }
          }
        }

        if (typeof ack === 'function') {
          ack({
            ok: true,
            isAdmin: Boolean(authenticatedUser?.isAdmin),
            selfId: activeUserId,
          });
        }
      }
    );

    const parseDeletePayload = (
      payload: string | { id?: string; confirmed?: boolean }
    ): { id: string; confirmed: boolean } => {
      if (typeof payload === 'string') {
        return { id: payload, confirmed: false };
      }
      if (payload && typeof payload === 'object' && typeof payload.id === 'string') {
        return { id: payload.id, confirmed: payload.confirmed === true };
      }
      return { id: '', confirmed: false };
    };

    const getOrCreateProSession = (room: ServerRoomState, artistId: string): ProLiveSessionState => {
      let liveSession = room.proSessions.get(artistId);
      if (!liveSession) {
        const prev = room.proPreviews.get(artistId);
        liveSession = {
          artistId,
          viewers: new Map(),
          messages: [],
          cursor: null,
          toolStatus: null,
          canvasWidth: prev?.canvasWidth ?? 1280,
          canvasHeight: prev?.canvasHeight ?? 800,
        };
        room.proSessions.set(artistId, liveSession);
      }
      return liveSession;
    };

    const emitProViewersUpdated = (room: ServerRoomState, artistId: string, liveSession: ProLiveSessionState) => {
      io.to(room.roomId).emit('pro:viewers-updated', {
        artistId,
        viewers: Array.from(liveSession.viewers.values()),
      });
    };

    const removeViewerFromProSessions = (room: ServerRoomState, viewerId: string) => {
      for (const [artistId, liveSession] of room.proSessions.entries()) {
        if (liveSession.viewers.delete(viewerId)) {
          emitProViewersUpdated(room, artistId, liveSession);
        }
      }
    };

    const endArtistProSession = (room: ServerRoomState, artistId: string) => {
      const hadSession = room.proSessions.delete(artistId);
      const hadPreview = room.proPreviews.delete(artistId);
      if (hadSession || hadPreview) {
        io.to(room.roomId).emit('pro:session-ended', { artistId });
      }
    };

    const leaveCurrentRoom = (): { wasInRoom: boolean; wasInInfoCenter: boolean } => {
      socketEditGrant = null;
      if (!joinedRoomId) return { wasInRoom: false, wasInInfoCenter: false };
      let wasInInfoCenter = false;
      const prevRoom = rooms.get(joinedRoomId);
      if (prevRoom) {
        const uid = getUserIdForSocket(prevRoom, socket.id);
        const leavingUser = prevRoom.users.get(uid);
        wasInInfoCenter = leavingUser ? isInsideInfoCenterAfkZone(leavingUser.x, leavingUser.y) : false;
        prevRoom.socketToUserId.delete(socket.id);
        prevRoom.socketCursorVisibility.delete(socket.id);
        prevRoom.riftDeltaSocketIds.delete(socket.id);
        closeRiftRawSocket(prevRoom, socket.id);
        socket.leave(getRiftChannel(prevRoom.roomId));
        // Only remove user if no other active socket in this room owns the same userId
        const stillConnected = Array.from(prevRoom.socketToUserId.values()).includes(uid);
        if (!stillConnected) {
          if (prevRoom.riftArena) {
            prevRoom.riftArena.leavePlayer(uid);
            stopRiftLoopIfEmpty(prevRoom);
          }
          prevRoom.users.delete(uid);
          prevRoom.motionStates.delete(uid);
          prevRoom.dirtyPositions.delete(uid);
          endArtistProSession(prevRoom, uid);
          removeViewerFromProSessions(prevRoom, uid);
          if (prevRoom.targetedUserId === uid) {
            prevRoom.targetedUserId = null;
            socket.to(joinedRoomId).emit('teacher:targeted', { userId: null });
          }
          if (prevRoom.firstUserId === uid) {
            const nextFirst = prevRoom.users.keys().next().value ?? null;
            prevRoom.firstUserId = nextFirst;
          }
          syncRoomHostAndRoles(prevRoom);
          socket.to(joinedRoomId).emit('cursor:hide', { id: uid });
          socket.to(joinedRoomId).emit('user:left', {
            userId: uid,
            hostId: prevRoom.hostId,
            firstUserId: prevRoom.firstUserId,
          });
          if (!isPublicRoom(prevRoom.roomId) && prevRoom.hostId) {
            const nextHost = prevRoom.users.get(prevRoom.hostId);
            if (nextHost) {
              socket.to(joinedRoomId).emit('avatar:updated', {
                user: nextHost,
                hostId: prevRoom.hostId,
                firstUserId: prevRoom.firstUserId,
              });
            }
          }
          reconcileRoomImages(prevRoom, uid);
          if (prevRoom.musicCurrentTrack) {
            prevRoom.musicSkipVoters.delete(uid);
            prevRoom.musicPlaylistSkipVoters.delete(uid);
            for (const voterId of Array.from(prevRoom.musicSkipVoters)) {
              if (!prevRoom.users.has(voterId)) {
                prevRoom.musicSkipVoters.delete(voterId);
              }
            }
            for (const voterId of Array.from(prevRoom.musicPlaylistSkipVoters)) {
              if (!prevRoom.users.has(voterId)) {
                prevRoom.musicPlaylistSkipVoters.delete(voterId);
              }
            }
            if (prevRoom.users.size > 0) {
              const voterWeights = buildRoomVoteWeights(prevRoom);
              const playlistEval = prevRoom.musicCurrentTrack.isPlaylist
                ? evaluateSkipVotes(
                    prevRoom.musicCurrentTrack.id,
                    prevRoom.musicPlaylistSkipVoters,
                    prevRoom.users.size,
                    'active',
                    voterWeights
                  )
                : null;
              const trackEval = evaluateSkipVotes(
                prevRoom.musicCurrentTrack.id,
                prevRoom.musicSkipVoters,
                prevRoom.users.size,
                'active',
                voterWeights
              );
              const playlistVotes =
                playlistEval ? (playlistEval.voteCount ?? playlistEval.voterIds.length) : 0;
              const trackVotes = trackEval.voteCount ?? trackEval.voterIds.length;
              if (playlistEval && playlistVotes >= playlistEval.requiredVotes) {
                void advanceRoomMusic(prevRoom, 'skipped', 'playlist');
              } else if (trackVotes >= trackEval.requiredVotes) {
                void advanceRoomMusic(prevRoom, 'skipped', 'track');
              } else {
                io.to(prevRoom.roomId).emit('music:state', serializeRoomMusicState(prevRoom));
              }
            }
          }
          if (prevRoom.users.size === 0) {
            prevRoom.lastActiveAt = Date.now();
            if (isPublicRoom(prevRoom.roomId)) {
              publicPersistence.flushRoom(prevRoom.roomId);
            }
          }
        }
        socket.leave(joinedRoomId);
      }
      joinedRoomId = null;
      session.joinedRoomId = null;
      return { wasInRoom: true, wasInInfoCenter };
    };

    session.supersede = (incomingRoomId: string) => {
      if (session.superseded) return;
      session.superseded = true;
      if (joinedRoomId) {
        if (joinedRoomId === incomingRoomId) {
          // Same room takeover: detach this old socket WITHOUT removing the character or emitting user:left
          const prevRoom = rooms.get(joinedRoomId);
          if (prevRoom) {
            prevRoom.socketToUserId.delete(socket.id);
            prevRoom.socketCursorVisibility.delete(socket.id);
            prevRoom.riftDeltaSocketIds.delete(socket.id);
            closeRiftRawSocket(prevRoom, socket.id);
            socket.leave(getRiftChannel(prevRoom.roomId));
          }
          socket.leave(joinedRoomId);
          joinedRoomId = null;
          session.joinedRoomId = null;
          socketEditGrant = null;
        } else {
          // Different room takeover: cleanly leave the old room so no ghost character remains there
          leaveCurrentRoom();
        }
      }
      socket.emit('server:session-replaced', {
        reason: 'session_replaced',
        message:
          'Tài khoản hoặc phiên của bạn vừa được mở ở tab/thiết bị khác. Tab này đã tự ngắt kết nối để giữ 1 nhân vật duy nhất.',
      });
      const disconnectTimer = setTimeout(() => {
        if (socket.connected) socket.disconnect(true);
      }, 60);
      disconnectTimer.unref?.();
    };

    socket.on(
      'room:join',
      async (payload: {
        roomId: string;
        clientId?: string;
        deviceId?: string;
        authToken?: string;
        password?: string;
        setPassword?: string;
        captchaToken?: string;
        powSolution?: string;
        user: Omit<ChibiUser, 'id'>;
      }) => {
        if (!payload || typeof payload !== 'object' || !payload.user) return;
        const normalizedDevice = normalizeClientDeviceId(payload.deviceId);
        if (normalizedDevice) {
          socketDeviceId = normalizedDevice;
        }
        const cleanRoomId = sanitizeRoomId(payload.roomId);
        const pubRoom = isPublicRoom(cleanRoomId);

        if (typeof payload.authToken === 'string' && payload.authToken.trim().length > 0) {
          const verifiedFromJoin = await resolveSocketAuthUser(payload.authToken.trim());
          if (verifiedFromJoin) {
            authenticatedUser = verifiedFromJoin;
          }
        } else if (authenticatedUser) {
          // Refresh live DB record (e.g. newly granted NOTRI subscription or expiry)
          authenticatedUser = accountDb.getUserById(authenticatedUser.id) ?? authenticatedUser;
        }

        const stableId = authenticatedUser
          ? authenticatedUser.id
          : resolveGuestDeviceUserId(socketDeviceId, socketIp, guestIdSalt) || socket.id;
        emitMembership();

        const joinCheck = antiBotGuard.evaluateRoomJoin(
          socketIp,
          socket.id,
          typeof payload.powSolution === 'string' ? payload.powSolution : undefined
        );
        if (!joinCheck.allowed) {
          if (
            (joinCheck.reason === 'pow_required' || joinCheck.reason === 'pow_invalid') &&
            joinCheck.challenge
          ) {
            socket.emit('server:bot-challenge', {
              roomId: cleanRoomId,
              nonce: joinCheck.challenge.nonce,
              difficulty: joinCheck.challenge.difficulty,
              reason: joinCheck.reason,
            });
            return;
          }
          socket.emit('server:bot-blocked', {
            reason: joinCheck.reason || 'rate_limited',
            retryAfterSec: joinCheck.retryAfterSec ?? 30,
            message:
              joinCheck.reason === 'ip_banned'
                ? `Phát hiện vào phòng liên tục nhưng không hoạt động. Tạm khóa kết nối trong ${joinCheck.retryAfterSec ?? 300} giây.`
                : `Bạn vào phòng quá nhanh. Vui lòng thử lại sau ${joinCheck.retryAfterSec ?? 15} giây.`,
          });
          return;
        }

        if (!pubRoom) {
          evictExpiredPrivateRooms();
          const existingPrivateRoom = rooms.get(cleanRoomId);
          if (!existingPrivateRoom && countPrivateRoomsInMemory() >= maxPrivateRoomsInMemory) {
            socket.emit('room:full', {
              roomId: cleanRoomId,
              currentCount: maxPrivateRoomsInMemory,
              maxUsers: maxPrivateRoomsInMemory,
              error: 'Hệ thống đang có quá nhiều phòng riêng hoạt động. Vui lòng thử lại sau ít phút.',
            });
            return;
          }
          const isCreatingNewPrivateRoom =
            !existingPrivateRoom || existingPrivateRoom.users.size === 0;
          if (isCreatingNewPrivateRoom && requirePrivateRoomCaptcha) {
            const hasProvidedCaptcha =
              typeof payload.captchaToken === 'string' && payload.captchaToken.trim().length > 0;
            const captchaOk = hasProvidedCaptcha
              ? privateRoomCaptcha.verifyAndConsumeToken(payload.captchaToken, socketIp)
              : false;
            if (!captchaOk && !isAdminSession()) {
              socket.emit('room:captcha-required', {
                roomId: cleanRoomId,
                reason: hasProvidedCaptcha ? 'invalid' : 'required',
                message: 'Vui lòng hoàn thành xác minh CAPTCHA trước khi tạo phòng riêng tư.',
              });
              return;
            }
          }

          const hasPw = accountDb.hasPrivateRoomPassword(cleanRoomId);
          if (hasPw && !authenticatedPrivateRooms.has(cleanRoomId)) {
            const limitKey = `${socketIp}:${cleanRoomId}`;
            const status = roomPasswordLimiter.check(limitKey);
            if (status.blocked) {
              socket.emit('room:auth-required', {
                roomId: cleanRoomId,
                reason: 'locked',
                retryAfterSec: status.retryAfterSec,
              });
              return;
            }

            const provided = typeof payload.password === 'string' ? payload.password : '';
            if (!provided) {
              socket.emit('room:auth-required', {
                roomId: cleanRoomId,
                reason: 'required',
              });
              return;
            }

            if (!accountDb.verifyPrivateRoomPassword(cleanRoomId, provided)) {
              const fail = roomPasswordLimiter.recordFailure(limitKey);
              socket.emit('room:auth-required', {
                roomId: cleanRoomId,
                reason: fail.blocked ? 'locked' : 'invalid',
                remainingAttempts: fail.remainingAttempts,
                retryAfterSec: fail.retryAfterSec,
              });
              return;
            }

            roomPasswordLimiter.recordSuccess(limitKey);
            authenticatedPrivateRooms.add(cleanRoomId);
          } else if (
            !hasPw &&
            typeof payload.setPassword === 'string' &&
            payload.setPassword.trim().length > 0
          ) {
            const existingRoom = rooms.get(cleanRoomId);
            const canInitializePassword = !existingRoom || existingRoom.users.size === 0;
            if (canInitializePassword) {
              try {
                accountDb.setPrivateRoomPassword(
                  cleanRoomId,
                  payload.setPassword.trim(),
                  stableId
                );
                authenticatedPrivateRooms.add(cleanRoomId);
              } catch (err) {
                socket.emit('room:password-error', {
                  roomId: cleanRoomId,
                  error: err instanceof Error ? err.message : 'Mật khẩu phòng không hợp lệ.',
                });
                return;
              }
            }
          }
        }

        const room = getOrCreateRoom(cleanRoomId, publicPersistence, accountDb);
        room.lastActiveAt = Date.now();

        if (pubRoom && !room.users.has(stableId) && room.users.size >= publicRoomMaxUsers) {
          socket.emit('room:full', {
            roomId: room.roomId,
            currentCount: room.users.size,
            maxUsers: publicRoomMaxUsers,
            error: `Phòng Public đã đầy (${room.users.size}/${publicRoomMaxUsers} người). Vui lòng chọn phòng khác hoặc quay lại sau.`,
          });
          return;
        }

        if (joinedRoomId && joinedRoomId !== room.roomId) {
          leaveCurrentRoom();
        }

        supersedeOtherSocketsForUser(stableId, socket.id, room.roomId);
        if (authenticatedUser && trackedAuthUserId !== authenticatedUser.id) {
          unregisterUserSocket(trackedAuthUserId, socket.id);
          trackedAuthUserId = authenticatedUser.id;
          registerUserSocket(authenticatedUser.id, socket.id);
        }

        activeUserId = stableId;
        session.accountUserId = authenticatedUser?.id ?? null;
        joinedRoomId = room.roomId;
        session.joinedRoomId = room.roomId;
        session.lastActivityAt = Date.now();
        session.warningSent = false;
        socket.join(room.roomId);
        room.socketToUserId.set(socket.id, activeUserId);
        room.socketCursorVisibility.set(
          socket.id,
          ANVA_CONFIG.roomTools.defaultCursorVisibility
        );

        if (!pubRoom && (!room.firstUserId || room.users.size === 0)) {
          room.firstUserId = activeUserId;
        }

        const existingUser = room.users.get(activeUserId);

        const safeSpawn = findNearestWalkablePoint(
          Number.isFinite(payload.user.x) ? payload.user.x : existingUser?.x ?? 2420,
          Number.isFinite(payload.user.y) ? payload.user.y : existingUser?.y ?? 2560,
          INFO_CENTER_OBSTACLES
        );

        const cleanName = sanitizeDisplayName(
          payload.user.name || authenticatedUser?.displayName || 'Anva Guest',
          'Anva Guest'
        );
        const isNotriPro = Boolean(authenticatedUser?.isNotriPro);
        const isNotri = hasNotriAccess(cleanName, {
          isNotri: Boolean(authenticatedUser?.isNotri),
          isNotriPro,
        });
        const storedAvatarUpdatedAt = accountDb.getAvatarUpdatedAt(getQuotaOwnerKey());
        const hydratedCustomAvatar =
          authenticatedUser?.customAvatarUrl ?? existingUser?.customAvatarUrl ?? null;
        const sanitizedNotriStyle = isNotri
          ? sanitizeNotriStylePayload(authenticatedUser?.notriStyle ?? payload.user.notriStyle, {
              preserveExistingAvatar: hydratedCustomAvatar,
              avatarUpdatedAt: storedAvatarUpdatedAt,
              allowCustomNameFont: isNotriPro,
            })
          : undefined;

        const user: ChibiUser = {
          ...payload.user,
          id: activeUserId,
          username: authenticatedUser?.username,
          xp: authenticatedUser?.xp ?? 0,
          isAdmin: Boolean(authenticatedUser?.isAdmin),
          isNotri,
          isNotriPro,
          notriStyle: sanitizedNotriStyle,
          customAvatarUrl: isNotri
            ? sanitizedNotriStyle?.customAvatarUrl ?? hydratedCustomAvatar
            : authenticatedUser?.customAvatarUrl ?? null,
          presenceStatus: authenticatedUser?.presenceStatus ?? 'online',
          bioStatus: authenticatedUser?.bioStatus ?? null,
          profileBannerColor: authenticatedUser?.profileBannerColor ?? null,
          profileBorderId: authenticatedUser?.profileBorderId ?? null,
          name: cleanName,
          avatarId: sanitizeIdentifierId(payload.user.avatarId, 40) || 'nian',
          color: sanitizeColor(payload.user.color, '#2563EB'),
          role: 'student',
          isMicOn: pubRoom ? false : Boolean(payload.user.isMicOn),
          audioLevel: 0,
          x: Math.round(safeSpawn.x),
          y: Math.round(safeSpawn.y),
        };
        room.users.set(activeUserId, user);
        syncRoomHostAndRoles(room);
        room.motionStates.set(
          activeUserId,
          createServerActorMotionState(activeUserId, user.x, user.y, user.facing)
        );

        purgeExpiredGuestImages(room);
        if (!existingUser) {
          reconcileRoomImages(room);
        }

        emitNoticeHistory();
        socket.emit('room:state', {
          selfId: activeUserId,
          hasPassword: !pubRoom && accountDb.hasPrivateRoomPassword(room.roomId),
          dailyImageQuota: buildDailyImageQuota(user, room.roomId),
          avatarUpdatedAt: storedAvatarUpdatedAt,
          snapshot: serializeRoom(room),
        });

        if (existingUser) {
          socket.to(room.roomId).emit('avatar:updated', {
            user,
            hostId: room.hostId,
            firstUserId: room.firstUserId,
          });
        } else {
          socket.to(room.roomId).emit('user:joined', {
            user,
            hostId: room.hostId,
            firstUserId: room.firstUserId,
          });
        }
      }
    );

    socket.on('room:set-password', (payload: { password: string | null }) => {
      if (!joinedRoomId) return;
      if (isPublicRoom(joinedRoomId)) {
        socket.emit('room:password-error', {
          roomId: joinedRoomId,
          error: 'Không thể đặt mật khẩu cho phòng công khai.',
        });
        return;
      }
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const isRoomOwner =
        isAdminSession() || room.hostId === uid || room.firstUserId === uid || room.users.size <= 1;
      if (!isRoomOwner) {
        socket.emit('room:password-error', {
          roomId: joinedRoomId,
          error: 'Chỉ chủ phòng mới có quyền đổi mật khẩu.',
        });
        return;
      }

      try {
        const nextPw =
          payload?.password === null || payload?.password === ''
            ? null
            : String(payload?.password || '').trim();
        const res = accountDb.setPrivateRoomPassword(joinedRoomId, nextPw, uid);
        if (res.protected) {
          authenticatedPrivateRooms.add(joinedRoomId);
        }
        io.to(joinedRoomId).emit('room:password-updated', {
          roomId: joinedRoomId,
          hasPassword: res.protected,
        });
      } catch (err) {
        socket.emit('room:password-error', {
          roomId: joinedRoomId,
          error: err instanceof Error ? err.message : 'Mật khẩu phòng không hợp lệ.',
        });
      }
    });

    socket.on('room:title', (title: string) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      if (!isModeratorInRoom(room, uid)) return;
      room.title = sanitizeBoardTitle(title, 'Anva World');
      publicPersistence.scheduleSave(room);
      socket.to(joinedRoomId).emit('room:title', room.title);
    });

    socket.on('info-center:update', (payload: unknown) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      if (!isModeratorInRoom(room, uid)) {
        socket.emit('info-center:error', {
          error: 'Chỉ Admin hoặc Chủ phòng mới có quyền chỉnh sửa bảng INFO CENTER.',
        });
        return;
      }
      const editorName = room.users.get(uid)?.name || 'Admin';
      room.infoCenter = sanitizeInfoCenterNotice(payload, {
        updatedByName: editorName,
        updatedAt: Date.now(),
      });
      room.lastActiveAt = Date.now();
      publicPersistence.scheduleSave(room);
      io.to(joinedRoomId).emit('info-center:updated', room.infoCenter);
    });

    socket.on('net:ping', (_payload: unknown, ack?: (res: { ok: boolean; serverTime: number }) => void) => {
      if (typeof ack === 'function') {
        ack({ ok: true, serverTime: Date.now() });
      }
    });

    socket.on('reflux:state', (payload: unknown) => {
      if (!joinedRoomId) return;
      socket.to(joinedRoomId).emit('reflux:state', payload);
    });

    socket.on('reflux:action', (payload: unknown) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      const uid = room ? getUserIdForSocket(room, socket.id) : socket.id;
      const member = room && uid ? room.users.get(uid) : undefined;
      socket.to(joinedRoomId).emit('reflux:action', {
        ...(payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {}),
        sender: {
          id: uid || socket.id,
          name: member?.name || 'Member',
          avatarId: member?.avatarId || 'nian',
        },
      });
    });

    socket.on('reflux:sync-request', (payload: unknown) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      const uid = room ? getUserIdForSocket(room, socket.id) : socket.id;
      socket.to(joinedRoomId).emit('reflux:sync-request', {
        ...(payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {}),
        requesterId: uid || socket.id,
      });
    });

    socket.on('reflux:presence', (payload: unknown) => {
      if (!joinedRoomId) return;
      socket.to(joinedRoomId).emit('reflux:presence', payload);
    });

    socket.on('reflux:cheer', (payload: unknown) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      const uid = room ? getUserIdForSocket(room, socket.id) : socket.id;
      const member = room && uid ? room.users.get(uid) : undefined;
      const raw = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
      const nowMs = Date.now();
      io.to(joinedRoomId).emit('reflux:cheer', {
        id: String(raw.id || `cheer_${nowMs}_${Math.random().toString(36).slice(2, 6)}`),
        senderName: String(raw.senderName || member?.name || 'Spectator').slice(0, 48),
        text: String(raw.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 80),
        emoji: String(raw.emoji || '🍻').slice(0, 8),
        createdAt: nowMs,
      });
    });

    socket.on('reflux:chat', (payload: unknown) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      const uid = room ? getUserIdForSocket(room, socket.id) : socket.id;
      const member = room && uid ? room.users.get(uid) : undefined;
      const raw = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
      const text = String(raw.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 220);
      if (!text) return;
      const nowMs = Date.now();
      io.to(joinedRoomId).emit('reflux:chat', {
        id: String(raw.id || `rchat_${nowMs}_${Math.random().toString(36).slice(2, 6)}`),
        senderId: uid || socket.id,
        senderName: member?.name || 'Member',
        avatarId: member?.avatarId || 'nian',
        isSpectator: Boolean(raw.isSpectator),
        text,
        createdAt: nowMs,
      });
    });

    socket.on(
      'board:authorize-edit',
      (
        payload: { kind?: EditableKind; id?: string; confirmed?: boolean },
        ack?: (allowed: boolean) => void
      ) => {
        const reply = (ok: boolean) => {
          if (typeof ack === 'function') ack(ok);
        };
        if (!joinedRoomId || !payload || payload.confirmed !== true || typeof payload.id !== 'string') {
          reply(false);
          return;
        }
        const room = rooms.get(joinedRoomId);
        if (!room) {
          reply(false);
          return;
        }
        const uid = getUserIdForSocket(room, socket.id);
        if (!isModeratorInRoom(room, uid)) {
          reply(false);
          return;
        }
        const kind = payload.kind;
        const targetId = payload.id;
        let exists = false;
        if (kind === 'stroke') exists = room.strokes.some((s) => s.id === targetId);
        else if (kind === 'text') exists = room.texts.some((t) => t.id === targetId);
        else if (kind === 'image') {
          const targetImg = room.images.find((im) => im.id === targetId);
          exists = Boolean(targetImg);
        }
        else if (kind === 'shape') exists = room.shapes.some((sh) => sh.id === targetId);
        else if (kind === 'barrier') exists = room.barriers.some((b) => b.id === targetId);
        if (!exists || !kind) {
          reply(false);
          return;
        }
        socketEditGrant = { kind, id: targetId };
        reply(true);
      }
    );

    socket.on('stroke:add', (stroke: StrokeItem) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const author = room.users.get(uid);
      const owned = sanitizeStrokeItemPayload(stroke, uid, author?.name || stroke?.authorName);
      if (!owned) return;
      if (!room.strokes.some((s) => s.id === owned.id)) {
        if (room.strokes.length >= ANVA_CONFIG.security.maxStrokesPerRoom) return;
        room.lastActiveAt = Date.now();
        room.strokes.push(owned);
        publicPersistence.scheduleSave(room);
        socket.to(joinedRoomId).emit('stroke:add', owned);
      }
    });

    socket.on('stroke:update', (payload: Partial<StrokeItem> & { id?: string }) => {
      if (!joinedRoomId || !payload || typeof payload.id !== 'string') return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const idx = room.strokes.findIndex((s) => s.id === payload.id);
      if (idx < 0) return;
      const existing = room.strokes[idx];
      if (!canModifyExisting(room, uid, 'stroke', existing)) return;
      const merged: StrokeItem = {
        ...existing,
        ...payload,
        id: existing.id,
        authorId: existing.authorId,
        authorName: existing.authorName,
      };
      const sanitized = sanitizeStrokeItemPayload(merged, existing.authorId || uid, existing.authorName);
      if (!sanitized) return;
      const updated: StrokeItem = {
        ...sanitized,
        authorId: existing.authorId || uid,
        authorName: existing.authorName,
      };
      room.strokes[idx] = updated;
      publicPersistence.scheduleSave(room);
      socket.to(joinedRoomId).emit('stroke:update', updated);
    });

    socket.on('stroke:delete', (payload: string | { id?: string; confirmed?: boolean }) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const { id: strokeId, confirmed } = parseDeletePayload(payload);
      if (!strokeId) return;
      const uid = getUserIdForSocket(room, socket.id);
      const existing = room.strokes.find((s) => s.id === strokeId);
      if (!existing) return;
      const allowed =
        isAdminSession() ||
        !existing.authorId ||
        existing.authorId === uid ||
        (isPrivateRoomHost(room, uid) && confirmed);
      if (!allowed) return;
      room.strokes = room.strokes.filter((s) => s.id !== strokeId);
      publicPersistence.scheduleSave(room);
      socket.to(joinedRoomId).emit('stroke:delete', strokeId);
    });

    // Stage 3: Batch stroke delete (drag-eraser or grouped stroke delete -> 1 atomic sync & 1 Undo step)
    socket.on(
      'stroke:delete-batch',
      (payload: string[] | { ids?: string[]; confirmed?: boolean }) => {
        if (!joinedRoomId || !payload) return;
        const room = rooms.get(joinedRoomId);
        if (!room) return;
        const rawIds = Array.isArray(payload)
          ? payload
          : Array.isArray(payload.ids)
          ? payload.ids
          : [];
        const confirmed = !Array.isArray(payload) && payload.confirmed === true;
        if (rawIds.length === 0) return;

        const requestedSet = new Set(
          rawIds
            .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
            .slice(0, 500)
        );
        if (requestedSet.size === 0) return;

        const uid = getUserIdForSocket(room, socket.id);
        const mod = isAdminSession() || (isPrivateRoomHost(room, uid) && confirmed);
        const deletedIds: string[] = [];

        room.strokes = room.strokes.filter((s) => {
          if (!requestedSet.has(s.id)) return true;
          const allowed = !s.authorId || s.authorId === uid || mod;
          if (!allowed) return true;
          deletedIds.push(s.id);
          return false;
        });

        if (deletedIds.length === 0) return;
        pruneOrphanStrokeGroupInteractions(room);
        publicPersistence.scheduleSave(room);
        socket.to(joinedRoomId).emit('stroke:delete-batch', { ids: deletedIds });
      }
    );

    // Server-authoritative Stroke Group Delete Vote (same rules as images: >=3 members, >70% starts 60s countdown)
    socket.on(
      'stroke-group:vote-delete',
      (
        payload: { groupId?: string },
        ack?: (res: {
          ok: boolean;
          reason?: 'min-members' | 'not-found';
          state?: StrokeGroupModerationState;
          error?: string;
        }) => void
      ) => {
        const reply = (res: {
          ok: boolean;
          reason?: 'min-members' | 'not-found';
          state?: StrokeGroupModerationState;
          error?: string;
        }) => {
          if (typeof ack === 'function') ack(res);
        };
        if (!joinedRoomId || typeof payload?.groupId !== 'string') {
          reply({ ok: false, reason: 'not-found', error: 'Không tìm thấy nhóm nét vẽ.' });
          return;
        }
        const room = rooms.get(joinedRoomId);
        if (!room) {
          reply({ ok: false, reason: 'not-found', error: 'Phòng không tồn tại.' });
          return;
        }
        const groupId = payload.groupId.trim();
        const hasGroup = room.strokes.some(
          (s) => s.tool !== 'eraser' && getStrokeGroupKey(s) === groupId
        );
        if (!hasGroup) {
          reply({ ok: false, reason: 'not-found', error: 'Nhóm nét vẽ không còn trên bảng.' });
          return;
        }
        const uid = getUserIdForSocket(room, socket.id);
        const voterWeight = getUserVoteWeight(room.users.get(uid));
        const rec = getOrCreateStrokeGroupInteraction(room, groupId);
        const voteRes = toggleImageDeleteVote(
          rec,
          uid,
          room.users.size,
          Date.now(),
          imageModConfig,
          voterWeight
        );
        if (!voteRes.ok) {
          reply({
            ok: false,
            reason: 'min-members',
            state: serializeStrokeGroupModeration(rec, room.users.size),
            error: `Cần ít nhất ${ANVA_CONFIG.imageModeration.deleteVoteMinMembers} người trong phòng để bình chọn xóa nhóm nét vẽ.`,
          });
          return;
        }
        syncStrokeGroupModerationAndBroadcast(room, groupId, voteRes.evaluation);
        reply({
          ok: true,
          state: serializeStrokeGroupModeration(rec, room.users.size),
        });
      }
    );

    socket.on('text:upsert', (item: TextItem) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const author = room.users.get(uid);
      const sanitized = sanitizeTextItemPayload(item, uid, author?.name || item?.authorName);
      if (!sanitized) return;
      const idx = room.texts.findIndex((t) => t.id === sanitized.id);
      const clamped = clampRectToWorld(
        sanitized.x,
        sanitized.y,
        sanitized.width,
        Math.max(48, sanitized.fontSize * 2)
      );
      const nowMs = Date.now();
      if (idx >= 0) {
        const existing = room.texts[idx];
        if (!canModifyExisting(room, uid, 'text', existing)) return;
        const updated: TextItem = {
          ...sanitized,
          x: clamped.x,
          y: clamped.y,
          width: clamped.width,
          authorId: existing.authorId || uid,
          authorName: existing.authorName || author?.name || sanitized.authorName,
          emptySince: syncTextEmptyTimestamp(
            sanitized.text,
            existing.emptySince ?? sanitized.emptySince,
            nowMs
          ),
        };
        room.texts[idx] = updated;
        publicPersistence.scheduleSave(room);
        socket.to(joinedRoomId).emit('text:upsert', updated);
      } else {
        if (room.texts.length >= ANVA_CONFIG.security.maxTextsPerRoom) return;
        room.lastActiveAt = Date.now();
        const owned: TextItem = {
          ...sanitized,
          x: clamped.x,
          y: clamped.y,
          width: clamped.width,
          authorId: uid,
          authorName: author?.name || sanitized.authorName,
          emptySince: syncTextEmptyTimestamp(sanitized.text, sanitized.emptySince, nowMs),
        };
        room.texts.push(owned);
        publicPersistence.scheduleSave(room);
        socket.to(joinedRoomId).emit('text:upsert', owned);
      }
    });

    socket.on('text:delete', (payload: string | { id?: string; confirmed?: boolean }) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const { id, confirmed } = parseDeletePayload(payload);
      if (!id) return;
      const uid = getUserIdForSocket(room, socket.id);
      const existing = room.texts.find((t) => t.id === id);
      if (!existing) return;
      const allowed =
        isAdminSession() ||
        !existing.authorId ||
        existing.authorId === uid ||
        (isPrivateRoomHost(room, uid) && confirmed);
      if (!allowed) return;
      room.texts = room.texts.filter((t) => t.id !== id);
      publicPersistence.scheduleSave(room);
      socket.to(joinedRoomId).emit('text:delete', id);
    });

    socket.on(
      'media:fetch',
      (
        payload: { mediaId?: string; preferAesGcm?: boolean },
        ack?: (res: {
          ok: boolean;
          mode?: 'aes-gcm' | 'xstream';
          nonceB64?: string;
          salt?: string;
          mimeType?: string;
          body?: Buffer;
          error?: string;
        }) => void
      ) => {
        if (typeof ack !== 'function') return;
        if (!joinedRoomId) {
          ack({ ok: false, error: 'Chưa tham gia phòng.' });
          return;
        }
        const mediaId = typeof payload?.mediaId === 'string' ? payload.mediaId.trim() : '';
        const entry = mediaVault.getEntry(mediaId);
        if (!entry) {
          ack({ ok: false, error: 'Không tìm thấy dữ liệu hình ảnh.' });
          return;
        }
        const preferAesGcm = payload?.preferAesGcm !== false;
        const packet = mediaVault.encryptForTransport(mediaId, entry.payload, preferAesGcm);
        ack({
          ok: true,
          mode: packet.mode,
          nonceB64: packet.nonceB64,
          salt: packet.salt,
          mimeType: entry.mimeType,
          body: packet.body,
        });
      }
    );

    socket.on('image:upsert', async (item: BoardImageItem) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const author = room.users.get(uid);
      const rawId =
        item && typeof item === 'object' ? sanitizeIdentifierId(item.id, 64) : '';
      const sanitized = sanitizeImageItemPayload(item, uid, author?.name || item?.authorName);
      if (!sanitized) {
        console.warn(
          `[media] image:upsert rejected (invalid payload) room=${room.roomId} id=${rawId} srcLen=${
            typeof item?.src === 'string' ? item.src.length : 0
          }`
        );
        socket.emit('image:rejected', {
          rejectedId: rawId || undefined,
          reason: 'invalid_payload',
          message: 'Hình ảnh không hợp lệ hoặc vượt quá giới hạn dung lượng cho phép (tối đa 12MB).',
        });
        return;
      }
      if (
        sanitized.src.toLowerCase().startsWith('data:image/') ||
        sanitized.src.startsWith('anva-media:v1:')
      ) {
        try {
          let rawImageBytes: Uint8Array | null = null;
          let rawImageMime = 'image/png';
          if (isProtectedMediaEnvelope(sanitized.src)) {
            const packed = openEnvelopeString(sanitized.src);
            const unpacked = packed ? unpackProtectedMediaBytes(packed) : null;
            if (unpacked) {
              rawImageBytes = unpacked.imageBytes;
              rawImageMime = unpacked.mimeType;
            }
          } else {
            const parsed = parseDataImageUrl(sanitized.src);
            if (parsed) {
              rawImageBytes = parsed.bytes;
              rawImageMime = parsed.mimeType;
            }
          }
          if (rawImageBytes) {
            const nsfw = await screenImageBufferForNsfw(rawImageBytes, rawImageMime);
            if (nsfw.blocked) {
              socket.emit('image:nsfw-blocked', {
                rejectedId: sanitized.id,
                reason: nsfw.reason,
                message: nsfw.reason || 'Ảnh có dấu hiệu nội dung nhạy cảm (NSFW / 18+) và đã bị bộ lọc tự động từ chối.',
              });
              return;
            }
          }
          const sealedUrl = mediaVault.sealDataImageOrEnvelope(sanitized.src, room.roomId);
          if (!sealedUrl) {
            console.warn(`[media] image:upsert failed to seal media room=${room.roomId} id=${sanitized.id}`);
            socket.emit('image:rejected', {
              rejectedId: sanitized.id,
              reason: 'seal_failed',
              message: 'Không thể mã hóa và lưu trữ hình ảnh lên máy chủ. Vui lòng thử lại.',
            });
            return;
          }
          sanitized.src = sealedUrl;
        } catch (err) {
          const errMsg =
            err instanceof Error && err.message
              ? err.message
              : 'Kho lưu trữ hình ảnh tạm thời không khả dụng. Vui lòng thử lại sau.';
          console.warn(`[media] image:upsert seal exception room=${room.roomId} id=${sanitized.id}:`, errMsg);
          socket.emit('image:rejected', {
            rejectedId: sanitized.id,
            reason: 'vault_error',
            message: errMsg,
          });
          return;
        }
      }
      const clamped = clampRectToWorld(
        sanitized.x,
        sanitized.y,
        sanitized.width,
        sanitized.height
      );
      const idx = room.images.findIndex((im) => im.id === sanitized.id);
      if (idx >= 0) {
        const existing = room.images[idx];
        if (!canModifyExisting(room, uid, 'image', existing)) return;
        const updated: BoardImageItem = {
          ...sanitized,
          ...clamped,
          authorId: existing.authorId || uid,
          authorName: existing.authorName || author?.name || sanitized.authorName,
          authorHandle: existing.authorHandle || sanitized.authorHandle,
          expiresAt: existing.expiresAt,
          isProArtwork: existing.isProArtwork || sanitized.isProArtwork || undefined,
        };
        room.images[idx] = updated;
        publicPersistence.scheduleSave(room);
        socket.to(joinedRoomId).emit('image:upsert', updated);
      } else {
        if (room.images.length >= ANVA_CONFIG.security.maxImagesPerRoom) {
          console.warn(`[media] image:upsert rejected (room full) room=${room.roomId} count=${room.images.length}`);
          socket.emit('image:rejected', {
            rejectedId: sanitized.id,
            reason: 'room_full',
            message: `Phòng đã đạt giới hạn tối đa ${ANVA_CONFIG.security.maxImagesPerRoom} hình ảnh. Hãy xóa bớt ảnh cũ trước khi thêm mới.`,
          });
          return;
        }
        room.lastActiveAt = Date.now();
        // Enforce tiered Public room quotas (Private rooms & Admins are unlimited):
        // Guest = 3/day, Logged-in = 5/5h, NOTRI = 50/5h, NOTRI PRO = 100/5h
        const quota = buildDailyImageQuota(author, room.roomId);
        if (!quota.unlimited) {
          const ownerKey = getQuotaOwnerKey();
          if (quota.used >= quota.limit) {
            const isProAccount = Boolean(authenticatedUser?.isNotriPro || author?.isNotriPro);
            const isNotriAccount = Boolean(authenticatedUser?.isNotri || author?.isNotri);
            const remainingLabel =
              quota.windowType === '5h' && quota.resetAt && quota.resetAt > Date.now()
                ? ` (làm mới sau ${formatCooldownVietnamese(quota.resetAt - Date.now())})`
                : '';
            let limitMessage: string;
            if (quota.windowType === 'daily') {
              limitMessage = `Khách chưa đăng nhập chỉ được đăng tối đa ${REGULAR_DAILY_IMAGE_LIMIT} ảnh mỗi ngày ở phòng Public. Đăng nhập để nhận ${LOGGED_IN_PUBLIC_WINDOW_IMAGE_LIMIT} ảnh / 5 giờ hoặc nâng cấp NOTRI!`;
            } else if (isProAccount) {
              limitMessage = `Gói NOTRI PRO đã đạt hạn mức ${NOTRI_PRO_PUBLIC_WINDOW_IMAGE_LIMIT} ảnh / 5 giờ ở phòng Public${remainingLabel}. Bạn có thể tạo phòng riêng để đăng ảnh không giới hạn!`;
            } else if (isNotriAccount) {
              limitMessage = `Gói NOTRI đã đạt hạn mức ${NOTRI_PUBLIC_WINDOW_IMAGE_LIMIT} ảnh / 5 giờ ở phòng Public${remainingLabel}. Nâng cấp NOTRI PRO (${NOTRI_PRO_PUBLIC_WINDOW_IMAGE_LIMIT} ảnh / 5 giờ) hoặc tạo phòng riêng để đăng không giới hạn!`;
            } else {
              limitMessage = `Tài khoản thường chỉ được đăng tối đa ${LOGGED_IN_PUBLIC_WINDOW_IMAGE_LIMIT} ảnh / 5 giờ ở phòng Public${remainingLabel}. Nâng cấp NOTRI (${NOTRI_PUBLIC_WINDOW_IMAGE_LIMIT} ảnh / 5 giờ) hoặc tạo phòng riêng để đăng không giới hạn!`;
            }
            socket.emit('image:daily-limit-reached', {
              rejectedId: sanitized.id,
              used: quota.used,
              limit: quota.limit,
              windowType: quota.windowType,
              resetAt: quota.resetAt ?? null,
              canUpgrade: !isProAccount,
              message: limitMessage,
            });
            return;
          }
          if (quota.windowType === '5h') {
            const nextWin = accountDb.incrementWindowImageUploadCount(ownerKey);
            socket.emit('image:quota-updated', {
              used: nextWin.used,
              limit: quota.limit,
              unlimited: false,
              windowType: '5h',
              resetAt: nextWin.resetAt,
              isPrivateRoom: false,
            });
          } else {
            const nextUsed = accountDb.incrementDailyImageUploadCount(ownerKey);
            socket.emit('image:quota-updated', {
              used: nextUsed,
              limit: quota.limit,
              unlimited: false,
              windowType: 'daily',
              resetAt: null,
              isPrivateRoom: false,
            });
          }
        }
        const authorHandle = authenticatedUser
          ? `@${authenticatedUser.username}`
          : `@${sanitizeDisplayName(author?.name || sanitized.authorName || 'Khách', 'Khách').replace(/^@+/, '')}`;
        const guestExpiresAt = authenticatedUser ? undefined : Date.now() + guestImageTtlMs;
        const owned: BoardImageItem = {
          ...sanitized,
          ...clamped,
          authorId: uid,
          authorName: author?.name || sanitized.authorName,
          authorHandle,
          expiresAt: guestExpiresAt,
        };
        room.images.push(owned);
        publicPersistence.scheduleSave(room);
        io.to(joinedRoomId).emit('image:upsert', owned);
      }
    });

    socket.on('image:delete', (payload: string | { id?: string; confirmed?: boolean }) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const { id, confirmed } = parseDeletePayload(payload);
      if (!id) return;
      const uid = getUserIdForSocket(room, socket.id);
      const existing = room.images.find((im) => im.id === id);
      if (!existing) return;
      const isAuthor = !existing.authorId || existing.authorId === uid;
      const allowed =
        isAdminSession() ||
        isAuthor ||
        (isPrivateRoomHost(room, uid) && confirmed);
      if (!allowed) return;
      room.images = room.images.filter((im) => im.id !== id);
      clearImageInteraction(room, id);
      accountDb.deleteImageHearts(room.roomId, id);
      publicPersistence.scheduleSave(room);
      socket.to(joinedRoomId).emit('image:delete', id);
    });

    socket.on(
      'image:heart',
      (
        payload: { imageId?: string },
        ack?: (res: { ok: boolean; state?: ImageInteractionState; error?: string }) => void
      ) => {
        const reply = (res: { ok: boolean; state?: ImageInteractionState; error?: string }) => {
          if (typeof ack === 'function') ack(res);
        };
        if (!joinedRoomId || typeof payload?.imageId !== 'string') {
          reply({ ok: false, error: 'Không tìm thấy hình ảnh.' });
          return;
        }
        const room = rooms.get(joinedRoomId);
        if (!room) {
          reply({ ok: false, error: 'Phòng không tồn tại.' });
          return;
        }
        const imageId = payload.imageId.trim();
        if (!room.images.some((im) => im.id === imageId)) {
          reply({ ok: false, error: 'Hình ảnh không còn trên bảng.' });
          return;
        }
        const uid = getUserIdForSocket(room, socket.id);
        const sender = room.users.get(uid);
        const rec = getOrCreateImageInteraction(room, imageId);
        const evaluation = toggleImageHeart(
          rec,
          uid,
          sender?.name || 'Thành viên',
          room.users.size,
          Date.now(),
          imageModConfig
        );
        if (rec.hearts.has(uid)) {
          accountDb.setImageHeart(room.roomId, imageId, uid, sender?.name || 'Thành viên');
        } else {
          accountDb.removeImageHeart(room.roomId, imageId, uid);
        }
        syncImageModerationAndBroadcast(room, imageId, evaluation);
        reply({ ok: true, state: evaluation.state });
      }
    );

    // Stage 4: Server-authoritative Image Delete Vote (>=3 members, blocked if immune, >70% starts 60s countdown)
    socket.on(
      'image:vote-delete',
      (
        payload: { imageId?: string },
        ack?: (res: {
          ok: boolean;
          reason?: 'min-members' | 'immune' | 'not-found';
          state?: ImageInteractionState;
          error?: string;
        }) => void
      ) => {
        const reply = (res: {
          ok: boolean;
          reason?: 'min-members' | 'immune' | 'not-found';
          state?: ImageInteractionState;
          error?: string;
        }) => {
          if (typeof ack === 'function') ack(res);
        };
        if (!joinedRoomId || typeof payload?.imageId !== 'string') {
          reply({ ok: false, reason: 'not-found', error: 'Không tìm thấy hình ảnh.' });
          return;
        }
        const room = rooms.get(joinedRoomId);
        if (!room) {
          reply({ ok: false, reason: 'not-found', error: 'Phòng không tồn tại.' });
          return;
        }
        const imageId = payload.imageId.trim();
        if (!room.images.some((im) => im.id === imageId)) {
          reply({ ok: false, reason: 'not-found', error: 'Hình ảnh không còn trên bảng.' });
          return;
        }
        const uid = getUserIdForSocket(room, socket.id);
        const voterWeight = getUserVoteWeight(room.users.get(uid));
        const rec = getOrCreateImageInteraction(room, imageId);
        const voteRes = toggleImageDeleteVote(
          rec,
          uid,
          room.users.size,
          Date.now(),
          imageModConfig,
          voterWeight
        );
        if (!voteRes.ok) {
          const errorMsg =
            voteRes.reason === 'immune'
              ? 'Ảnh đang được miễn nhiễm xóa do có từ 50% thành viên trong phòng thả tim.'
              : `Cần ít nhất ${ANVA_CONFIG.imageModeration.deleteVoteMinMembers} người trong phòng để bình chọn xóa ảnh.`;
          reply({
            ok: false,
            reason: voteRes.reason,
            state: voteRes.evaluation.state,
            error: errorMsg,
          });
          return;
        }
        if (!rec.hearts.has(uid)) {
          accountDb.removeImageHeart(room.roomId, imageId, uid);
        }
        syncImageModerationAndBroadcast(room, imageId, voteRes.evaluation);
        reply({ ok: true, state: voteRes.evaluation.state });
      }
    );

    // Stage 4: Server-authoritative Image Abuse Report (persisted in SQLite, max 1 report / user / image)
    socket.on(
      'image:report',
      (
        payload: { imageId?: string; reason?: string },
        ack?: (res: {
          ok: boolean;
          duplicate?: boolean;
          reportCount?: number;
          error?: string;
        }) => void
      ) => {
        const reply = (res: {
          ok: boolean;
          duplicate?: boolean;
          reportCount?: number;
          error?: string;
        }) => {
          if (typeof ack === 'function') ack(res);
        };
        if (!joinedRoomId || typeof payload?.imageId !== 'string') {
          reply({ ok: false, error: 'Không tìm thấy hình ảnh cần báo cáo.' });
          return;
        }
        const room = rooms.get(joinedRoomId);
        if (!room) {
          reply({ ok: false, error: 'Phòng không tồn tại.' });
          return;
        }
        const imageId = payload.imageId.trim();
        const targetImage = room.images.find((im) => im.id === imageId);
        if (!targetImage) {
          reply({ ok: false, error: 'Hình ảnh không còn trên bảng.' });
          return;
        }
        const uid = getUserIdForSocket(room, socket.id);
        const sender = room.users.get(uid);
        const reporterKey = authenticatedUser
          ? `acct:${authenticatedUser.id}`
          : `guest:${uid}`;
        const cleanReason = sanitizeReportReason(payload.reason);

        try {
          const result = accountDb.createImageReport({
            roomId: room.roomId,
            imageId,
            imageAuthorId: targetImage.authorId ?? null,
            reporterKey,
            reporterName: sender?.name || authenticatedUser?.displayName || 'Thành viên',
            reason: cleanReason,
            imageSnapshotMeta: {
              name: targetImage.name,
              authorName: targetImage.authorName ?? null,
              width: targetImage.width,
              height: targetImage.height,
            },
          });

          const rec = getOrCreateImageInteraction(room, imageId);
          rec.reportCount = result.reportCount;
          rec.reportedByUserIds.add(uid);
          io.to(room.roomId).emit(
            'image:interaction-updated',
            serializeImageModerationRecord(rec, room.users.size, imageModConfig)
          );

          if (result.duplicate) {
            reply({
              ok: false,
              duplicate: true,
              reportCount: result.reportCount,
              error: 'Bạn đã báo cáo hình ảnh này trước đó rồi.',
            });
            return;
          }

          reply({
            ok: true,
            duplicate: false,
            reportCount: result.reportCount,
          });
        } catch (err) {
          reply({
            ok: false,
            error: err instanceof Error ? err.message : 'Không thể gửi báo cáo lúc này.',
          });
        }
      }
    );

    socket.on('shape:upsert', (item: ShapeItem) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const author = room.users.get(uid);
      const sanitized = sanitizeShapeItemPayload(item, uid, author?.name || item?.authorName);
      if (!sanitized) return;
      const idx = room.shapes.findIndex((sh) => sh.id === sanitized.id);
      const isConnector = sanitized.kind === 'arrow' || sanitized.kind === 'line';
      const clamped = isConnector
        ? {
            x: Math.max(0, Math.min(5000, Math.round(sanitized.x))),
            y: Math.max(0, Math.min(5000, Math.round(sanitized.y))),
            width: Math.round(sanitized.width),
            height: Math.round(sanitized.height),
          }
        : clampRectToWorld(
            sanitized.x,
            sanitized.y,
            Math.abs(sanitized.width),
            Math.abs(sanitized.height)
          );

      if (idx >= 0) {
        const existing = room.shapes[idx];
        if (!canModifyExisting(room, uid, 'shape', existing)) return;
        const updated: ShapeItem = {
          ...sanitized,
          ...clamped,
          authorId: existing.authorId || uid,
          authorName: existing.authorName || author?.name || sanitized.authorName,
        };
        room.shapes[idx] = updated;
        publicPersistence.scheduleSave(room);
        socket.to(joinedRoomId).emit('shape:upsert', updated);
      } else {
        if (room.shapes.length >= ANVA_CONFIG.security.maxShapesPerRoom) return;
        room.lastActiveAt = Date.now();
        const owned: ShapeItem = {
          ...sanitized,
          ...clamped,
          authorId: uid,
          authorName: author?.name || sanitized.authorName,
        };
        room.shapes.push(owned);
        publicPersistence.scheduleSave(room);
        socket.to(joinedRoomId).emit('shape:upsert', owned);
      }
    });

    socket.on('shape:delete', (payload: string | { id?: string; confirmed?: boolean }) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const { id, confirmed } = parseDeletePayload(payload);
      if (!id) return;
      const uid = getUserIdForSocket(room, socket.id);
      const existing = room.shapes.find((sh) => sh.id === id);
      if (!existing) return;
      const allowed =
        isAdminSession() ||
        !existing.authorId ||
        existing.authorId === uid ||
        (isPrivateRoomHost(room, uid) && confirmed);
      if (!allowed) return;
      room.shapes = room.shapes.filter((sh) => sh.id !== id);
      publicPersistence.scheduleSave(room);
      socket.to(joinedRoomId).emit('shape:delete', id);
    });

    socket.on('barrier:upsert', (item: BarrierZoneItem) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const author = room.users.get(uid);
      const sanitized = sanitizeBarrierItemPayload(item, uid, author?.name || item?.authorName);
      if (!sanitized) return;
      const clamped = clampRectToWorld(
        sanitized.x,
        sanitized.y,
        Math.abs(sanitized.width),
        Math.abs(sanitized.height),
        5000,
        5000,
        80
      );
      const idx = room.barriers.findIndex((b) => b.id === sanitized.id);
      if (idx >= 0) {
        const existing = room.barriers[idx];
        if (!canModifyExisting(room, uid, 'barrier', existing)) return;
        const updated: BarrierZoneItem = {
          ...sanitized,
          ...clamped,
          authorId: existing.authorId || uid,
          authorName: existing.authorName || author?.name || sanitized.authorName,
        };
        room.barriers[idx] = updated;
        publicPersistence.scheduleSave(room);
        socket.to(joinedRoomId).emit('barrier:upsert', updated);
      } else {
        // Barrier creation is temporarily locked to NOTRI / NOTRI Pro users
        socket.emit('barrier:locked', {
          rejectedId: sanitized.id,
          message: BARRIER_LOCKED_MESSAGE,
        });
        return;
      }
    });

    socket.on('barrier:delete', (payload: string | { id?: string; confirmed?: boolean }) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const { id, confirmed } = parseDeletePayload(payload);
      if (!id) return;
      const uid = getUserIdForSocket(room, socket.id);
      const existing = room.barriers.find((b) => b.id === id);
      if (!existing) return;
      const allowed =
        isAdminSession() ||
        !existing.authorId ||
        existing.authorId === uid ||
        (isPrivateRoomHost(room, uid) && confirmed);
      if (!allowed) return;
      room.barriers = room.barriers.filter((b) => b.id !== id);
      publicPersistence.scheduleSave(room);
      socket.to(joinedRoomId).emit('barrier:delete', id);
    });

    socket.on('board:clear', () => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      room.strokes = room.strokes.filter((s) => s.authorId && s.authorId !== uid);
      room.texts = room.texts.filter((t) => t.authorId && t.authorId !== uid);
      room.images = room.images.filter((im) => im.authorId && im.authorId !== uid);
      pruneOrphanImageInteractions(room);
      room.shapes = room.shapes.filter((sh) => sh.authorId && sh.authorId !== uid);
      room.barriers = room.barriers.filter((b) => b.authorId && b.authorId !== uid);
      publicPersistence.scheduleSave(room);
      socket.to(joinedRoomId).emit('board:clear-author', uid);
    });

    // Per-author Undo/Redo sync: replaces ONLY this author's own items, never touching other users!
    socket.on('board:sync-author', (slice: AuthorBoardSlice) => {
      if (!joinedRoomId || !slice) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const authorName = room.users.get(uid)?.name;
      const existingBarrierIds = new Set(room.barriers.map((b) => b.id));
      const ownedSlice: AuthorBoardSlice = {
        strokes: (slice.strokes || [])
          .map((s) => sanitizeStrokeItemPayload(s, uid, authorName || s?.authorName))
          .filter((x): x is StrokeItem => Boolean(x)),
        texts: (slice.texts || [])
          .map((t) => sanitizeTextItemPayload(t, uid, authorName || t?.authorName))
          .filter((x): x is TextItem => Boolean(x)),
        images: (slice.images || [])
          .map((im) => sanitizeImageItemPayload(im, uid, authorName || im?.authorName))
          .filter((x): x is BoardImageItem => Boolean(x)),
        shapes: (slice.shapes || [])
          .map((sh) => sanitizeShapeItemPayload(sh, uid, authorName || sh?.authorName))
          .filter((x): x is ShapeItem => Boolean(x)),
        // Barrier creation is locked: never let author sync re-introduce or inject new barriers
        barriers: (slice.barriers || [])
          .map((b) => sanitizeBarrierItemPayload(b, uid, authorName || b?.authorName))
          .filter((x): x is BarrierZoneItem => x !== null && existingBarrierIds.has(x.id)),
      };
      const merged = mergeAuthorBoardSlice(
        {
          strokes: room.strokes,
          texts: room.texts,
          images: room.images,
          shapes: room.shapes,
          barriers: room.barriers,
        },
        uid,
        ownedSlice
      );
      room.strokes = merged.strokes.slice(-ANVA_CONFIG.security.maxStrokesPerRoom);
      room.texts = merged.texts.slice(-ANVA_CONFIG.security.maxTextsPerRoom);
      room.images = merged.images.slice(-ANVA_CONFIG.security.maxImagesPerRoom);
      pruneOrphanImageInteractions(room);
      room.shapes = merged.shapes.slice(-ANVA_CONFIG.security.maxShapesPerRoom);
      room.barriers = (merged.barriers ?? []).slice(-ANVA_CONFIG.security.maxBarriersPerRoom);
      room.lastActiveAt = Date.now();
      publicPersistence.scheduleSave(room);
      socket.to(joinedRoomId).emit('board:author-synced', {
        authorId: uid,
        slice: ownedSlice,
      });
    });

    socket.on(
      'board:replace',
      (payload: {
        title: string;
        strokes: StrokeItem[];
        texts: TextItem[];
        images: BoardImageItem[];
        shapes: ShapeItem[];
        barriers?: BarrierZoneItem[];
        infoCenter?: InfoCenterNotice | null;
      }) => {
        if (!joinedRoomId || !payload) return;
        if (isPublicRoom(joinedRoomId)) return;
        const room = rooms.get(joinedRoomId);
        if (!room) return;
        const uid = getUserIdForSocket(room, socket.id);
        const canReplace =
          isAdminSession() || room.hostId === uid || room.firstUserId === uid || room.users.size <= 1;
        if (!canReplace) return;

        const authorName = room.users.get(uid)?.name;
        const cleanTitle = sanitizeBoardTitle(payload.title, 'Anva World');
        const cleanStrokes = (Array.isArray(payload.strokes) ? payload.strokes : [])
          .slice(0, ANVA_CONFIG.security.maxStrokesPerRoom)
          .map((s) => sanitizeStrokeItemPayload(s, s?.authorId || uid, s?.authorName || authorName))
          .filter((x): x is StrokeItem => Boolean(x));
        const cleanTexts = (Array.isArray(payload.texts) ? payload.texts : [])
          .slice(0, ANVA_CONFIG.security.maxTextsPerRoom)
          .map((t) => sanitizeTextItemPayload(t, t?.authorId || uid, t?.authorName || authorName))
          .filter((x): x is TextItem => Boolean(x));
        const cleanImages = (Array.isArray(payload.images) ? payload.images : [])
          .slice(0, ANVA_CONFIG.security.maxImagesPerRoom)
          .map((im) => sanitizeImageItemPayload(im, im?.authorId || uid, im?.authorName || authorName))
          .filter((x): x is BoardImageItem => Boolean(x))
          .map((im) => {
            if (
              im.src.toLowerCase().startsWith('data:image/') ||
              im.src.startsWith('anva-media:v1:')
            ) {
              try {
                const sealedUrl = mediaVault.sealDataImageOrEnvelope(im.src, room.roomId);
                if (sealedUrl) return { ...im, src: sealedUrl };
              } catch {
                return im;
              }
            }
            return im;
          });
        const cleanShapes = (Array.isArray(payload.shapes) ? payload.shapes : [])
          .slice(0, ANVA_CONFIG.security.maxShapesPerRoom)
          .map((sh) => sanitizeShapeItemPayload(sh, sh?.authorId || uid, sh?.authorName || authorName))
          .filter((x): x is ShapeItem => Boolean(x));
        const cleanBarriers = (Array.isArray(payload.barriers) ? payload.barriers : [])
          .slice(0, ANVA_CONFIG.security.maxBarriersPerRoom)
          .map((b) => sanitizeBarrierItemPayload(b, b?.authorId || uid, b?.authorName || authorName))
          .filter((x): x is BarrierZoneItem => Boolean(x));

        room.title = cleanTitle;
        room.strokes = cleanStrokes;
        room.texts = cleanTexts;
        room.images = cleanImages;
        pruneOrphanImageInteractions(room);
        const cleanInfoCenter =
          'infoCenter' in payload
            ? sanitizeInfoCenterNotice(payload.infoCenter, {
                updatedByName: authorName,
                updatedAt: Date.now(),
              })
            : room.infoCenter;
        room.shapes = cleanShapes;
        room.barriers = cleanBarriers;
        room.infoCenter = cleanInfoCenter;
        room.lastActiveAt = Date.now();

        socket.to(joinedRoomId).emit('board:replace', {
          title: cleanTitle,
          strokes: cleanStrokes,
          texts: cleanTexts,
          images: cleanImages,
          shapes: cleanShapes,
          barriers: cleanBarriers,
          infoCenter: cleanInfoCenter,
        });
      }
    );

    // Dedicated Server Coordinate & Movement Action Processor:
    // Client reports discrete movement intents (walkTo / steer / stop / teleport);
    // server validates coordinates & broadcasts one compact action so other clients
    // reproduce smooth walking animations locally at 60fps with minimal bandwidth.
    socket.on('move:action', (packet: ClientMoveActionPacket) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const current = room.users.get(uid);
      if (!current) return;

      const prevMotion =
        room.motionStates.get(uid) ??
        createServerActorMotionState(uid, current.x, current.y, current.facing);

      const { actor, broadcast, correction } = processClientMoveAction(
        prevMotion,
        packet,
        INFO_CENTER_OBSTACLES
      );
      room.motionStates.set(uid, actor);
      current.x = Math.round(actor.x);
      current.y = Math.round(actor.y);
      current.facing = actor.facing;
      current.isMoving = actor.isMoving;

      // Broadcast authoritative movement action immediately to all other peers in room
      socket.to(joinedRoomId).emit('world:move-action', broadcast);

      if (correction) {
        socket.emit('pos:correct', correction);
      }
    });

    // Legacy compact MMORPG X:Y coordinate packet (kept for backwards compatibility)
    socket.on('pos:move', (packet: PositionPacket) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const current = room.users.get(uid);
      if (!current) return;

      const validated = validateServerPositionPacket(
        { x: current.x, y: current.y, facing: current.facing },
        packet,
        INFO_CENTER_OBSTACLES
      );

      const changed =
        validated.x !== current.x ||
        validated.y !== current.y ||
        validated.facing !== current.facing ||
        validated.isMoving !== current.isMoving;

      if (changed) {
        current.x = validated.x;
        current.y = validated.y;
        current.facing = validated.facing;
        current.isMoving = validated.isMoving;
        room.motionStates.set(
          uid,
          createServerActorMotionState(uid, validated.x, validated.y, validated.facing)
        );

        room.dirtyPositions.set(uid, {
          id: uid,
          x: validated.x,
          y: validated.y,
          f: validated.facing === 'left' ? 'L' : 'R',
          m: validated.isMoving ? 1 : 0,
          seq: validated.seq,
        });
      }

      if (validated.corrected) {
        socket.emit('pos:correct', {
          x: validated.x,
          y: validated.y,
          seq: validated.seq,
          blocked: validated.blocked,
        });
      }
    });

    // Stage 3: Server-authoritative mutual cursor visibility toggle (default: 'off')
    socket.on(
      'cursor:visibility',
      (
        payload: { mode?: CursorVisibilityMode },
        ack?: (res: { mode: CursorVisibilityMode }) => void
      ) => {
        const nextMode = normalizeClientCursorVisibility(payload?.mode, false);
        if (joinedRoomId) {
          const room = rooms.get(joinedRoomId);
          if (room) {
            room.socketCursorVisibility.set(socket.id, nextMode);
            if (!shouldEmitOwnCursor(nextMode)) {
              const uid = getUserIdForSocket(room, socket.id);
              const current = room.users.get(uid);
              if (current) {
                current.cursorX = null;
                current.cursorY = null;
              }
              socket.to(joinedRoomId).emit('cursor:hide', { id: uid });
            }
          }
        }
        if (typeof ack === 'function') {
          ack({ mode: nextMode });
        }
      }
    );

    // Separate lightweight volatile channel for collaborator pointers (strictly mutual opt-in)
    socket.on('cursor:move', (packet: CursorPacket) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const senderMode =
        room.socketCursorVisibility.get(socket.id) ?? ANVA_CONFIG.roomTools.defaultCursorVisibility;
      if (!shouldEmitOwnCursor(senderMode)) return;

      const uid = getUserIdForSocket(room, socket.id);
      const current = room.users.get(uid);
      if (!current) return;
      if (!Number.isFinite(packet?.x) || !Number.isFinite(packet?.y)) return;
      const cx = Math.round(packet.x);
      const cy = Math.round(packet.y);
      current.cursorX = cx;
      current.cursorY = cy;

      for (const peerSocketId of room.socketToUserId.keys()) {
        if (peerSocketId === socket.id) continue;
        // Skip players currently in Spatial Rift so whiteboard cursors never cause link bufferbloat
        if (room.riftDeltaSocketIds.has(peerSocketId) || room.riftRawSockets.has(peerSocketId)) {
          continue;
        }
        const recipientMode =
          room.socketCursorVisibility.get(peerSocketId) ??
          ANVA_CONFIG.roomTools.defaultCursorVisibility;
        if (!shouldForwardCursorToRecipient(senderMode, recipientMode)) continue;
        io.to(peerSocketId).volatile.emit('cursor:moved', {
          id: uid,
          x: cx,
          y: cy,
        });
      }
    });

    // Discrete profile / idle / voice / role updates with host exclusivity enforcement
    socket.on('avatar:update', (patch: Partial<ChibiUser>) => {
      if (!joinedRoomId || !patch || typeof patch !== 'object') return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const current = room.users.get(uid);
      if (!current) return;
      const pubRoom = isPublicRoom(joinedRoomId);

      let nextX = current.x;
      let nextY = current.y;
      if (typeof patch.x === 'number' && typeof patch.y === 'number') {
        const safe = findNearestWalkablePoint(patch.x, patch.y, INFO_CENTER_OBSTACLES);
        nextX = Math.round(safe.x);
        nextY = Math.round(safe.y);
      }

      const nextRole = !pubRoom && room.hostId === uid ? 'teacher' : 'student';
      const nextName =
        typeof patch.name === 'string'
          ? sanitizeDisplayName(patch.name, current.name)
          : current.name;
      if (authenticatedUser) {
        authenticatedUser = accountDb.getUserById(authenticatedUser.id) ?? authenticatedUser;
      }
      const nextIsNotriPro = Boolean(authenticatedUser?.isNotriPro);
      const nextIsNotri = hasNotriAccess(nextName, {
        isNotri: Boolean(authenticatedUser?.isNotri),
        isNotriPro: nextIsNotriPro,
      });
      const storedAvatarUpdatedAt = accountDb.getAvatarUpdatedAt(getQuotaOwnerKey());
      const resolvedCustomAvatar =
        authenticatedUser?.customAvatarUrl ?? (nextIsNotri ? current.customAvatarUrl ?? null : null);
      const nextNotriStyle = nextIsNotri
        ? sanitizeNotriStylePayload(patch.notriStyle ?? authenticatedUser?.notriStyle ?? current.notriStyle, {
            preserveExistingAvatar: resolvedCustomAvatar,
            avatarUpdatedAt: storedAvatarUpdatedAt,
            allowCustomNameFont: nextIsNotriPro,
          })
        : undefined;

      const updated: ChibiUser = {
        ...current,
        ...patch,
        id: uid,
        username: authenticatedUser?.username ?? current.username,
        xp: authenticatedUser?.xp ?? current.xp ?? 0,
        isAdmin: Boolean(authenticatedUser?.isAdmin),
        isNotri: nextIsNotri,
        isNotriPro: nextIsNotriPro,
        notriStyle: nextNotriStyle,
        customAvatarUrl: nextIsNotri
          ? nextNotriStyle?.customAvatarUrl ?? resolvedCustomAvatar
          : authenticatedUser?.customAvatarUrl ?? null,
        presenceStatus: authenticatedUser?.presenceStatus ?? current.presenceStatus ?? 'online',
        bioStatus: authenticatedUser?.bioStatus ?? current.bioStatus ?? null,
        profileBannerColor: authenticatedUser?.profileBannerColor ?? current.profileBannerColor ?? null,
        profileBorderId: authenticatedUser?.profileBorderId ?? current.profileBorderId ?? null,
        name: nextName,
        avatarId:
          typeof patch.avatarId === 'string'
            ? sanitizeIdentifierId(patch.avatarId, 40) || current.avatarId
            : current.avatarId,
        color:
          typeof patch.color === 'string'
            ? sanitizeColor(patch.color, current.color)
            : current.color,
        isMicOn: pubRoom ? false : Boolean(patch.isMicOn ?? current.isMicOn),
        audioLevel: pubRoom
          ? 0
          : typeof patch.audioLevel === 'number' && Number.isFinite(patch.audioLevel)
          ? Math.max(0, Math.min(1, patch.audioLevel))
          : current.audioLevel,
        role: nextRole,
        x: nextX,
        y: nextY,
      };
      room.users.set(uid, updated);
      socket.emit('image:quota-updated', buildDailyImageQuota(updated, room.roomId));
      if (updated.name !== current.name) {
        accountDb.updateImageHeartUserName(room.roomId, uid, updated.name);
        for (const rec of room.imageInteractions.values()) {
          if (rec.hearts.has(uid)) {
            rec.hearts.set(uid, updated.name);
            io.to(joinedRoomId).emit(
              'image:interaction-updated',
              serializeImageModerationRecord(rec, room.users.size, imageModConfig)
            );
          }
        }
      }
      io.to(joinedRoomId).emit('avatar:updated', {
        user: updated,
        hostId: room.hostId,
        firstUserId: room.firstUserId,
      });
    });

    // NOTRI Premium Customization & Custom Avatar Upload (strict image magic-bytes, <=2MB, <=2000x2000, unlimited for NOTRI)
    socket.on(
      'notri:update-style',
      async (
        payload: { style?: Partial<NotriStyleConfig>; newAvatarDataUrl?: string | null },
        ack?: (res: {
          ok: boolean;
          error?: string;
          notriStyle?: NotriStyleConfig;
          customAvatarUrl?: string | null;
          avatarUpdatedAt?: number | null;
          cooldownRemainingMs?: number;
        }) => void
      ) => {
        const reply = (res: {
          ok: boolean;
          error?: string;
          notriStyle?: NotriStyleConfig;
          customAvatarUrl?: string | null;
          avatarUpdatedAt?: number | null;
          cooldownRemainingMs?: number;
        }) => {
          if (typeof ack === 'function') ack(res);
        };
        if (!joinedRoomId) {
          reply({ ok: false, error: 'Chưa tham gia phòng.' });
          return;
        }
        const room = rooms.get(joinedRoomId);
        if (!room) {
          reply({ ok: false, error: 'Phòng không tồn tại.' });
          return;
        }
        const uid = getUserIdForSocket(room, socket.id);
        const current = room.users.get(uid);
        if (!current || !hasNotriAccess(current.name, { isNotri: current.isNotri, isNotriPro: current.isNotriPro })) {
          reply({ ok: false, error: 'Chỉ dành cho người dùng có NOTRI hoặc NOTRI Pro' });
          return;
        }

        const ownerKey = getQuotaOwnerKey();
        let nextAvatarUrl: string | null = current.customAvatarUrl ?? null;
        let nextAvatarUpdatedAt: number | null = accountDb.getAvatarUpdatedAt(ownerKey);

        if (payload?.newAvatarDataUrl !== undefined) {
          // Unlimited avatar changes for all NOTRI & NOTRI Pro members
          if (payload.newAvatarDataUrl === null) {
            nextAvatarUrl = null;
            nextAvatarUpdatedAt = Date.now();
            accountDb.setAvatarUpdatedAt(ownerKey, nextAvatarUpdatedAt);
          } else {
            const check = validateAvatarDataUrl(payload.newAvatarDataUrl);
            if (!check.ok) {
              reply({ ok: false, error: check.error });
              return;
            }
            const parsedAvatar = parseDataImageUrl(check.normalizedDataUrl);
            if (parsedAvatar) {
              const nsfw = await screenImageBufferForNsfw(parsedAvatar.bytes, parsedAvatar.mimeType);
              if (nsfw.blocked) {
                reply({ ok: false, error: nsfw.reason });
                return;
              }
            }
            nextAvatarUrl = check.normalizedDataUrl;
            nextAvatarUpdatedAt = Date.now();
            accountDb.setAvatarUpdatedAt(ownerKey, nextAvatarUpdatedAt);
          }
        }

        const mergedStyle = sanitizeNotriStylePayload(
          { ...(current.notriStyle ?? {}), ...(payload?.style ?? {}), customAvatarUrl: nextAvatarUrl },
          {
            preserveExistingAvatar: nextAvatarUrl,
            avatarUpdatedAt: nextAvatarUpdatedAt,
            allowCustomNameFont: Boolean(current.isNotriPro),
          }
        );

        if (authenticatedUser) {
          authenticatedUser =
            accountDb.updateUserProfile(authenticatedUser.id, {
              notriStyle: mergedStyle,
              customAvatarUrl: nextAvatarUrl,
            }) ?? authenticatedUser;
        }

        const updated: ChibiUser = {
          ...current,
          isNotri: true,
          notriStyle: mergedStyle,
          customAvatarUrl: nextAvatarUrl,
        };
        room.users.set(uid, updated);
        io.to(joinedRoomId).emit('avatar:updated', {
          user: updated,
          hostId: room.hostId,
          firstUserId: room.firstUserId,
        });
        reply({
          ok: true,
          notriStyle: mergedStyle,
          customAvatarUrl: nextAvatarUrl,
          avatarUpdatedAt: nextAvatarUpdatedAt,
        });
      }
    );

    // Live Anva Studio / Anva Design status, real-time cursor/tool status, viewer tracking & ephemeral session chat
    socket.on(
      'pro:status',
      (payload: { active?: boolean; mode?: ProActivityMode; canvasWidth?: number; canvasHeight?: number }) => {
        if (!joinedRoomId) return;
        const room = rooms.get(joinedRoomId);
        if (!room) return;
        const uid = getUserIdForSocket(room, socket.id);
        const current = room.users.get(uid);
        if (!current) return;
        const active = Boolean(payload?.active);
        const mode: ProActivityMode = payload?.mode === 'design' ? 'design' : 'studio';
        current.isProDrawing = active;
        current.proActivityMode = active ? mode : undefined;
        if (active) {
          const liveSession = getOrCreateProSession(room, uid);
          if (payload?.canvasWidth) {
            liveSession.canvasWidth = sanitizeFiniteNumber(payload.canvasWidth, 1280, 256, 4096);
          }
          if (payload?.canvasHeight) {
            liveSession.canvasHeight = sanitizeFiniteNumber(payload.canvasHeight, 800, 256, 4096);
          }
        } else {
          endArtistProSession(room, uid);
        }
        io.to(joinedRoomId).emit('avatar:updated', {
          user: current,
          hostId: room.hostId,
          firstUserId: room.firstUserId,
        });
        io.to(joinedRoomId).emit('pro:status-changed', {
          userId: uid,
          active,
          mode: active ? mode : undefined,
        });
      }
    );

    // Secret Spatial Rift Mini-Game (Cloud Run offloaded when RIFT_CLOUD_WS_URL is configured;
    // player always remains online in Public Room earning normal +1 XP/min, and results persist to SQLite on exit!)
    socket.on(
      'rift:join',
      (
        arg1?:
          | { delta?: boolean; preferCloud?: boolean; customAvatarUrl?: string | null }
          | ((res: {
              ok: boolean;
              mode?: 'cloud' | 'local';
              selfId?: string;
              snapshot?: ReturnType<RiftArenaEngine['getSnapshot']>;
              deltaMode?: boolean;
              tickMs?: number;
              wsTicket?: string;
              cloudWsUrl?: string;
              cloudTicket?: string;
              error?: string;
            }) => void),
        arg2?: (res: {
          ok: boolean;
          mode?: 'cloud' | 'local';
          selfId?: string;
          snapshot?: ReturnType<RiftArenaEngine['getSnapshot']>;
          deltaMode?: boolean;
          tickMs?: number;
          wsTicket?: string;
          cloudWsUrl?: string;
          cloudTicket?: string;
          error?: string;
        }) => void
      ) => {
        const opts = typeof arg1 === 'object' && arg1 !== null ? arg1 : undefined;
        const ack = typeof arg1 === 'function' ? arg1 : arg2;
        const reply = (res: {
          ok: boolean;
          mode?: 'cloud' | 'local';
          selfId?: string;
          snapshot?: ReturnType<RiftArenaEngine['getSnapshot']>;
          deltaMode?: boolean;
          tickMs?: number;
          wsTicket?: string;
          cloudWsUrl?: string;
          cloudTicket?: string;
          error?: string;
        }) => {
          if (typeof ack === 'function') ack(res);
        };
        if (!joinedRoomId) {
          reply({ ok: false, error: 'Chưa kết nối vào phòng.' });
          return;
        }
        const room = rooms.get(joinedRoomId);
        if (!room || !isPublicRoom(room.roomId)) {
          reply({ ok: false, error: 'Khe nứt không gian chỉ mở tại các phòng Public.' });
          return;
        }
        const uid = getUserIdForSocket(room, socket.id);
        const current = room.users.get(uid);
        if (!current) {
          reply({ ok: false, error: 'Không tìm thấy nhân vật trong phòng.' });
          return;
        }

        // Sync real player avatar cleanly (fresh DB account avatar -> live room avatar -> safe Google photo fallback)
        const freshAccount = authenticatedUser ? accountDb.getUserById(authenticatedUser.id) : null;
        let resolvedCustomAvatar: string | null =
          freshAccount?.customAvatarUrl ?? current.customAvatarUrl ?? null;
        if (!resolvedCustomAvatar && typeof opts?.customAvatarUrl === 'string') {
          const candidate = opts.customAvatarUrl.trim();
          if (
            /^https:\/\/[a-z0-9.-]*googleusercontent\.com\/[^\s<>"']{4,512}$/i.test(candidate)
          ) {
            resolvedCustomAvatar = candidate;
          }
        }
        if (resolvedCustomAvatar !== (current.customAvatarUrl ?? null)) {
          current.customAvatarUrl = resolvedCustomAvatar;
        }

        // Stay online in Public Room (normal +1 XP/min, never Pro drawing +2 XP/min)
        if (current.isProDrawing) {
          current.isProDrawing = false;
          current.proActivityMode = undefined;
          endArtistProSession(room, uid);
          io.to(room.roomId).emit('pro:status-changed', {
            userId: uid,
            active: false,
            mode: undefined,
          });
        }
        current.inRift = true;
        current.isMoving = false;

        // Always join rift channel to suppress heavy room whiteboard broadcasts (bufferbloat protection)
        socket.join(getRiftChannel(room.roomId));
        io.to(room.roomId).emit('avatar:updated', {
          user: current,
          hostId: room.hostId,
          firstUserId: room.firstUserId,
        });

        // CLOUD RUN MODE: offload 100% of Rift game state, physics & 30Hz ticks to Google Cloud Run!
        if (isRiftCloudEnabled && opts?.preferCloud !== false) {
          const nowMs = Date.now();
          const cloudTicket = signRiftCloudTicket(
            {
              sid: createRiftSessionId(),
              uid,
              roomId: room.roomId,
              name: current.name,
              avatarId: current.avatarId,
              customAvatarUrl: resolvedCustomAvatar,
              color: current.color,
              isNotri: Boolean(current.isNotri),
              isNotriPro: Boolean(current.isNotriPro),
              notriStyle: current.notriStyle ?? null,
              isAccount: Boolean(authenticatedUser),
              iat: nowMs,
              exp: nowMs + 45_000,
            },
            riftCloudSecret
          );
          reply({
            ok: true,
            mode: 'cloud',
            selfId: uid,
            cloudWsUrl: riftCloudWsUrl,
            cloudTicket,
            deltaMode: true,
            tickMs: RIFT_TICK_MS,
          });
          return;
        }

        // LOCAL VPS FALLBACK MODE (dev / when RIFT_CLOUD_WS_URL is unset)
        const arena = ensureRiftArenaRunning(room);
        arena.joinPlayer({
          id: uid,
          name: current.name,
          avatarId: current.avatarId,
          customAvatarUrl: resolvedCustomAvatar,
          color: current.color,
          isNotri: Boolean(current.isNotri),
          isNotriPro: Boolean(current.isNotriPro),
          notriStyle: current.notriStyle,
        });

        const useDelta = Boolean(opts?.delta);
        if (useDelta) {
          room.riftDeltaSocketIds.add(socket.id);
        } else {
          room.riftDeltaSocketIds.delete(socket.id);
        }

        const snapshot = arena.getSnapshotForPlayer(uid, useDelta);
        let wsTicket: string | undefined;
        if (useDelta) {
          const nowTs = Date.now();
          if (riftWsTickets.size > 64) {
            for (const [k, v] of riftWsTickets.entries()) {
              if (v.expiresAt < nowTs) riftWsTickets.delete(k);
            }
          }
          wsTicket = crypto.randomBytes(18).toString('base64url');
          riftWsTickets.set(wsTicket, {
            roomId: room.roomId,
            userId: uid,
            socketId: socket.id,
            expiresAt: nowTs + 30_000,
          });
        }
        reply({
          ok: true,
          mode: 'local',
          selfId: uid,
          snapshot,
          deltaMode: useDelta,
          tickMs: RIFT_TICK_MS,
          wsTicket,
        });
      }
    );

    socket.on(
      'rift:leave',
      (
        payload?: { returnX?: number; returnY?: number; signedResult?: string },
        ack?: (res: { ok: boolean; x?: number; y?: number; savedResult?: boolean }) => void
      ) => {
        const reply = (res: { ok: boolean; x?: number; y?: number; savedResult?: boolean }) => {
          if (typeof ack === 'function') ack(res);
        };
        if (!joinedRoomId) {
          reply({ ok: false });
          return;
        }
        const room = rooms.get(joinedRoomId);
        if (!room) {
          reply({ ok: false });
          return;
        }
        const uid = getUserIdForSocket(room, socket.id);
        room.riftDeltaSocketIds.delete(socket.id);
        closeRiftRawSocket(room, socket.id);
        socket.leave(getRiftChannel(room.roomId));

        let savedResult = false;
        // 1. Verify & persist Cloud Run signed receipt if relayed by client (idempotent with webhook!)
        if (typeof payload?.signedResult === 'string' && riftCloudSecret.length >= 16) {
          const verified = verifyRiftResultReceipt(payload.signedResult, riftCloudSecret);
          if (verified && verified.uid === uid) {
            accountDb.recordRiftSessionResult(verified);
            savedResult = true;
          }
        }

        // 2. If local Rift was active, also persist its session result cleanly before removing player
        if (room.riftArena) {
          if (!savedResult) {
            const localStats = room.riftArena.getPlayerSessionStats(uid);
            if (localStats) {
              accountDb.recordRiftSessionResult({
                sid: createRiftSessionId(),
                uid,
                roomId: room.roomId,
                playerName: localStats.playerName,
                peakMass: localStats.peakMass,
                finalMass: localStats.finalMass,
                gameXp: localStats.gameXp,
                gameTier: localStats.gameTier,
                kills: localStats.kills,
                deaths: localStats.deaths,
                durationSec: localStats.durationSec,
                endedAt: Date.now(),
              });
              savedResult = true;
            }
          }
          room.riftArena.leavePlayer(uid);
          stopRiftLoopIfEmpty(room);
        }

        const current = room.users.get(uid);
        if (current) {
          const reqX =
            typeof payload?.returnX === 'number' && Number.isFinite(payload.returnX)
              ? Math.max(RIFT_RETURN_MIN_X, Math.min(RIFT_RETURN_MAX_X, payload.returnX))
              : RIFT_RETURN_DEFAULT_X;
          const reqY =
            typeof payload?.returnY === 'number' && Number.isFinite(payload.returnY)
              ? Math.max(RIFT_RETURN_MIN_Y, Math.min(RIFT_RETURN_MAX_Y, payload.returnY))
              : RIFT_RETURN_DEFAULT_Y;
          const safeReturn = findNearestWalkablePoint(reqX, reqY, INFO_CENTER_OBSTACLES);
          current.inRift = false;
          current.x = safeReturn.x;
          current.y = safeReturn.y;
          current.isMoving = false;

          const motion = room.motionStates.get(uid);
          if (motion) {
            motion.x = safeReturn.x;
            motion.y = safeReturn.y;
            motion.kind = 'idle';
          }
          io.to(room.roomId).emit('avatar:updated', {
            user: current,
            hostId: room.hostId,
            firstUserId: room.firstUserId,
          });
          reply({ ok: true, x: safeReturn.x, y: safeReturn.y, savedResult });
          return;
        }
        reply({ ok: true, savedResult });
      }
    );

    const parseRiftCoords = (
      payload?: { x?: number; y?: number } | [number, number]
    ): [number, number] | null => {
      if (Array.isArray(payload) && payload.length >= 2) {
        const x = payload[0];
        const y = payload[1];
        if (typeof x === 'number' && typeof y === 'number') return [x, y];
      } else if (payload && typeof payload === 'object') {
        const { x, y } = payload as { x?: number; y?: number };
        if (typeof x === 'number' && typeof y === 'number') return [x, y];
      }
      return null;
    };

    socket.on('rift:input', (payload?: { x?: number; y?: number } | [number, number]) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room?.riftArena) return;
      const uid = getUserIdForSocket(room, socket.id);
      const coords = parseRiftCoords(payload);
      if (coords) {
        room.riftArena.setPlayerInput(uid, coords[0], coords[1]);
      }
    });

    socket.on('rift:split', (payload?: { x?: number; y?: number } | [number, number]) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room?.riftArena) return;
      const uid = getUserIdForSocket(room, socket.id);
      const coords = parseRiftCoords(payload);
      if (coords) {
        room.riftArena.setPlayerInput(uid, coords[0], coords[1]);
      }
      room.riftArena.splitPlayer(uid);
    });

    socket.on('rift:eject', (payload?: { x?: number; y?: number } | [number, number]) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room?.riftArena) return;
      const uid = getUserIdForSocket(room, socket.id);
      const coords = parseRiftCoords(payload);
      if (coords) {
        room.riftArena.setPlayerInput(uid, coords[0], coords[1]);
      }
      room.riftArena.ejectPlayerMass(uid);
    });

    socket.on('rift:ping', (_clientTs?: number, ack?: (serverTs: number) => void) => {
      if (typeof ack === 'function') ack(Date.now());
    });

    socket.on('rift:respawn', (ack?: (res: { ok: boolean }) => void) => {
      const reply = (ok: boolean) => {
        if (typeof ack === 'function') ack({ ok });
      };
      if (!joinedRoomId) {
        reply(false);
        return;
      }
      const room = rooms.get(joinedRoomId);
      if (!room?.riftArena) {
        reply(false);
        return;
      }
      const uid = getUserIdForSocket(room, socket.id);
      reply(room.riftArena.respawnPlayer(uid));
    });

    socket.on(
      'pro:preview',
      (payload: { dataUrl?: string; canvasWidth?: number; canvasHeight?: number }) => {
        if (!joinedRoomId || typeof payload?.dataUrl !== 'string') return;
        const room = rooms.get(joinedRoomId);
        if (!room) return;
        const uid = getUserIdForSocket(room, socket.id);
        const current = room.users.get(uid);
        if (!current) return;
        const safeUrl = sanitizeSafeUrl(payload.dataUrl, {
          allowDataImage: true,
          allowRelativeAsset: false,
          maxLength: 650_000,
        });
        if (!safeUrl) return;
        current.isProDrawing = true;
        const updatedAt = Date.now();
        const liveSession = getOrCreateProSession(room, uid);
        const canvasWidth = sanitizeFiniteNumber(
          payload.canvasWidth,
          liveSession.canvasWidth || 1280,
          256,
          4096
        );
        const canvasHeight = sanitizeFiniteNumber(
          payload.canvasHeight,
          liveSession.canvasHeight || 800,
          256,
          4096
        );
        liveSession.canvasWidth = canvasWidth;
        liveSession.canvasHeight = canvasHeight;
        room.proPreviews.set(uid, { dataUrl: safeUrl, updatedAt, canvasWidth, canvasHeight });
        // Exclude Rift players from heavy 100–650KB Pro Live preview frames to prevent ISP/tunnel bufferbloat
        socket.to(joinedRoomId).except(getRiftChannel(joinedRoomId)).emit('pro:preview', {
          userId: uid,
          dataUrl: safeUrl,
          updatedAt,
          canvasWidth,
          canvasHeight,
        });
      }
    );

    socket.on('pro:cursor', (payload: Partial<ProLiveCursorPacket>) => {
      if (!joinedRoomId || !payload || typeof payload !== 'object') return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const current = room.users.get(uid);
      if (!current || !current.isProDrawing) return;
      const liveSession = getOrCreateProSession(room, uid);

      let toolStatus: ProLiveToolStatus | undefined;
      if (payload.toolStatus && typeof payload.toolStatus === 'object') {
        const ts = payload.toolStatus;
        toolStatus = {
          toolId: sanitizeIdentifierId(ts.toolId, 32) || 'ink',
          toolLabel: sanitizePlainText(ts.toolLabel, 48, { allowNewlines: false, trim: true }) || 'Bút vẽ',
          brushSize: sanitizeFiniteNumber(ts.brushSize, 4, 1, 200),
          opacity: sanitizeFiniteNumber(ts.opacity, 1, 0.01, 1),
          color: sanitizeColor(ts.color, '#111827'),
          isEraser: Boolean(ts.isEraser),
          canvasWidth: sanitizeFiniteNumber(ts.canvasWidth, liveSession.canvasWidth || 1280, 256, 4096),
          canvasHeight: sanitizeFiniteNumber(ts.canvasHeight, liveSession.canvasHeight || 800, 256, 4096),
        };
        liveSession.toolStatus = toolStatus;
        liveSession.canvasWidth = toolStatus.canvasWidth;
        liveSession.canvasHeight = toolStatus.canvasHeight;
      }

      const packet: ProLiveCursorPacket = {
        userId: uid,
        xNorm: sanitizeFiniteNumber(payload.xNorm, 0.5, 0, 1),
        yNorm: sanitizeFiniteNumber(payload.yNorm, 0.5, 0, 1),
        sizeNorm: sanitizeFiniteNumber(payload.sizeNorm, 0.01, 0.001, 0.4),
        color: sanitizeColor(payload.color, '#111827'),
        isEraser: Boolean(payload.isEraser),
        isDrawing: Boolean(payload.isDrawing),
        visible: Boolean(payload.visible),
        toolStatus: toolStatus ?? liveSession.toolStatus ?? undefined,
      };
      liveSession.cursor = packet;
      socket.to(joinedRoomId).except(getRiftChannel(joinedRoomId)).emit('pro:cursor', packet);
    });

    socket.on(
      'pro:spectate',
      (
        payload: { targetUserId?: string },
        ack?: (res: {
          ok: boolean;
          userId?: string;
          isProDrawing?: boolean;
          dataUrl?: string | null;
          updatedAt?: number | null;
          canvasWidth?: number;
          canvasHeight?: number;
          cursor?: ProLiveCursorPacket | null;
          toolStatus?: ProLiveToolStatus | null;
          viewers?: ProLiveViewer[];
          messages?: ProLiveChatMessage[];
        }) => void
      ) => {
        const reply = (res: {
          ok: boolean;
          userId?: string;
          isProDrawing?: boolean;
          dataUrl?: string | null;
          updatedAt?: number | null;
          canvasWidth?: number;
          canvasHeight?: number;
          cursor?: ProLiveCursorPacket | null;
          toolStatus?: ProLiveToolStatus | null;
          viewers?: ProLiveViewer[];
          messages?: ProLiveChatMessage[];
        }) => {
          if (typeof ack === 'function') ack(res);
        };
        if (!joinedRoomId || typeof payload?.targetUserId !== 'string') {
          reply({ ok: false });
          return;
        }
        const room = rooms.get(joinedRoomId);
        if (!room) {
          reply({ ok: false });
          return;
        }
        const viewerUid = getUserIdForSocket(room, socket.id);
        const viewerUser = room.users.get(viewerUid);
        const targetId = payload.targetUserId.trim();
        const target = room.users.get(targetId);
        const preview = room.proPreviews.get(targetId);
        removeViewerFromProSessions(room, viewerUid);

        let liveSession: ProLiveSessionState | null = null;
        if (target?.isProDrawing) {
          liveSession = getOrCreateProSession(room, targetId);
          if (viewerUid !== targetId && viewerUser) {
            const wasAlreadyViewing = liveSession.viewers.has(viewerUid);
            liveSession.viewers.set(viewerUid, {
              userId: viewerUid,
              username: viewerUser.username,
              name: viewerUser.name,
              avatarId: viewerUser.avatarId,
            });
            emitProViewersUpdated(room, targetId, liveSession);
            if (!wasAlreadyViewing) {
              const viewerHandle = viewerUser.username
                ? `@${viewerUser.username}`
                : `@${viewerUser.name.replace(/^@+/, '')}`;
              const joinMsg: ProLiveChatMessage = {
                id: `plive_join_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                artistId: targetId,
                userId: viewerUid,
                userName: viewerUser.name,
                senderHandle: viewerHandle,
                avatarId: viewerUser.avatarId,
                text: `${viewerHandle} vừa vào phòng xem live vẽ`,
                createdAt: Date.now(),
                isSystem: true,
              };
              liveSession.messages.push(joinMsg);
              if (liveSession.messages.length > 80) {
                liveSession.messages = liveSession.messages.slice(-80);
              }
              io.to(joinedRoomId).emit('pro:live-chat-message', joinMsg);
            }
          }
        }

        reply({
          ok: Boolean(target),
          userId: targetId,
          isProDrawing: Boolean(target?.isProDrawing),
          dataUrl: preview?.dataUrl ?? null,
          updatedAt: preview?.updatedAt ?? null,
          canvasWidth: preview?.canvasWidth ?? liveSession?.canvasWidth ?? 1280,
          canvasHeight: preview?.canvasHeight ?? liveSession?.canvasHeight ?? 800,
          cursor: liveSession?.cursor ?? null,
          toolStatus: liveSession?.toolStatus ?? null,
          viewers: liveSession ? Array.from(liveSession.viewers.values()) : [],
          messages: liveSession ? [...liveSession.messages] : [],
        });
      }
    );

    socket.on('pro:spectate-leave', () => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const viewerUid = getUserIdForSocket(room, socket.id);
      removeViewerFromProSessions(room, viewerUid);
    });

    socket.on('pro:live-chat', (payload: { artistId?: string; id?: string; text?: string }) => {
      if (!joinedRoomId || !payload || typeof payload.artistId !== 'string') return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const artistId = payload.artistId.trim();
      const artist = room.users.get(artistId);
      if (!artist?.isProDrawing) return;

      const spamRes = spamLimiter.consume(`${joinedRoomId}:prolive:${uid}`);
      if (!spamRes.allowed) {
        socket.emit('spam:cooldown', {
          scope: 'chat',
          cooldownUntil: spamRes.cooldownUntil,
          remainingMs: spamRes.remainingMs,
        });
        return;
      }

      const sender = room.users.get(uid);
      const cleanText = sanitizeChatText(payload.text);
      if (!cleanText) return;

      const liveSession = getOrCreateProSession(room, artistId);
      const senderIsNotri = Boolean(
        sender && hasNotriAccess(sender.name, { isNotri: sender.isNotri, isNotriPro: sender.isNotriPro })
      );
      const senderHandle = sender?.username
        ? `@${sender.username}`
        : `@${(sender?.name || 'Khách').replace(/^@+/, '')}`;
      const msg: ProLiveChatMessage = {
        id:
          sanitizeIdentifierId(payload.id, 64) ||
          `plive_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        artistId,
        userId: uid,
        userName: sender?.name || 'Thành viên',
        senderHandle,
        avatarId: sender?.avatarId || 'nian',
        text: cleanText,
        createdAt: Date.now(),
        isArtist: uid === artistId,
        isNotri: senderIsNotri,
        notriStyle: senderIsNotri ? sender?.notriStyle : undefined,
      };
      liveSession.messages.push(msg);
      if (liveSession.messages.length > 80) {
        liveSession.messages = liveSession.messages.slice(-80);
      }
      io.to(joinedRoomId).emit('pro:live-chat-message', msg);
    });

    // Targeted Magic Summon (30s cooldown) & Teleport (10s cooldown) — open to all room participants
    socket.on(
      'magic:summon-cast',
      (payload: { targetUserId: string; x: number; y: number; facing?: 'left' | 'right'; summonerName?: string }) => {
        if (!joinedRoomId || !payload?.targetUserId) return;
        const room = rooms.get(joinedRoomId);
        if (!room) return;
        const uid = getUserIdForSocket(room, socket.id);
        const sender = room.users.get(uid);
        const target = room.users.get(payload.targetUserId);
        if (!sender || !target || payload.targetUserId === uid) return;

        const now = Date.now();
        const readyAt = room.summonCooldowns.get(uid) ?? 0;
        if (now < readyAt) {
          socket.emit('magic:cooldown', {
            action: 'summon',
            remainingMs: readyAt - now,
          });
          return;
        }
        room.summonCooldowns.set(uid, now + SUMMON_COOLDOWN_MS);

        const summonId = `sum_${now}_${Math.random().toString(36).slice(2, 6)}`;
        const summonerName = payload.summonerName || sender.name;
        const castX = Number.isFinite(payload.x) ? payload.x : sender.x;
        const castY = Number.isFinite(payload.y) ? payload.y : sender.y;

        io.to(joinedRoomId).emit('teacher:summon-cast', {
          summonId,
          summonerId: uid,
          summonerName,
          targetUserId: payload.targetUserId,
          x: castX,
          y: castY,
        });

        const reqPayload: SummonRequestPayload = {
          summonId,
          summonerId: uid,
          summonerName,
          targetUserId: payload.targetUserId,
          x: castX,
          y: castY,
          facing: payload.facing ?? sender.facing ?? 'right',
        };

        // Deliver blinking consent prompt specifically to the targeted participant
        const targetRoomId = joinedRoomId;
        setTimeout(() => {
          const liveRoom = rooms.get(targetRoomId);
          if (!liveRoom) return;
          for (const [sid, mappedUid] of liveRoom.socketToUserId.entries()) {
            if (mappedUid === payload.targetUserId) {
              io.to(sid).emit('teacher:summon-request', reqPayload);
            }
          }
        }, 900);
      }
    );

    socket.on('magic:teleport-to', (payload: { targetUserId: string }) => {
      if (!joinedRoomId || !payload?.targetUserId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const caster = room.users.get(uid);
      const target = room.users.get(payload.targetUserId);
      if (!caster || !target || payload.targetUserId === uid) return;

      const now = Date.now();
      const readyAt = room.teleportCooldowns.get(uid) ?? 0;
      if (now < readyAt) {
        socket.emit('magic:cooldown', {
          action: 'teleport',
          remainingMs: readyAt - now,
        });
        return;
      }
      room.teleportCooldowns.set(uid, now + TELEPORT_COOLDOWN_MS);

      const offsetX = target.facing === 'right' ? -72 : 72;
      const safeDest = findNearestWalkablePoint(
        target.x + offsetX,
        target.y + 8,
        INFO_CENTER_OBSTACLES
      );
      const destX = Math.round(safeDest.x);
      const destY = Math.round(safeDest.y);
      const nextFacing: 'left' | 'right' = target.x >= destX ? 'right' : 'left';

      caster.x = destX;
      caster.y = destY;
      caster.facing = nextFacing;
      caster.isMoving = false;
      room.motionStates.set(uid, createServerActorMotionState(uid, destX, destY, nextFacing));

      io.to(joinedRoomId).emit('teacher:summon-cast', {
        summonId: `tp_${now}`,
        summonerId: uid,
        summonerName: caster.name,
        x: destX,
        y: destY,
      });
      io.to(joinedRoomId).emit('teacher:summon-arrived', { userId: uid });
      socket.emit('magic:teleport-confirm', {
        x: destX,
        y: destY,
        facing: nextFacing,
        targetName: target.name,
      });
      socket.to(joinedRoomId).emit('world:move-action', {
        id: uid,
        kind: 'teleport',
        x: destX,
        y: destY,
        f: nextFacing === 'left' ? 'L' : 'R',
        speed: 0,
        seq: now,
        t: now,
      });
    });

    // Legacy 2-stage teacher summon handler kept for compatibility
    socket.on(
      'teacher:summon-cast',
      (pos: { x: number; y: number; facing?: 'left' | 'right'; teacherName: string }) => {
        if (!joinedRoomId) return;
        const room = rooms.get(joinedRoomId);
        if (!room) return;
        const uid = getUserIdForSocket(room, socket.id);
        const sender = room.users.get(uid);
        if (!sender) return;

        const summonId = `sum_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        io.to(joinedRoomId).emit('teacher:summon-cast', {
          summonId,
          summonerId: uid,
          summonerName: pos.teacherName || sender.name,
          x: pos.x,
          y: pos.y,
        });

        const targetRoomId = joinedRoomId;
        const reqPayload: SummonRequestPayload = {
          summonId,
          summonerId: uid,
          summonerName: pos.teacherName || sender.name,
          x: pos.x,
          y: pos.y,
          facing: pos.facing ?? 'right',
        };
        setTimeout(() => {
          if (!rooms.has(targetRoomId)) return;
          socket.to(targetRoomId).emit('teacher:summon-request', reqPayload);
        }, 1200);
      }
    );

    socket.on('teacher:summon-accept', () => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      io.to(joinedRoomId).emit('teacher:summon-arrived', { userId: uid });
    });

    socket.on('teacher:target', (payload: { userId: string | null }) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      room.targetedUserId = payload.userId;
      socket.to(joinedRoomId).emit('teacher:targeted', { userId: payload.userId });
    });

    socket.on('reaction:send', (burst: Omit<ReactionBurst, 'userId'>) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const spamRes = spamLimiter.consume(`${joinedRoomId}:${uid}`);
      if (!spamRes.allowed) {
        socket.emit('spam:cooldown', {
          scope: 'reaction',
          cooldownUntil: spamRes.cooldownUntil,
          remainingMs: spamRes.remainingMs,
        });
        return;
      }

      const clean = sanitizeReactionPayload(burst);
      if (!clean) return;
      const sender = room.users.get(uid);
      const full: ReactionBurst = {
        ...clean,
        userId: uid,
        userName: sender?.name || 'Thành viên',
      };
      socket.to(joinedRoomId).emit('reaction:burst', full);
    });

    socket.on('chat:send', (payload: { id?: string; text: string }) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const spamRes = spamLimiter.consume(`${joinedRoomId}:${uid}`);
      if (!spamRes.allowed) {
        socket.emit('spam:cooldown', {
          scope: 'chat',
          cooldownUntil: spamRes.cooldownUntil,
          remainingMs: spamRes.remainingMs,
        });
        return;
      }

      const sender = room.users.get(uid);
      const cleanText = sanitizeChatText(payload?.text);
      if (!cleanText) return;

      const easterCmd = parseEasterChatCommand(cleanText);
      if (easterCmd.isCommand) {
        if (!authenticatedUser) {
          socket.emit('easter:feedback', {
            ok: false,
            outcome: 'auth-required',
            message: 'Vui lòng đăng nhập tài khoản Anva để dùng mã bí mật.',
          });
          return;
        }
        if (!easterCmd.code) {
          socket.emit('easter:feedback', {
            ok: false,
            outcome: 'invalid',
            message: 'Cú pháp: /code MÃ-BÍ-MẬT (ví dụ: /code ANVA-7K2Q).',
          });
          return;
        }
        const redeemRes = accountDb.easterEggs.redeem(authenticatedUser.id, easterCmd.code);
        if (redeemRes.outcome === 'redeemed') {
          const freshAccount = accountDb.getUserById(authenticatedUser.id) ?? authenticatedUser;
          authenticatedUser = freshAccount;
          if (sender) sender.xp = freshAccount.xp;
          const egg = getEasterEgg(redeemRes.eggId);
          const eggName = egg ? `${egg.icon} ${egg.nameVi}` : redeemRes.eggId;
          const xpText = redeemRes.xpReward > 0 ? ` (+${redeemRes.xpReward} XP)` : '';

          io.to(joinedRoomId).emit('user:xp-updated', {
            userId: freshAccount.id,
            xp: freshAccount.xp,
          });
          socket.emit('easter:feedback', {
            ok: true,
            outcome: 'redeemed',
            eggId: redeemRes.eggId,
            xpReward: redeemRes.xpReward,
            xp: freshAccount.xp,
            unlockedEggIds: redeemRes.unlockedEggIds,
            message: `Bạn vừa mở khóa bí mật ${eggName}${xpText}!`,
          });
          io.to(joinedRoomId).emit('easter:unlocked', {
            userId: uid,
            accountId: freshAccount.id,
            username: freshAccount.username,
            displayName: sender?.name || freshAccount.displayName,
            eggId: redeemRes.eggId,
            xpReward: redeemRes.xpReward,
            unlockedCount: redeemRes.unlockedEggIds.length,
            totalCount: EASTER_EGG_TOTAL,
          });
          const senderIsNotri = Boolean(
            sender && hasNotriAccess(sender.name, { isNotri: sender.isNotri, isNotriPro: sender.isNotriPro })
          );
          const announceMsg: ChatMessage = {
            id: `chat_easter_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            userId: uid,
            userName: sender?.name || freshAccount.displayName,
            avatarId: sender?.avatarId || freshAccount.avatarId || 'nian',
            customAvatarUrl: sender?.customAvatarUrl ?? freshAccount.customAvatarUrl ?? null,
            isAdmin: Boolean(sender?.isAdmin || freshAccount.isAdmin),
            isNotri: senderIsNotri,
            notriStyle: senderIsNotri ? sender?.notriStyle : undefined,
            text: `@${freshAccount.username} vừa tìm ra bí mật ${eggName}${xpText}! (${redeemRes.unlockedEggIds.length}/${EASTER_EGG_TOTAL})`,
            createdAt: Date.now(),
            easterEggAnnouncement: {
              eggId: redeemRes.eggId,
              username: freshAccount.username,
              xpReward: redeemRes.xpReward,
              unlockedCount: redeemRes.unlockedEggIds.length,
              totalCount: EASTER_EGG_TOTAL,
            },
          };
          room.chatMessages.push(announceMsg);
          if (room.chatMessages.length > 100) {
            room.chatMessages = room.chatMessages.slice(-100);
          }
          io.to(joinedRoomId).emit('chat:message', announceMsg);
          publishNotice(
            freshAccount.id,
            'system',
            `Bạn vừa mở khóa bí mật ${eggName}${xpText} (${redeemRes.unlockedEggIds.length}/${EASTER_EGG_TOTAL}).`
          );
          return;
        }

        const feedbackMessage =
          redeemRes.outcome === 'rate-limited'
            ? `Bạn nhập sai quá nhiều lần. Vui lòng thử lại sau ${Math.max(1, Math.ceil(redeemRes.retryAfterMs / 60000))} phút.`
            : redeemRes.outcome === 'inactive'
            ? 'Mã bí mật này hiện đang bị tắt.'
            : redeemRes.outcome === 'expired'
            ? 'Mã bí mật này đã hết hạn.'
            : redeemRes.outcome === 'exhausted'
            ? 'Mã bí mật này đã hết lượt sử dụng.'
            : redeemRes.outcome === 'already-used'
            ? 'Tài khoản của bạn đã sử dụng mã này rồi.'
            : redeemRes.outcome === 'already-owned'
            ? 'Bạn đã mở khóa bí mật này rồi.'
            : 'Mã bí mật không hợp lệ hoặc không tồn tại.';

        socket.emit('easter:feedback', {
          ok: false,
          outcome: redeemRes.outcome,
          message: feedbackMessage,
        });
        return;
      }

      const senderIsNotri = Boolean(
        sender && hasNotriAccess(sender.name, { isNotri: sender.isNotri, isNotriPro: sender.isNotriPro })
      );
      const msg: ChatMessage = {
        id:
          sanitizeIdentifierId(payload?.id, 64) ||
          `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId: uid,
        userName: sender?.name || 'Thành viên',
        avatarId: sender?.avatarId || 'nian',
        customAvatarUrl: sender?.customAvatarUrl ?? null,
        isAdmin: Boolean(sender?.isAdmin),
        isNotri: senderIsNotri,
        notriStyle: senderIsNotri ? sender?.notriStyle : undefined,
        text: cleanText,
        createdAt: Date.now(),
      };
      room.chatMessages.push(msg);
      if (room.chatMessages.length > 100) {
        room.chatMessages = room.chatMessages.slice(-100);
      }
      io.to(joinedRoomId).emit('chat:message', msg);
    });

    socket.on(
      'music:add',
      async (
        payload: { url?: string; playMode?: PlaylistPlayMode },
        ack?: (res: { ok: boolean; error?: string; track?: RoomMusicTrack }) => void
      ) => {
        const reply = (res: { ok: boolean; error?: string; track?: RoomMusicTrack }) => {
          if (typeof ack === 'function') ack(res);
        };
        if (!joinedRoomId) {
          reply({ ok: false, error: 'Chưa tham gia phòng.' });
          return;
        }
        const activeRoomId = joinedRoomId;
        const room = rooms.get(activeRoomId);
        if (!room) {
          reply({ ok: false, error: 'Phòng không tồn tại.' });
          return;
        }
        const uid = getUserIdForSocket(room, socket.id);
        const sender = room.users.get(uid);
        const senderIsNotri = Boolean(
          sender &&
            (sender.isAdmin ||
              hasNotriAccess(sender.name, {
                isNotri: sender.isNotri,
                isNotriPro: sender.isNotriPro,
              }))
        );
        if (!sender || !senderIsNotri) {
          reply({
            ok: false,
            error: 'Chỉ thành viên NOTRI hoặc NOTRI Pro mới có thể thêm nhạc YouTube/Spotify/SoundCloud.',
          });
          return;
        }

        const spamRes = spamLimiter.consume(`${activeRoomId}:music:${uid}`);
        if (!spamRes.allowed) {
          reply({
            ok: false,
            error: `Bạn thao tác quá nhanh. Chờ ${Math.max(1, Math.ceil(spamRes.remainingMs / 1000))}s.`,
          });
          return;
        }

        let parsed = parseMusicUrl(typeof payload?.url === 'string' ? payload.url : '');
        if (!parsed.ok) {
          reply({ ok: false, error: parsed.error });
          return;
        }

        // Unwrap SoundCloud mobile share shortlinks (on.soundcloud.com/...) safely on the server
        if (parsed.platform === 'soundcloud' && parsed.soundcloudKind === 'shortlink') {
          const expanded = await resolveSoundCloudShortlink(parsed.canonicalUrl);
          if (!expanded.ok) {
            reply({ ok: false, error: expanded.error });
            return;
          }
          parsed = expanded;
        }

        if (room.musicQueue.length >= ROOM_MUSIC_MAX_QUEUE) {
          reply({
            ok: false,
            error: `Danh sách phát phòng đã đạt tối đa ${ROOM_MUSIC_MAX_QUEUE} mục chờ.`,
          });
          return;
        }

        const isSpotifyCollection =
          parsed.platform === 'spotify' &&
          (parsed.spotifyKind === 'playlist' ||
            parsed.spotifyKind === 'album' ||
            parsed.spotifyKind === 'artist');
        const isSoundCloudCollection =
          parsed.platform === 'soundcloud' && parsed.soundcloudKind === 'playlist';
        const requestedPlayMode: PlaylistPlayMode =
          payload?.playMode === 'random' ? 'random' : 'order';

        let track: RoomMusicTrack;
        let playlistRuntime: ServerPlaylistRuntime | null = null;

        if (isSpotifyCollection || isSoundCloudCollection) {
          const playlist = isSpotifyCollection
            ? await fetchSpotifyPlaylist(
                parsed.spotifyKind as 'playlist' | 'album' | 'artist',
                parsed.sourceId
              )
            : await fetchSoundCloudPlaylist(parsed.canonicalUrl);
          const liveRoomCheck = rooms.get(activeRoomId);
          if (!liveRoomCheck) {
            reply({ ok: false, error: 'Phòng không còn tồn tại.' });
            return;
          }

          if (playlist && playlist.tracks.length > 0) {
            const order = buildPlaylistOrder(playlist.tracks.length, requestedPlayMode);
            const firstEntry = playlist.tracks[order[0]];
            const trackId = `trk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
            const isStartingImmediately = !liveRoomCheck.musicCurrentTrack;

            // Resolve only the 1st song immediately if starting now (queued playlists resolve lazily when their turn arrives)
            const firstMeta = isStartingImmediately
              ? await resolvePlaylistTrackStream(firstEntry)
              : {
                  title: formatTrackDisplayTitle(firstEntry.title || playlist.playlistName, firstEntry.artist),
                  artist: firstEntry.artist || undefined,
                  durationSec: firstEntry.durationMs
                    ? Math.round(firstEntry.durationMs / 1000)
                    : undefined,
                  playbackYoutubeId: undefined,
                  fallbackYoutubeIds: undefined,
                  playbackSoundCloudUrl: undefined,
                };

            playlistRuntime = {
              playlistName: playlist.playlistName,
              playMode: requestedPlayMode,
              tracks: playlist.tracks,
              order,
              cursor: 0,
            };

            track = {
              id: trackId,
              platform: parsed.platform,
              sourceId: parsed.sourceId,
              spotifyKind: parsed.spotifyKind,
              soundcloudKind: parsed.soundcloudKind,
              canonicalUrl: parsed.canonicalUrl,
              title: firstMeta.title,
              artist: firstMeta.artist,
              durationSec: firstMeta.durationSec,
              playbackYoutubeId: firstMeta.playbackYoutubeId,
              fallbackYoutubeIds: firstMeta.fallbackYoutubeIds,
              playbackSoundCloudUrl: firstMeta.playbackSoundCloudUrl,
              isPlaylist: true,
              playlistName: playlist.playlistName,
              playlistPlayMode: requestedPlayMode,
              playlistTrackCount: playlist.tracks.length,
              playlistCurrentNumber: 1,
              activeSongId: `${trackId}_0`,
              addedByUserId: uid,
              addedByName: sender.name || 'Thành viên',
              addedAt: Date.now(),
            };
          } else {
            const resolvedMeta = await resolveMusicTrackMetadata({
              platform: parsed.platform,
              sourceId: parsed.sourceId,
              spotifyKind: parsed.spotifyKind,
              soundcloudKind: parsed.soundcloudKind,
              canonicalUrl: parsed.canonicalUrl,
              fallbackTitle: parsed.fallbackTitle,
            });
            track = {
              id: `trk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              platform: parsed.platform,
              sourceId: parsed.sourceId,
              spotifyKind: parsed.spotifyKind,
              soundcloudKind: parsed.soundcloudKind,
              canonicalUrl: parsed.canonicalUrl,
              title: resolvedMeta.title,
              artist: resolvedMeta.artist,
              durationSec: resolvedMeta.durationSec,
              playbackYoutubeId: resolvedMeta.playbackYoutubeId,
              fallbackYoutubeIds: resolvedMeta.fallbackYoutubeIds,
              playbackSoundCloudUrl: resolvedMeta.playbackSoundCloudUrl,
              addedByUserId: uid,
              addedByName: sender.name || 'Thành viên',
              addedAt: Date.now(),
            };
          }
        } else {
          const resolvedMeta = await resolveMusicTrackMetadata({
            platform: parsed.platform,
            sourceId: parsed.sourceId,
            spotifyKind: parsed.spotifyKind,
            soundcloudKind: parsed.soundcloudKind,
            canonicalUrl: parsed.canonicalUrl,
            fallbackTitle: parsed.fallbackTitle,
          });
          track = {
            id: `trk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            platform: parsed.platform,
            sourceId: parsed.sourceId,
            spotifyKind: parsed.spotifyKind,
            soundcloudKind: parsed.soundcloudKind,
            canonicalUrl: parsed.canonicalUrl,
            title: resolvedMeta.title,
            artist: resolvedMeta.artist,
            durationSec: resolvedMeta.durationSec,
            playbackYoutubeId: resolvedMeta.playbackYoutubeId,
            fallbackYoutubeIds: resolvedMeta.fallbackYoutubeIds,
            playbackSoundCloudUrl: resolvedMeta.playbackSoundCloudUrl,
            addedByUserId: uid,
            addedByName: sender.name || 'Thành viên',
            addedAt: Date.now(),
          };
        }

        // Re-check room still exists after async metadata & stream lookup
        const liveRoom = rooms.get(activeRoomId);
        if (!liveRoom) {
          reply({ ok: false, error: 'Phòng không còn tồn tại.' });
          return;
        }
        if (liveRoom.musicCurrentTrack && liveRoom.musicQueue.length >= ROOM_MUSIC_MAX_QUEUE) {
          reply({
            ok: false,
            error: `Danh sách phát phòng đã đạt tối đa ${ROOM_MUSIC_MAX_QUEUE} mục chờ.`,
          });
          return;
        }

        if (playlistRuntime) {
          liveRoom.musicPlaylistRuntimes.set(track.id, playlistRuntime);
        }

        if (!liveRoom.musicCurrentTrack) {
          // If playlist was resolved assuming queued, ensure 1st song is resolved right now
          if (playlistRuntime && !track.playbackYoutubeId && !track.playbackSoundCloudUrl) {
            await activateQueuedPlaylistHead(liveRoom, track);
          } else if (playlistRuntime) {
            prewarmNextPlaylistSong(playlistRuntime);
          }
          liveRoom.musicCurrentTrack = track;
          liveRoom.musicStartedAt = Date.now();
          liveRoom.musicSkipVoters.clear();
          liveRoom.musicPlaylistSkipVoters.clear();
          liveRoom.musicTrackStatuses.set(track.id, 'playing');
          scheduleMusicAutoAdvance(liveRoom);
        } else {
          liveRoom.musicQueue.push(track);
          liveRoom.musicTrackStatuses.set(track.id, 'queued');
        }
        trimMusicStatusHistory(liveRoom);

        const platformLabel =
          parsed.platform === 'youtube'
            ? 'YouTube'
            : parsed.platform === 'soundcloud'
            ? 'SoundCloud'
            : 'Spotify';
        const announceTitle = track.isPlaylist
          ? `${track.playlistName || track.title} (${track.playlistTrackCount ?? 0} bài · ${
              track.playlistPlayMode === 'random' ? 'Ngẫu nhiên' : 'Theo thứ tự'
            })`
          : track.title;
        const announceMsg: ChatMessage = {
          id: `chat_music_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          userId: uid,
          userName: sender.name || 'Thành viên',
          avatarId: sender.avatarId || 'nian',
          customAvatarUrl: sender.customAvatarUrl ?? null,
          isAdmin: Boolean(sender.isAdmin),
          isNotri: true,
          notriStyle: sender.notriStyle,
          text: track.isPlaylist
            ? `vừa thêm Playlist ${platformLabel}: ${announceTitle}`
            : `vừa thêm nhạc ${platformLabel}: ${announceTitle}`,
          createdAt: Date.now(),
          musicAnnouncement: {
            trackId: track.id,
            platform: track.platform,
            title: announceTitle,
            addedByName: track.addedByName,
            canonicalUrl: track.canonicalUrl,
            isPlaylist: track.isPlaylist,
            playlistTrackCount: track.playlistTrackCount,
            playlistPlayMode: track.playlistPlayMode,
          },
        };
        liveRoom.chatMessages.push(announceMsg);
        if (liveRoom.chatMessages.length > 100) {
          liveRoom.chatMessages = liveRoom.chatMessages.slice(-100);
        }

        io.to(activeRoomId).emit('music:state', serializeRoomMusicState(liveRoom));
        io.to(activeRoomId).emit('chat:message', announceMsg);
        reply({ ok: true, track });
      }
    );

    socket.on(
      'music:vote-skip',
      async (
        payload: { trackId?: string; scope?: 'track' | 'playlist' },
        ack?: (res: { ok: boolean; skipped?: boolean; error?: string }) => void
      ) => {
        const reply = (res: { ok: boolean; skipped?: boolean; error?: string }) => {
          if (typeof ack === 'function') ack(res);
        };
        if (!joinedRoomId) {
          reply({ ok: false, error: 'Chưa tham gia phòng.' });
          return;
        }
        const room = rooms.get(joinedRoomId);
        if (!room || !room.musicCurrentTrack) {
          reply({ ok: false, error: 'Hiện không có bài nhạc phòng nào đang phát.' });
          return;
        }
        const requestedTrackId = sanitizeIdentifierId(payload?.trackId, 64);
        if (requestedTrackId && requestedTrackId !== room.musicCurrentTrack.id) {
          reply({ ok: false, error: 'Bài hát này không còn đang phát.' });
          return;
        }

        const uid = getUserIdForSocket(room, socket.id);
        if (!room.users.has(uid)) {
          reply({ ok: false, error: 'Bạn không thuộc phòng này.' });
          return;
        }

        const scope: 'track' | 'playlist' =
          payload?.scope === 'playlist' && room.musicCurrentTrack.isPlaylist
            ? 'playlist'
            : 'track';
        const voterSet =
          scope === 'playlist' ? room.musicPlaylistSkipVoters : room.musicSkipVoters;

        // Toggle vote just like Vote Xóa Ảnh
        if (voterSet.has(uid)) {
          voterSet.delete(uid);
        } else {
          voterSet.add(uid);
        }

        // Prune disconnected voters
        for (const voterId of Array.from(voterSet)) {
          if (!room.users.has(voterId)) {
            voterSet.delete(voterId);
          }
        }

        const evalRes = evaluateSkipVotes(
          room.musicCurrentTrack.id,
          voterSet,
          room.users.size,
          'active',
          buildRoomVoteWeights(room)
        );
        const totalVotes = evalRes.voteCount ?? evalRes.voterIds.length;

        if (totalVotes >= evalRes.requiredVotes) {
          await advanceRoomMusic(room, 'skipped', scope);
          reply({ ok: true, skipped: true });
          return;
        }

        io.to(joinedRoomId).emit('music:state', serializeRoomMusicState(room));
        reply({ ok: true, skipped: false });
      }
    );

    socket.on('music:track-ended', (payload: { trackId?: string; activeSongId?: string }) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room || !room.musicCurrentTrack) return;
      const trackId = sanitizeIdentifierId(payload?.trackId, 64);
      if (!trackId || trackId !== room.musicCurrentTrack.id) return;
      if (
        room.musicCurrentTrack.activeSongId &&
        typeof payload?.activeSongId === 'string' &&
        payload.activeSongId !== room.musicCurrentTrack.activeSongId
      ) {
        return;
      }
      // Guard against premature/spoofed instant end right when a track starts
      if (room.musicStartedAt && Date.now() - room.musicStartedAt < musicMinEndMs) return;
      void advanceRoomMusic(room, 'ended', 'track');
    });

    const emitToUser = (targetUserId: string, event: string, data: unknown) => {
      if (!joinedRoomId || isPublicRoom(joinedRoomId)) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      for (const [sid, uid] of room.socketToUserId.entries()) {
        if (uid === targetUserId) {
          io.to(sid).emit(event, data);
        }
      }
    };

    socket.on('voice:offer', (payload: { targetId: string; sdp: unknown }) => {
      if (!joinedRoomId || isPublicRoom(joinedRoomId)) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      emitToUser(payload.targetId, 'voice:offer', {
        fromId: uid,
        sdp: payload.sdp,
      });
    });

    socket.on('voice:answer', (payload: { targetId: string; sdp: unknown }) => {
      if (!joinedRoomId || isPublicRoom(joinedRoomId)) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      emitToUser(payload.targetId, 'voice:answer', {
        fromId: uid,
        sdp: payload.sdp,
      });
    });

    socket.on('voice:ice-candidate', (payload: { targetId: string; candidate: unknown }) => {
      if (!joinedRoomId || isPublicRoom(joinedRoomId)) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      emitToUser(payload.targetId, 'voice:ice-candidate', {
        fromId: uid,
        candidate: payload.candidate,
      });
    });

    socket.on('disconnect', () => {
      const { wasInRoom, wasInInfoCenter } = leaveCurrentRoom();
      if (wasInRoom && wasInInfoCenter && !session.kickedForAfk && !session.superseded) {
        antiBotGuard.recordIdleViolation(
          socketIp,
          session.realActionCount,
          Date.now() - session.connectedAt,
          false
        );
      }
      antiBotGuard.unregisterSocket(socketIp, socket.id);
      unregisterUserSocket(trackedAuthUserId, socket.id);
      activeSessions.delete(socket.id);
    });
  });

  // Hourly automatic room chat history cleanup
  const chatClearIntervalMs = (() => {
    const raw = Number(process.env.ANVA_CHAT_CLEAR_INTERVAL_MS);
    return Number.isFinite(raw) && raw >= 200 ? Math.floor(raw) : DEFAULT_CHAT_CLEAR_INTERVAL_MS;
  })();
  setInterval(() => {
    const clearedAt = Date.now();
    for (const room of rooms.values()) {
      if (room.chatMessages.length === 0) continue;
      room.chatMessages = [];
      io.to(room.roomId).emit('chat:cleared', { clearedAt, reason: 'hourly' });
    }
  }, chatClearIntervalMs).unref?.();

  const antiBotCfg = antiBotGuard.getConfig();
  const afkSweepMs = Math.min(5000, Math.max(80, Math.floor(antiBotCfg.afkTimeoutMs / 6)));
  setInterval(() => {
    const nowMs = Date.now();
    for (const session of Array.from(activeSessions.values())) {
      if (!session.joinedRoomId || session.kickedForAfk) continue;
      const room = rooms.get(session.joinedRoomId);
      if (!room) continue;
      const uid = getUserIdForSocket(room, session.socket.id);
      const user = room.users.get(uid);
      const inInfoCenter = user ? isInsideInfoCenterAfkZone(user.x, user.y) : false;
      if (!inInfoCenter) {
        session.warningSent = false;
        continue;
      }
      const effectiveTimeoutMs = antiBotGuard.getEffectiveAfkTimeoutMs(
        session.ip,
        session.realActionCount,
        nowMs
      );
      const idleMs = nowMs - session.lastActivityAt;
      if (
        !session.warningSent &&
        antiBotCfg.afkWarningBeforeMs > 0 &&
        effectiveTimeoutMs > antiBotCfg.afkWarningBeforeMs &&
        idleMs >= effectiveTimeoutMs - antiBotCfg.afkWarningBeforeMs &&
        idleMs < effectiveTimeoutMs
      ) {
        session.warningSent = true;
        session.socket.emit('server:afk-warning', {
          remainingSec: Math.max(1, Math.ceil((effectiveTimeoutMs - idleMs) / 1000)),
        });
      }
      if (idleMs >= effectiveTimeoutMs) {
        session.kickedForAfk = true;
        const penalty = antiBotGuard.recordIdleViolation(
          session.ip,
          session.realActionCount,
          nowMs - session.connectedAt,
          true,
          nowMs
        );
        session.socket.emit('server:kicked', {
          reason: 'afk',
          message:
            'Bạn đã bị ngắt kết nối do đứng yên không hoạt động quá lâu tại khu vực Info Center.',
          strikes: penalty.strikes,
          blockedUntil: penalty.bannedUntil,
        });
        session.socket.disconnect(true);
      }
    }
  }, afkSweepMs).unref?.();

  // Server Coordinate Processor simulation tick (advances active server-side walks so late joiners
  // always receive live authoritative X:Y coordinates, and flushes any legacy dirty positions).
  let lastSimTickMs = Date.now();
  setInterval(() => {
    const nowMs = Date.now();
    const dtSec = Math.max(0.01, Math.min((nowMs - lastSimTickMs) / 1000, 0.2));
    lastSimTickMs = nowMs;

    for (const room of rooms.values()) {
      for (const motion of room.motionStates.values()) {
        if (motion.kind === 'idle') continue;
        advanceServerActorMotion(motion, dtSec, INFO_CENTER_OBSTACLES, nowMs);
        const u = room.users.get(motion.id);
        if (u) {
          u.x = Math.round(motion.x);
          u.y = Math.round(motion.y);
          u.facing = motion.facing;
          u.isMoving = motion.isMoving;
        }
      }

      if (room.dirtyPositions.size === 0) continue;
      const batch = Array.from(room.dirtyPositions.values());
      room.dirtyPositions.clear();
      // Exclude Rift players from high-frequency board character ticks to eliminate tunnel bufferbloat
      io.to(room.roomId).except(getRiftChannel(room.roomId)).emit('world:positions', buildWorldPositionsPacket(batch));
    }
  }, SERVER_POSITION_TICK_MS);

  // Stage 3: Periodic server-side sweep to auto-delete empty text boxes older than 60s
  const emptyTextTimeoutMs = (() => {
    const envMs = Number(process.env.ANVA_EMPTY_TEXT_TIMEOUT_MS);
    if (Number.isFinite(envMs) && envMs >= 100) return envMs;
    return ANVA_CONFIG.roomTools.emptyTextAutoDeleteMs;
  })();
  const emptyTextSweepMs = Math.min(
    ANVA_CONFIG.roomTools.emptyTextSweepIntervalMs,
    Math.max(100, Math.floor(emptyTextTimeoutMs / 2))
  );
  setInterval(() => {
    const nowMs = Date.now();
    for (const room of rooms.values()) {
      if (room.texts.length === 0) continue;
      const expiredIds: string[] = [];
      room.texts = room.texts.filter((t) => {
        if (shouldAutoDeleteEmptyText(t, nowMs, null, emptyTextTimeoutMs)) {
          expiredIds.push(t.id);
          return false;
        }
        return true;
      });
      if (expiredIds.length > 0) {
        publicPersistence.scheduleSave(room);
        for (const id of expiredIds) {
          io.to(room.roomId).emit('text:delete', id);
        }
      }
    }
  }, emptyTextSweepMs).unref?.();

  // Periodic sweep to evict empty Private rooms from RAM after 24h inactivity
  const privateRoomSweepMs = Math.min(10 * 60 * 1000, Math.max(100, Math.floor(privateRoomTtlMs / 2)));
  setInterval(() => {
    evictExpiredPrivateRooms(Date.now());
  }, privateRoomSweepMs).unref?.();

  // Periodic sweep to auto-delete guest-uploaded images after 24h TTL
  const guestImageSweepMs = (() => {
    const raw = Number(process.env.ANVA_GUEST_IMAGE_SWEEP_MS);
    return Number.isFinite(raw) && raw >= 100 ? Math.floor(raw) : 60 * 1000;
  })();
  setInterval(() => {
    const nowMs = Date.now();
    for (const room of rooms.values()) {
      purgeExpiredGuestImages(room, nowMs);
    }
  }, guestImageSweepMs).unref?.();

  // Periodic 1-minute server-authoritative XP reward for logged-in members in the world
  // (+1 XP/min normal, +2 XP/min Pro drawing; x1.5 NOTRI, x2 NOTRI PRO)
  const xpTickMs = (() => {
    const raw = Number(process.env.ANVA_XP_TICK_MS);
    return Number.isFinite(raw) && raw >= 50 ? Math.floor(raw) : 60 * 1000;
  })();
  setInterval(() => {
    const rewardedAccounts = new Set<string>();
    for (const session of Array.from(activeSessions.values())) {
      if (session.kickedForAfk || !session.joinedRoomId || !session.accountUserId) continue;
      if (rewardedAccounts.has(session.accountUserId)) continue;
      const room = rooms.get(session.joinedRoomId);
      if (!room) continue;
      const uid = getUserIdForSocket(room, session.socket.id);
      const roomUser = room.users.get(uid);
      if (!roomUser) continue;
      const liveAccount = accountDb.getUserById(session.accountUserId);
      if (!liveAccount) continue;
      rewardedAccounts.add(liveAccount.id);

      const xpGain = getXpGainPerMinute({
        isProDrawing: Boolean(roomUser.isProDrawing),
        isNotri: Boolean(liveAccount.isNotri),
        isNotriPro: Boolean(liveAccount.isNotriPro),
      });
      const updatedAccount = accountDb.addUserXp(liveAccount.id, xpGain);
      if (!updatedAccount) continue;

      roomUser.xp = updatedAccount.xp;
      const payload = { userId: updatedAccount.id, xp: updatedAccount.xp };
      if (roomUser.isProDrawing) {
        io.to(room.roomId).emit('user:xp-updated', payload);
      } else {
        session.socket.emit('user:xp-updated', payload);
      }
    }
  }, xpTickMs).unref?.();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        watch: process.env.DISABLE_HMR === 'true' ? null : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  const HOST = (process.env.HOST || '127.0.0.1').trim() || '127.0.0.1';
  httpServer.listen(PORT, HOST, () => {
    console.log(`Anva World server listening on http://${HOST}:${PORT}`);
    void warmupNsfwModels();
  });

  const cleanShutdown = () => {
    void disposeNsfwWorker().finally(() => process.exit(0));
  };
  process.once('SIGTERM', cleanShutdown);
  process.once('SIGINT', cleanShutdown);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
