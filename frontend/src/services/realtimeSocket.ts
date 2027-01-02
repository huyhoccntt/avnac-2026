import type { RealtimeChannel } from '@supabase/supabase-js';
import type {
  BarrierZoneItem,
  BoardImageItem,
  ChatMessage,
  ChibiUser,
  InfoCenterNotice,
  RoomSnapshot,
  ShapeItem,
  StrokeItem,
  TextItem,
} from '../types/board';
import { hasCustomInfoCenterContent, sanitizeInfoCenterNotice } from '../utils/infoCenter';
import { getSupabaseClient, SUPABASE_PROJECT_URL } from './supabaseClient';
import {
  pickRoomHostId,
  translateClientEmit,
  type PresenceEntry,
} from '../utils/realtimeProtocol';

export interface RealtimeBoardState {
  strokes: StrokeItem[];
  texts: TextItem[];
  images: BoardImageItem[];
  shapes: ShapeItem[];
  barriers?: BarrierZoneItem[];
  infoCenter?: InfoCenterNotice | null;
}

export interface RealtimeSocketLike {
  id?: string;
  connected: boolean;
  on: (event: string, listener: (...args: any[]) => void) => this;
  off: (event: string, listener?: (...args: any[]) => void) => this;
  emit: (event: string, ...args: any[]) => this;
  disconnect: () => this;
}

const THROTTLE_MS = {
  cursor: 65, // ~15 Hz
  move: 80, // ~12 Hz
} as const;

const BOARD_SAVE_DEBOUNCE_MS = 18_000;

/**
 * Socket.IO-compatible multiplayer transport powered by Supabase Realtime (Presence + Broadcast)
 * with automatic persistence to `public.board_rooms` and `public.room_messages` for signed-in users.
 * Works directly on static hosting (GitHub Pages) without any VPS or Socket.IO backend.
 */
export function createSupabaseRealtimeSocket(
  roomId: string,
  getBoardState: () => RealtimeBoardState,
  getLessonTitle: () => string
): RealtimeSocketLike {
  const supabase = getSupabaseClient();
  const listeners = new Map<string, Set<(...args: any[]) => void>>();

  let channel: RealtimeChannel | null = null;
  let selfUser: ChibiUser | null = null;
  let selfJoinedAt = Date.now();
  let connected = false;
  let disposed = false;
  let knownPresenceIds = new Set<string>();
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  const lastEmitTs: Record<'cursor' | 'move', number> = { cursor: 0, move: 0 };

  const fire = (event: string, ...args: any[]) => {
    const set = listeners.get(event);
    if (!set) return;
    for (const fn of Array.from(set)) {
      try {
        fn(...args);
      } catch {
        // isolate listener errors
      }
    }
  };

  const getPresenceEntries = (): PresenceEntry[] => {
    if (!channel) return selfUser ? [{ user: selfUser, joinedAt: selfJoinedAt }] : [];
    const state = channel.presenceState<PresenceEntry>();
    const byId = new Map<string, PresenceEntry>();
    for (const metas of Object.values(state)) {
      for (const meta of metas) {
        if (meta?.user?.id) {
          byId.set(meta.user.id, meta);
        }
      }
    }
    if (selfUser && !byId.has(selfUser.id)) {
      byId.set(selfUser.id, { user: selfUser, joinedAt: selfJoinedAt });
    }
    return Array.from(byId.values());
  };

  const persistBoardSnapshot = async () => {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const uid = sessionData.session?.user?.id;
      if (!uid) return; // Guests still play realtime; only signed-in users persist to DB under RLS
      const state = getBoardState();
      await supabase.from('board_rooms').upsert(
        {
          room_id: roomId,
          title: getLessonTitle() || 'ANCAV World',
          document_json: state,
          updated_by: uid,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'room_id' }
      );
    } catch {
      // Non-fatal: realtime collaboration continues uninterrupted
    }
  };

  const scheduleBoardSave = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void persistBoardSnapshot();
    }, BOARD_SAVE_DEBOUNCE_MS);
  };

  const persistChatMessage = async (msg: ChatMessage) => {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const uid = sessionData.session?.user?.id;
      if (!uid) return;
      await supabase.from('room_messages').insert({
        room_id: roomId,
        author_id: uid,
        author_name: msg.userName,
        avatar_id: msg.avatarId,
        body: msg.text,
      });
    } catch {
      // Non-fatal for guests or offline
    }
  };

  const loadInitialRoomData = async (): Promise<{
    title: string;
    board: RealtimeBoardState;
    messages: ChatMessage[];
  }> => {
    const fallbackBoard = getBoardState();
    let title = getLessonTitle() || 'ANCAV World';
    let board: RealtimeBoardState = {
      strokes: fallbackBoard.strokes ?? [],
      texts: fallbackBoard.texts ?? [],
      images: fallbackBoard.images ?? [],
      shapes: fallbackBoard.shapes ?? [],
      barriers: fallbackBoard.barriers ?? [],
      infoCenter: sanitizeInfoCenterNotice(fallbackBoard.infoCenter),
    };
    let messages: ChatMessage[] = [];

    try {
      const [roomRes, msgRes] = await Promise.all([
        supabase
          .from('board_rooms')
          .select('title, document_json')
          .eq('room_id', roomId)
          .maybeSingle(),
        supabase
          .from('room_messages')
          .select('id, author_id, author_name, avatar_id, body, created_at')
          .eq('room_id', roomId)
          .order('created_at', { ascending: false })
          .limit(30),
      ]);

      if (roomRes.data) {
        if (typeof roomRes.data.title === 'string' && roomRes.data.title.trim()) {
          title = roomRes.data.title;
        }
        const doc = roomRes.data.document_json as Partial<RealtimeBoardState> | null;
        if (doc && typeof doc === 'object') {
          board = {
            strokes: Array.isArray(doc.strokes) ? doc.strokes : board.strokes,
            texts: Array.isArray(doc.texts) ? doc.texts : board.texts,
            images: Array.isArray(doc.images) ? doc.images : board.images,
            shapes: Array.isArray(doc.shapes) ? doc.shapes : board.shapes,
            barriers: Array.isArray(doc.barriers) ? doc.barriers : board.barriers,
            infoCenter:
              'infoCenter' in doc ? sanitizeInfoCenterNotice(doc.infoCenter) : board.infoCenter,
          };
        }
      }

      if (Array.isArray(msgRes.data)) {
        messages = msgRes.data
          .slice()
          .reverse()
          .map((row) => ({
            id: `db_${row.id}`,
            userId: row.author_id || 'guest',
            userName: row.author_name || 'ANCAV Member',
            avatarId: row.avatar_id || 'nian',
            text: row.body,
            createdAt: Date.parse(row.created_at) || Date.now(),
          }));
      }
    } catch {
      // Proceed with local state
    }

    return { title, board, messages };
  };

  const setupChannel = (user: ChibiUser) => {
    selfUser = user;
    selfJoinedAt = Date.now();
    socket.id = user.id;

    if (channel) {
      void supabase.removeChannel(channel);
    }

    const ch = supabase.channel(`ancav-room:${roomId}`, {
      config: {
        broadcast: { self: false },
        presence: { key: user.id },
      },
    });
    channel = ch;

    // Relay all peer broadcast events straight into App.tsx's listeners
    const relayedEvents = [
      'room:title',
      'info-center:updated',
      'stroke:add',
      'stroke:delete',
      'text:upsert',
      'text:delete',
      'image:upsert',
      'image:delete',
      'shape:upsert',
      'shape:delete',
      'barrier:upsert',
      'barrier:delete',
      'board:clear-author',
      'board:author-synced',
      'board:replace',
      'world:move-action',
      'cursor:moved',
      'avatar:updated',
      'chat:message',
      'reaction:burst',
      'teacher:targeted',
      'reflux:state',
      'reflux:action',
      'reflux:sync-request',
      'reflux:presence',
      'reflux:cheer',
      'reflux:chat',
    ];

    for (const ev of relayedEvents) {
      ch.on('broadcast', { event: ev }, ({ payload }) => {
        fire(ev, payload);
      });
    }

    // Peer state sync for late joiners (host responds with live in-memory board state)
    ch.on('broadcast', { event: 'sync:request' }, ({ payload }) => {
      if (!selfUser || payload?.requesterId === selfUser.id) return;
      const entries = getPresenceEntries();
      const hostId = pickRoomHostId(entries);
      if (hostId !== selfUser.id) return;
      const board = getBoardState();
      const hasContent =
        board.strokes.length > 0 ||
        board.texts.length > 0 ||
        board.images.length > 0 ||
        board.shapes.length > 0 ||
        (board.barriers?.length ?? 0) > 0 ||
        hasCustomInfoCenterContent(board.infoCenter);
      if (!hasContent) return;
      void ch.send({
        type: 'broadcast',
        event: 'sync:response',
        payload: {
          targetId: payload?.requesterId,
          title: getLessonTitle(),
          ...board,
        },
      });
    });

    ch.on('broadcast', { event: 'sync:response' }, ({ payload }) => {
      if (!selfUser || payload?.targetId !== selfUser.id) return;
      fire('board:replace', {
        title: payload.title || getLessonTitle(),
        strokes: Array.isArray(payload.strokes) ? payload.strokes : [],
        texts: Array.isArray(payload.texts) ? payload.texts : [],
        images: Array.isArray(payload.images) ? payload.images : [],
        shapes: Array.isArray(payload.shapes) ? payload.shapes : [],
        barriers: Array.isArray(payload.barriers) ? payload.barriers : [],
        infoCenter: sanitizeInfoCenterNotice(payload.infoCenter),
      });
    });

    // Presence join / leave synchronization
    ch.on('presence', { event: 'sync' }, () => {
      if (!selfUser) return;
      const entries = getPresenceEntries();
      const hostId = pickRoomHostId(entries);
      const currentIds = new Set(entries.map((e) => e.user.id));

      for (const entry of entries) {
        if (entry.user.id !== selfUser.id && !knownPresenceIds.has(entry.user.id)) {
          fire('user:joined', {
            user: entry.user,
            hostId,
            firstUserId: hostId,
          });
        }
      }

      for (const oldId of Array.from(knownPresenceIds)) {
        if (oldId !== selfUser.id && !currentIds.has(oldId)) {
          fire('user:left', {
            userId: oldId,
            hostId,
            firstUserId: hostId,
          });
        }
      }

      knownPresenceIds = currentIds;
    });

    ch.subscribe(async (status) => {
      if (disposed) return;
      if (status === 'SUBSCRIBED') {
        connected = true;
        socket.connected = true;
        await ch.track({ user, joinedAt: selfJoinedAt });

        const initial = await loadInitialRoomData();
        if (disposed) return;

        const entries = getPresenceEntries();
        const hostId = pickRoomHostId(entries) ?? user.id;
        knownPresenceIds = new Set(entries.map((e) => e.user.id));

        const snapshot: RoomSnapshot = {
          roomId,
          title: initial.title,
          hostId,
          firstUserId: hostId,
          strokes: initial.board.strokes,
          texts: initial.board.texts,
          images: initial.board.images,
          shapes: initial.board.shapes,
          barriers: initial.board.barriers,
          infoCenter: initial.board.infoCenter ?? null,
          users: entries.map((e) => e.user),
          targetedUserId: null,
          chatMessages: initial.messages,
        };
        fire('room:state', { selfId: user.id, snapshot });

        // Ask online peers if they have newer unsaved strokes/items
        void ch.send({
          type: 'broadcast',
          event: 'sync:request',
          payload: { requesterId: user.id },
        });
      } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        connected = false;
        socket.connected = false;
        fire('disconnect');
      }
    });
  };

  const socket: RealtimeSocketLike = {
    id: undefined,
    connected: false,
    on(event, listener) {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(listener);
      return this;
    },
    off(event, listener) {
      if (!listener) {
        listeners.delete(event);
      } else {
        listeners.get(event)?.delete(listener);
      }
      return this;
    },
    emit(event, payload, ack?: (res: { ok: boolean; serverTime: number }) => void) {
      if (event === 'net:ping') {
        const cb = typeof payload === 'function' ? (payload as typeof ack) : ack;
        if (typeof cb === 'function') {
          const url = `${SUPABASE_PROJECT_URL.replace(/\/$/, '')}/auth/v1/health?_t=${Date.now()}`;
          void fetch(url, { method: 'GET', mode: 'no-cors', cache: 'no-store' })
            .then(() => cb({ ok: true, serverTime: Date.now() }))
            .catch(() => cb({ ok: false, serverTime: Date.now() }));
        }
        return this;
      }

      if (event === 'room:join') {
        const joinPayload = payload as { clientId?: string; user?: Omit<ChibiUser, 'id'> };
        const userId = joinPayload?.clientId || `guest_${Math.random().toString(36).slice(2, 10)}`;
        const user: ChibiUser = {
          id: userId,
          name: joinPayload?.user?.name || 'ANCAV Member',
          role: joinPayload?.user?.role || 'student',
          avatarId: joinPayload?.user?.avatarId || 'nian',
          x: joinPayload?.user?.x ?? 2500,
          y: joinPayload?.user?.y ?? 2500,
          facing: joinPayload?.user?.facing ?? 'left',
          isMoving: false,
          isFollowingTeacher: Boolean(joinPayload?.user?.isFollowingTeacher),
          isMicOn: false,
          audioLevel: 0,
          cursorX: null,
          cursorY: null,
          color: joinPayload?.user?.color || '#2563EB',
          idleVariant: joinPayload?.user?.idleVariant || 'calmBreathe',
          isAutoIdle: joinPayload?.user?.isAutoIdle ?? true,
        };
        setupChannel(user);
        return this;
      }

      if (!selfUser || !channel) return this;

      const translated = translateClientEmit(event, payload, {
        id: selfUser.id,
        name: selfUser.name,
        avatarId: selfUser.avatarId,
        role: selfUser.role,
      });

      if (!translated) return this;

      // Throttle high-frequency cursor & move broadcasts to respect Supabase Free Tier quotas
      if (translated.throttleBucket) {
        const now = Date.now();
        if (now - lastEmitTs[translated.throttleBucket] < THROTTLE_MS[translated.throttleBucket]) {
          return this;
        }
        lastEmitTs[translated.throttleBucket] = now;
      }

      if (event === 'avatar:update' && payload && typeof payload === 'object') {
        selfUser = { ...selfUser, ...(payload as Partial<ChibiUser>) };
        if (connected) {
          void channel.track({ user: selfUser, joinedAt: selfJoinedAt });
        }
      }

      if (translated.broadcastEvent && connected) {
        void channel.send({
          type: 'broadcast',
          event: translated.broadcastEvent,
          payload: translated.broadcastPayload,
        });
      }

      if (translated.localEchoEvent) {
        fire(translated.localEchoEvent, translated.localEchoPayload);
      }

      if (translated.mutatesBoard) {
        scheduleBoardSave();
      }

      if (event === 'chat:send' && translated.localEchoPayload) {
        void persistChatMessage(translated.localEchoPayload as ChatMessage);
      }

      return this;
    },
    disconnect() {
      disposed = true;
      connected = false;
      socket.connected = false;
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
        void persistBoardSnapshot();
      }
      if (channel) {
        const toRemove = channel;
        channel = null;
        void supabase.removeChannel(toRemove);
      }
      listeners.clear();
      return this;
    },
  };

  // Trigger App.tsx's `connect` listener on the next microtask so it invokes `joinRoom()`
  queueMicrotask(() => {
    if (!disposed) {
      socket.connected = true;
      fire('connect');
    }
  });

  return socket;
}
