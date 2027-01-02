import type {
  AuthorBoardSlice,
  BarrierZoneItem,
  BoardImageItem,
  ChatMessage,
  ChibiUser,
  ClientMoveActionPacket,
  ReactionBurst,
  ServerMoveActionPacket,
  ShapeItem,
  StrokeItem,
  TextItem,
} from '../types/board';

import { sanitizeInfoCenterNotice } from './infoCenter';

export interface TranslatedRealtimeAction {
  /** Broadcast event name sent to other peers in the Supabase Realtime channel */
  broadcastEvent?: string;
  /** Broadcast payload sent to peers */
  broadcastPayload?: unknown;
  /** Optional local echo event emitted back to the sender (matches server `io.to(room)`) */
  localEchoEvent?: string;
  localEchoPayload?: unknown;
  /** Whether this action mutates board content and should trigger debounced DB persistence */
  mutatesBoard?: boolean;
  /** Optional rate-limit bucket key */
  throttleBucket?: 'cursor' | 'move';
}

export interface PresenceEntry {
  user: ChibiUser;
  joinedAt: number;
}

const BLOCKED_CHAT_TERMS = ['địt', 'đụ', 'lồn', 'cặc', 'buồi', 'fuck', 'shit', 'bitch'];

export function sanitizeRoomChatText(raw: string): string {
  let cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 500);
  for (const term of BLOCKED_CHAT_TERMS) {
    const pattern = new RegExp(term, 'gi');
    cleaned = cleaned.replace(pattern, '***');
  }
  return cleaned;
}

/**
 * Deterministic host election: the earliest-joined online user becomes host.
 */
export function pickRoomHostId(entries: PresenceEntry[]): string | null {
  if (entries.length === 0) return null;
  const sorted = [...entries].sort((a, b) => {
    if (a.joinedAt !== b.joinedAt) return a.joinedAt - b.joinedAt;
    return a.user.id.localeCompare(b.user.id);
  });
  return sorted[0].user.id;
}

/**
 * Translates a client-emitted Socket.IO event into Supabase Realtime broadcast + local echo payloads
 * matching the exact shapes expected by App.tsx's listeners.
 */
export function translateClientEmit(
  event: string,
  payload: unknown,
  sender: { id: string; name: string; avatarId: string; role: 'teacher' | 'student' },
  nowMs = Date.now()
): TranslatedRealtimeAction | null {
  switch (event) {
    case 'room:title': {
      const title = String(payload ?? '').trim().slice(0, 120) || 'ANCAV World';
      return {
        broadcastEvent: 'room:title',
        broadcastPayload: title,
        mutatesBoard: true,
      };
    }
    case 'info-center:update': {
      const notice = sanitizeInfoCenterNotice(payload, {
        updatedByName: sender.name,
        updatedAt: nowMs,
      });
      return {
        broadcastEvent: 'info-center:updated',
        broadcastPayload: notice,
        localEchoEvent: 'info-center:updated',
        localEchoPayload: notice,
        mutatesBoard: true,
      };
    }
    case 'stroke:add': {
      const s = payload as StrokeItem;
      if (!s || !s.id) return null;
      const owned: StrokeItem = { ...s, authorId: s.authorId || sender.id };
      return { broadcastEvent: 'stroke:add', broadcastPayload: owned, mutatesBoard: true };
    }
    case 'stroke:delete':
      return { broadcastEvent: 'stroke:delete', broadcastPayload: String(payload ?? ''), mutatesBoard: true };
    case 'text:upsert': {
      const item = payload as TextItem;
      if (!item || !item.id) return null;
      const owned: TextItem = { ...item, authorId: item.authorId || sender.id };
      return { broadcastEvent: 'text:upsert', broadcastPayload: owned, mutatesBoard: true };
    }
    case 'text:delete':
      return { broadcastEvent: 'text:delete', broadcastPayload: String(payload ?? ''), mutatesBoard: true };
    case 'image:upsert': {
      const item = payload as BoardImageItem;
      if (!item || !item.id) return null;
      const owned: BoardImageItem = { ...item, authorId: item.authorId || sender.id };
      return { broadcastEvent: 'image:upsert', broadcastPayload: owned, mutatesBoard: true };
    }
    case 'image:delete':
      return { broadcastEvent: 'image:delete', broadcastPayload: String(payload ?? ''), mutatesBoard: true };
    case 'shape:upsert': {
      const item = payload as ShapeItem;
      if (!item || !item.id) return null;
      const owned: ShapeItem = { ...item, authorId: item.authorId || sender.id };
      return { broadcastEvent: 'shape:upsert', broadcastPayload: owned, mutatesBoard: true };
    }
    case 'shape:delete':
      return { broadcastEvent: 'shape:delete', broadcastPayload: String(payload ?? ''), mutatesBoard: true };
    case 'barrier:upsert': {
      const item = payload as BarrierZoneItem;
      if (!item || !item.id) return null;
      const owned: BarrierZoneItem = { ...item, authorId: item.authorId || sender.id };
      return { broadcastEvent: 'barrier:upsert', broadcastPayload: owned, mutatesBoard: true };
    }
    case 'barrier:delete':
      return { broadcastEvent: 'barrier:delete', broadcastPayload: String(payload ?? ''), mutatesBoard: true };
    case 'board:clear':
      return { broadcastEvent: 'board:clear-author', broadcastPayload: sender.id, mutatesBoard: true };
    case 'board:sync-author': {
      const slice = payload as AuthorBoardSlice;
      if (!slice) return null;
      return {
        broadcastEvent: 'board:author-synced',
        broadcastPayload: { authorId: sender.id, slice },
        mutatesBoard: true,
      };
    }
    case 'board:replace':
      return { broadcastEvent: 'board:replace', broadcastPayload: payload, mutatesBoard: true };
    case 'move:action': {
      const pkt = payload as ClientMoveActionPacket;
      if (!pkt) return null;
      const serverAction: ServerMoveActionPacket = {
        id: sender.id,
        kind: pkt.kind,
        x: pkt.x,
        y: pkt.y,
        tx: pkt.kind === 'walkTo' ? pkt.x : undefined,
        ty: pkt.kind === 'walkTo' ? pkt.y : undefined,
        vx: pkt.vx,
        vy: pkt.vy,
        f: pkt.f ?? 'L',
        speed: 220,
        seq: pkt.seq ?? 0,
        t: nowMs,
      };
      return {
        broadcastEvent: 'world:move-action',
        broadcastPayload: serverAction,
        throttleBucket: 'move',
      };
    }
    case 'cursor:move': {
      const pkt = payload as { x: number; y: number };
      if (!pkt || typeof pkt.x !== 'number' || typeof pkt.y !== 'number') return null;
      return {
        broadcastEvent: 'cursor:moved',
        broadcastPayload: { id: sender.id, x: pkt.x, y: pkt.y },
        throttleBucket: 'cursor',
      };
    }
    case 'avatar:update': {
      const patch = (payload ?? {}) as Partial<ChibiUser>;
      const updated = { id: sender.id, patch };
      return {
        broadcastEvent: 'avatar:updated',
        broadcastPayload: updated,
        localEchoEvent: 'avatar:updated',
        localEchoPayload: updated,
      };
    }
    case 'reaction:send': {
      const burst = payload as Omit<ReactionBurst, 'userId'>;
      if (!burst) return null;
      const full: ReactionBurst = { ...burst, userId: sender.id };
      return {
        broadcastEvent: 'reaction:burst',
        broadcastPayload: full,
      };
    }
    case 'chat:send': {
      const raw = payload as { id?: string; text?: string };
      const text = sanitizeRoomChatText(raw?.text ?? '');
      if (!text) return null;
      const msg: ChatMessage = {
        id: raw?.id || `chat_${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
        userId: sender.id,
        userName: sender.name,
        avatarId: sender.avatarId,
        text,
        createdAt: nowMs,
      };
      return {
        broadcastEvent: 'chat:message',
        broadcastPayload: msg,
        localEchoEvent: 'chat:message',
        localEchoPayload: msg,
      };
    }
    case 'teacher:target':
      return { broadcastEvent: 'teacher:targeted', broadcastPayload: payload };
    case 'reflux:state':
      return { broadcastEvent: 'reflux:state', broadcastPayload: payload };
    case 'reflux:action':
      return {
        broadcastEvent: 'reflux:action',
        broadcastPayload: {
          ...(payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {}),
          sender: { id: sender.id, name: sender.name, avatarId: sender.avatarId },
        },
      };
    case 'reflux:sync-request':
      return {
        broadcastEvent: 'reflux:sync-request',
        broadcastPayload: {
          ...(payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {}),
          requesterId: sender.id,
        },
      };
    case 'reflux:presence':
      return { broadcastEvent: 'reflux:presence', broadcastPayload: payload };
    case 'reflux:cheer': {
      const raw = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
      const cheer = {
        id: String(raw.id || `cheer_${nowMs}_${Math.random().toString(36).slice(2, 6)}`),
        senderName: String(raw.senderName || sender.name).slice(0, 48),
        text: sanitizeRoomChatText(String(raw.text ?? '')).slice(0, 80),
        emoji: String(raw.emoji || '🍻').slice(0, 8),
        createdAt: nowMs,
      };
      return {
        broadcastEvent: 'reflux:cheer',
        broadcastPayload: cheer,
        localEchoEvent: 'reflux:cheer',
        localEchoPayload: cheer,
      };
    }
    case 'reflux:chat': {
      const raw = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
      const text = sanitizeRoomChatText(String(raw.text ?? '')).slice(0, 220);
      if (!text) return null;
      const entry = {
        id: String(raw.id || `rchat_${nowMs}_${Math.random().toString(36).slice(2, 6)}`),
        senderId: sender.id,
        senderName: sender.name,
        avatarId: sender.avatarId,
        isSpectator: Boolean(raw.isSpectator),
        text,
        createdAt: nowMs,
      };
      return {
        broadcastEvent: 'reflux:chat',
        broadcastPayload: entry,
        localEchoEvent: 'reflux:chat',
        localEchoPayload: entry,
      };
    }
    default:
      return null;
  }
}
