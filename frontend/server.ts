import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';
import { createVpsApiRouter } from './server/vpsAuthRoutes.ts';
import { VpsDatabase } from './server/vpsDatabase.ts';
import type {
  AuthorBoardSlice,
  BarrierZoneItem,
  BoardImageItem,
  ChatMessage,
  ChibiUser,
  ClientMoveActionPacket,
  CursorPacket,
  PositionPacket,
  ReactionBurst,
  RoomSnapshot,
  ShapeItem,
  StrokeItem,
  SummonRequestPayload,
  TextItem,
  WorldPositionEntry,
} from './src/types/board.ts';
import {
  clampRectToWorld,
  mergeAuthorBoardSlice,
  resolveRoomRole,
} from './src/utils/boardSyncLogic.ts';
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
} from './src/utils/worldCollision.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface ServerRoomState {
  roomId: string;
  title: string;
  strokes: StrokeItem[];
  texts: TextItem[];
  images: BoardImageItem[];
  shapes: ShapeItem[];
  barriers: BarrierZoneItem[];
  users: Map<string, ChibiUser>;
  motionStates: Map<string, ServerActorMotionState>;
  socketToUserId: Map<string, string>;
  dirtyPositions: Map<string, WorldPositionEntry>;
  summonCooldowns: Map<string, number>;
  teleportCooldowns: Map<string, number>;
  targetedUserId: string | null;
  firstUserId: string | null;
  hostId: string | null;
  chatMessages: ChatMessage[];
}

const SUMMON_COOLDOWN_MS = 30_000;
const TELEPORT_COOLDOWN_MS = 10_000;

const rooms = new Map<string, ServerRoomState>();

function getOrCreateRoom(roomId: string): ServerRoomState {
  const cleanId = (roomId || 'ANVA-01').trim().slice(0, 32).toUpperCase();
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
      users: new Map(),
      motionStates: new Map(),
      socketToUserId: new Map(),
      dirtyPositions: new Map(),
      summonCooldowns: new Map(),
      teleportCooldowns: new Map(),
      targetedUserId: null,
      firstUserId: null,
      hostId: null,
      chatMessages: [],
    };
    rooms.set(cleanId, room);
  }
  return room;
}

function serializeRoom(room: ServerRoomState): RoomSnapshot {
  return {
    roomId: room.roomId,
    title: room.title,
    strokes: room.strokes,
    texts: room.texts,
    images: room.images,
    shapes: room.shapes,
    barriers: room.barriers,
    users: Array.from(room.users.values()),
    targetedUserId: room.targetedUserId,
    hostId: room.hostId,
    firstUserId: room.firstUserId,
    chatMessages: room.chatMessages.slice(-60),
  };
}

function getUserIdForSocket(room: ServerRoomState, socketId: string): string {
  return room.socketToUserId.get(socketId) || socketId;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '12mb' }));

  const vpsDb = new VpsDatabase();
  const customDomainOrigins = [
    'https://anvaworld.io.vn',
    'https://www.anvaworld.io.vn',
  ];
  const envSocketOrigins = (process.env.VPS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const allowedSocketOrigins =
    envSocketOrigins.length > 0
      ? Array.from(new Set([...customDomainOrigins, ...envSocketOrigins]))
      : [];

  const httpServer = http.createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: allowedSocketOrigins.length > 0 ? allowedSocketOrigins : true,
    },
    maxHttpBufferSize: 12 * 1024 * 1024, // Support imported board images up to 12MB
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, database: vpsDb.getStatus().engine });
  });

  app.use('/api', createVpsApiRouter(vpsDb));

  io.on('connection', (socket) => {
    let joinedRoomId: string | null = null;
    let activeUserId: string = socket.id;

    const leaveCurrentRoom = () => {
      if (!joinedRoomId) return;
      const prevRoom = rooms.get(joinedRoomId);
      if (prevRoom) {
        const uid = getUserIdForSocket(prevRoom, socket.id);
        prevRoom.socketToUserId.delete(socket.id);
        // Only remove user if no other active socket in this room owns the same clientId
        const stillConnected = Array.from(prevRoom.socketToUserId.values()).includes(uid);
        if (!stillConnected) {
          prevRoom.users.delete(uid);
          prevRoom.motionStates.delete(uid);
          prevRoom.dirtyPositions.delete(uid);
          if (prevRoom.targetedUserId === uid) {
            prevRoom.targetedUserId = null;
            socket.to(joinedRoomId).emit('teacher:targeted', { userId: null });
          }
          if (prevRoom.hostId === uid) {
            prevRoom.hostId = null;
          }
          if (prevRoom.firstUserId === uid) {
            const nextFirst = prevRoom.users.keys().next().value ?? null;
            prevRoom.firstUserId = nextFirst;
          }
          socket.to(joinedRoomId).emit('user:left', {
            userId: uid,
            hostId: prevRoom.hostId,
            firstUserId: prevRoom.firstUserId,
          });
        }
        socket.leave(joinedRoomId);
      }
      joinedRoomId = null;
    };

    socket.on(
      'room:join',
      (payload: {
        roomId: string;
        clientId?: string;
        user: Omit<ChibiUser, 'id'>;
      }) => {
        const room = getOrCreateRoom(payload.roomId);
        if (joinedRoomId && joinedRoomId !== room.roomId) {
          leaveCurrentRoom();
        }

        const stableId =
          typeof payload.clientId === 'string' && payload.clientId.trim().length >= 4
            ? payload.clientId.trim().slice(0, 48).replace(/[^a-zA-Z0-9_-]/g, '')
            : socket.id;

        activeUserId = stableId || socket.id;
        joinedRoomId = room.roomId;
        socket.join(room.roomId);
        room.socketToUserId.set(socket.id, activeUserId);

        // First user entering an empty room becomes eligible to select Chủ phòng (host)
        if (!room.firstUserId || room.users.size === 0) {
          room.firstUserId = activeUserId;
        }

        const existingUser = room.users.get(activeUserId);
        const { role: validatedRole } = resolveRoomRole({
          requestedRole: payload.user.role,
          userId: activeUserId,
          firstUserId: room.firstUserId,
          hostId: room.hostId,
        });

        if (validatedRole === 'teacher') {
          room.hostId = activeUserId;
        } else if (room.hostId === activeUserId) {
          room.hostId = null;
        }

        const safeSpawn = findNearestWalkablePoint(
          Number.isFinite(payload.user.x) ? payload.user.x : existingUser?.x ?? 2420,
          Number.isFinite(payload.user.y) ? payload.user.y : existingUser?.y ?? 2560,
          INFO_CENTER_OBSTACLES
        );

        const user: ChibiUser = {
          ...payload.user,
          id: activeUserId,
          role: validatedRole,
          x: Math.round(safeSpawn.x),
          y: Math.round(safeSpawn.y),
        };
        room.users.set(activeUserId, user);
        room.motionStates.set(
          activeUserId,
          createServerActorMotionState(activeUserId, user.x, user.y, user.facing)
        );

        socket.emit('room:state', {
          selfId: activeUserId,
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

    socket.on('room:title', (title: string) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      room.title = String(title || '').slice(0, 120) || 'Anva World';
      socket.to(joinedRoomId).emit('room:title', room.title);
    });

    socket.on('stroke:add', (stroke: StrokeItem) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const author = room.users.get(uid);
      const owned: StrokeItem = {
        ...stroke,
        authorId: uid,
        authorName: author?.name || stroke.authorName,
      };
      if (!room.strokes.some((s) => s.id === owned.id)) {
        room.strokes.push(owned);
        socket.to(joinedRoomId).emit('stroke:add', owned);
      }
    });

    socket.on('stroke:delete', (strokeId: string) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const existing = room.strokes.find((s) => s.id === strokeId);
      if (!existing || (existing.authorId && existing.authorId !== uid)) return;
      room.strokes = room.strokes.filter((s) => s.id !== strokeId);
      socket.to(joinedRoomId).emit('stroke:delete', strokeId);
    });

    socket.on('text:upsert', (item: TextItem) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const author = room.users.get(uid);
      const idx = room.texts.findIndex((t) => t.id === item.id);
      const clamped = clampRectToWorld(item.x, item.y, item.width, Math.max(48, item.fontSize * 2));
      if (idx >= 0) {
        // Strict personal lock: only the author can edit or move their text
        if (room.texts[idx].authorId && room.texts[idx].authorId !== uid) return;
        const updated: TextItem = {
          ...item,
          x: clamped.x,
          y: clamped.y,
          width: clamped.width,
          authorId: uid,
          authorName: author?.name || room.texts[idx].authorName || item.authorName,
        };
        room.texts[idx] = updated;
        socket.to(joinedRoomId).emit('text:upsert', updated);
      } else {
        const owned: TextItem = {
          ...item,
          x: clamped.x,
          y: clamped.y,
          width: clamped.width,
          authorId: uid,
          authorName: author?.name || item.authorName,
        };
        room.texts.push(owned);
        socket.to(joinedRoomId).emit('text:upsert', owned);
      }
    });

    socket.on('text:delete', (id: string) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const existing = room.texts.find((t) => t.id === id);
      if (!existing || (existing.authorId && existing.authorId !== uid)) return;
      room.texts = room.texts.filter((t) => t.id !== id);
      socket.to(joinedRoomId).emit('text:delete', id);
    });

    socket.on('image:upsert', (item: BoardImageItem) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const author = room.users.get(uid);
      const clamped = clampRectToWorld(item.x, item.y, item.width, item.height);
      const idx = room.images.findIndex((im) => im.id === item.id);
      if (idx >= 0) {
        // Strict personal lock: only the author can edit, move, or resize their image
        if (room.images[idx].authorId && room.images[idx].authorId !== uid) return;
        const updated: BoardImageItem = {
          ...item,
          ...clamped,
          authorId: uid,
          authorName: author?.name || room.images[idx].authorName || item.authorName,
        };
        room.images[idx] = updated;
        socket.to(joinedRoomId).emit('image:upsert', updated);
      } else {
        const owned: BoardImageItem = {
          ...item,
          ...clamped,
          authorId: uid,
          authorName: author?.name || item.authorName,
        };
        room.images.push(owned);
        socket.to(joinedRoomId).emit('image:upsert', owned);
      }
    });

    socket.on('image:delete', (id: string) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const existing = room.images.find((im) => im.id === id);
      if (!existing || (existing.authorId && existing.authorId !== uid)) return;
      room.images = room.images.filter((im) => im.id !== id);
      socket.to(joinedRoomId).emit('image:delete', id);
    });

    socket.on('shape:upsert', (item: ShapeItem) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const author = room.users.get(uid);
      const idx = room.shapes.findIndex((sh) => sh.id === item.id);
      const isConnector = item.kind === 'arrow' || item.kind === 'line';
      const clamped = isConnector
        ? {
            x: Math.max(0, Math.min(5000, Math.round(item.x))),
            y: Math.max(0, Math.min(5000, Math.round(item.y))),
            width: Math.round(item.width),
            height: Math.round(item.height),
          }
        : clampRectToWorld(item.x, item.y, Math.abs(item.width), Math.abs(item.height));

      if (idx >= 0) {
        // Strict personal lock: only the author can edit or move their shape/sticky
        if (room.shapes[idx].authorId && room.shapes[idx].authorId !== uid) return;
        const updated: ShapeItem = {
          ...item,
          ...clamped,
          authorId: uid,
          authorName: author?.name || room.shapes[idx].authorName || item.authorName,
        };
        room.shapes[idx] = updated;
        socket.to(joinedRoomId).emit('shape:upsert', updated);
      } else {
        const owned: ShapeItem = {
          ...item,
          ...clamped,
          authorId: uid,
          authorName: author?.name || item.authorName,
        };
        room.shapes.push(owned);
        socket.to(joinedRoomId).emit('shape:upsert', owned);
      }
    });

    socket.on('shape:delete', (id: string) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const existing = room.shapes.find((sh) => sh.id === id);
      if (!existing || (existing.authorId && existing.authorId !== uid)) return;
      room.shapes = room.shapes.filter((sh) => sh.id !== id);
      socket.to(joinedRoomId).emit('shape:delete', id);
    });

    socket.on('barrier:upsert', (item: BarrierZoneItem) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const author = room.users.get(uid);
      const clamped = clampRectToWorld(item.x, item.y, Math.abs(item.width), Math.abs(item.height), 5000, 5000, 80);
      const idx = room.barriers.findIndex((b) => b.id === item.id);
      if (idx >= 0) {
        if (room.barriers[idx].authorId && room.barriers[idx].authorId !== uid) return;
        const updated: BarrierZoneItem = {
          ...item,
          ...clamped,
          authorId: uid,
          authorName: author?.name || room.barriers[idx].authorName || item.authorName,
        };
        room.barriers[idx] = updated;
        socket.to(joinedRoomId).emit('barrier:upsert', updated);
      } else {
        const owned: BarrierZoneItem = {
          ...item,
          ...clamped,
          authorId: uid,
          authorName: author?.name || item.authorName,
        };
        room.barriers.push(owned);
        socket.to(joinedRoomId).emit('barrier:upsert', owned);
      }
    });

    socket.on('barrier:delete', (id: string) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const existing = room.barriers.find((b) => b.id === id);
      if (!existing || (existing.authorId && existing.authorId !== uid)) return;
      room.barriers = room.barriers.filter((b) => b.id !== id);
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
      room.shapes = room.shapes.filter((sh) => sh.authorId && sh.authorId !== uid);
      room.barriers = room.barriers.filter((b) => b.authorId && b.authorId !== uid);
      socket.to(joinedRoomId).emit('board:clear-author', uid);
    });

    // Per-author Undo/Redo sync: replaces ONLY this author's own items, never touching other users!
    socket.on('board:sync-author', (slice: AuthorBoardSlice) => {
      if (!joinedRoomId || !slice) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const authorName = room.users.get(uid)?.name;
      const ownedSlice: AuthorBoardSlice = {
        strokes: (slice.strokes || []).map((s) => ({ ...s, authorId: uid, authorName: authorName || s.authorName })),
        texts: (slice.texts || []).map((t) => ({ ...t, authorId: uid, authorName: authorName || t.authorName })),
        images: (slice.images || []).map((im) => ({ ...im, authorId: uid, authorName: authorName || im.authorName })),
        shapes: (slice.shapes || []).map((sh) => ({ ...sh, authorId: uid, authorName: authorName || sh.authorName })),
        barriers: (slice.barriers || []).map((b) => ({ ...b, authorId: uid, authorName: authorName || b.authorName })),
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
      room.strokes = merged.strokes;
      room.texts = merged.texts;
      room.images = merged.images;
      room.shapes = merged.shapes;
      room.barriers = merged.barriers ?? [];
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
      }) => {
        if (!joinedRoomId) return;
        const room = rooms.get(joinedRoomId);
        if (!room) return;
        room.title = payload.title;
        room.strokes = payload.strokes;
        room.texts = payload.texts;
        room.images = payload.images;
        room.shapes = payload.shapes;
        room.barriers = payload.barriers ?? [];
        socket.to(joinedRoomId).emit('board:replace', payload);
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

    // Separate lightweight volatile channel for collaborator pointers
    socket.on('cursor:move', (packet: CursorPacket) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const current = room.users.get(uid);
      if (!current) return;
      if (!Number.isFinite(packet?.x) || !Number.isFinite(packet?.y)) return;
      const cx = Math.round(packet.x);
      const cy = Math.round(packet.y);
      current.cursorX = cx;
      current.cursorY = cy;
      socket.to(joinedRoomId).volatile.emit('cursor:moved', {
        id: uid,
        x: cx,
        y: cy,
      });
    });

    // Discrete profile / idle / voice / role updates with host exclusivity enforcement
    socket.on('avatar:update', (patch: Partial<ChibiUser>) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const current = room.users.get(uid);
      if (!current) return;

      let nextX = current.x;
      let nextY = current.y;
      if (typeof patch.x === 'number' && typeof patch.y === 'number') {
        const safe = findNearestWalkablePoint(patch.x, patch.y, INFO_CENTER_OBSTACLES);
        nextX = Math.round(safe.x);
        nextY = Math.round(safe.y);
      }

      let nextRole = current.role;
      if (patch.role) {
        const res = resolveRoomRole({
          requestedRole: patch.role,
          userId: uid,
          firstUserId: room.firstUserId,
          hostId: room.hostId,
        });
        nextRole = res.role;
        if (nextRole === 'teacher') {
          room.hostId = uid;
        } else if (room.hostId === uid) {
          room.hostId = null;
        }
      }

      const updated: ChibiUser = {
        ...current,
        ...patch,
        id: uid,
        role: nextRole,
        x: nextX,
        y: nextY,
      };
      room.users.set(uid, updated);
      io.to(joinedRoomId).emit('avatar:updated', {
        user: updated,
        hostId: room.hostId,
        firstUserId: room.firstUserId,
      });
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
      const full: ReactionBurst = {
        ...burst,
        userId: uid,
      };
      socket.to(joinedRoomId).emit('reaction:burst', full);
    });

    // Real-time Room Chat (stored in room history + triggers 10s black-border character chat bubble)
    socket.on('chat:send', (payload: { id?: string; text: string }) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      const sender = room.users.get(uid);
      const cleanText = String(payload?.text || '').trim().slice(0, 240);
      if (!cleanText) return;

      const msg: ChatMessage = {
        id: payload?.id || `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId: uid,
        userName: sender?.name || 'Thành viên',
        avatarId: sender?.avatarId || 'nian',
        text: cleanText,
        createdAt: Date.now(),
      };
      room.chatMessages.push(msg);
      if (room.chatMessages.length > 100) {
        room.chatMessages = room.chatMessages.slice(-100);
      }
      io.to(joinedRoomId).emit('chat:message', msg);
    });

    // Real WebRTC peer-to-peer voice signaling (route by stable userId -> target socket(s))
    const emitToUser = (targetUserId: string, event: string, data: unknown) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      for (const [sid, uid] of room.socketToUserId.entries()) {
        if (uid === targetUserId) {
          io.to(sid).emit(event, data);
        }
      }
    };

    socket.on('voice:offer', (payload: { targetId: string; sdp: unknown }) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      emitToUser(payload.targetId, 'voice:offer', {
        fromId: uid,
        sdp: payload.sdp,
      });
    });

    socket.on('voice:answer', (payload: { targetId: string; sdp: unknown }) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      emitToUser(payload.targetId, 'voice:answer', {
        fromId: uid,
        sdp: payload.sdp,
      });
    });

    socket.on('voice:ice-candidate', (payload: { targetId: string; candidate: unknown }) => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const uid = getUserIdForSocket(room, socket.id);
      emitToUser(payload.targetId, 'voice:ice-candidate', {
        fromId: uid,
        candidate: payload.candidate,
      });
    });

    socket.on('disconnect', () => {
      leaveCurrentRoom();
    });
  });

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
      io.to(room.roomId).emit('world:positions', buildWorldPositionsPacket(batch));
    }
  }, SERVER_POSITION_TICK_MS);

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
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Anva World server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
