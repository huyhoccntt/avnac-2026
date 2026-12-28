/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import type { User } from 'firebase/auth';
import {
  Check,
  Copy,
  LogOut,
  Redo2,
  Sparkles,
  Undo2,
  Users,
} from 'lucide-react';
import { AnvaLogo } from './components/AnvaLogo';
import { BottomControlDock } from './components/BottomControlDock';
import {
  CanvaObjectToolbar,
  SelectedBoardObject,
  ShapeToolDefaults,
  TextToolDefaults,
} from './components/CanvaObjectToolbar';
import { ChatPanel } from './components/ChatPanel';
import { ChibiSelectorModal } from './components/ChibiSelectorModal';
import { CircleIntroTransition } from './components/CircleIntroTransition';
import { ConfirmDialog } from './components/ConfirmDialog';
import { DriveDrawer } from './components/DriveDrawer';
import { GeminiAssistantPanel } from './components/GeminiAssistantPanel';
import { RoomPanel } from './components/RoomPanel';
import { SplashLoaderScreen } from './components/SplashLoaderScreen';
import { ToolRail } from './components/ToolRail';
import { VpsAuthModal } from './components/VpsAuthModal';
import { SelectedObjectRef, WhiteboardStage } from './components/WhiteboardStage';
import { WorldMinimap } from './components/WorldMinimap';
import { resolveBoardTextFont } from './data/boardFonts';
import { CHIBI_ROSTER, getAllChibis, REACTION_OPTIONS } from './data/chibiRoster';
import { useVoiceChat } from './hooks/useVoiceChat';
import { useLanguage } from './i18n/LanguageContext';
import {
  clearAccessToken,
  googleSignIn,
  initAuth,
  logout,
  subscribeFirebaseAuthUser,
} from './services/googleAuth';
import {
  getVpsSocketUrl,
  restoreSupabaseSession,
  vpsLogout,
  vpsSyncFirebaseSession,
  vpsUpdateProfile,
  type VpsUser,
} from './services/vpsAuth';
import { createSupabaseRealtimeSocket } from './services/realtimeSocket';
import { isSupabaseConfigured } from './services/supabaseClient';
import {
  AuthorBoardSlice,
  BarrierZoneItem,
  BoardDocument,
  BoardImageItem,
  CameraState,
  CharacterLayerMode,
  ChatMessage,
  ChibiUser,
  ClientMoveActionPacket,
  ConnectorKind,
  GeometricShapeKind,
  IdleAnimationKind,
  LayerAction,
  ObjectLayerBand,
  PositionCorrectionPacket,
  ReactionBurst,
  RoomSnapshot,
  ServerMoveActionPacket,
  ShapeItem,
  StrokeItem,
  SummonRequestPayload,
  TextFontId,
  TextItem,
  ToolMode,
  UserRole,
  WORLD_CENTER_X,
  WORLD_CENTER_Y,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  WorldPositionsPacket,
} from './types/board';
import {
  canUserDeleteElement,
  canUserManageImageLayer,
  canUserMoveStroke,
  filterDeletableByAuthor,
} from './utils/boardPermissions';
import { serializeBoardDocument } from './utils/boardSerializer';
import {
  clampRectToWorld,
  computeLayerZIndex,
  extractAuthorBoardSlice,
  mergeAuthorBoardSlice,
} from './utils/boardSyncLogic';
import {
  clampCameraState,
  computeFitCamera,
  computeTargetFollowCamera,
  createInitialCamera,
  stepCameraToward,
} from './utils/cameraMath';
import {
  advanceFemmeSoulDrunkState,
  createInitialFemmeSoulState,
  FemmeSoulDrunkState,
  getDrunkLevelForIdleVariant,
  isFemmeSoulCharacter,
  pickDrunkWanderTarget,
} from './utils/characterBehavior';
import {
  cycleNextIdleVariant,
  pickWeightedAmbientIdle,
} from './utils/chibiIdleMachine';
import { computeFollowTarget, KeyInputState, stepChibiMotion } from './utils/chibiPhysics';
import { buildPressureRibbon, DEFAULT_STYLUS_CONFIG, StylusConfig } from './utils/stylusEngine';
import { computeBoundaryGlitchIntensity, INFO_CENTER_OBSTACLES } from './utils/worldCollision';
import { WorldSpatialStore } from './utils/worldSpatialStore';

export const DEFAULT_PUBLIC_ROOM_ID = 'ANCAV-01';
const PROFILE_STORAGE_KEY = 'anva_self_profile_v1';
const CLIENT_ID_STORAGE_KEY = 'anva_tab_client_id_v1';

interface SavedProfile {
  name: string;
  role: UserRole;
  avatarId: string;
}

function getOrCreateStableClientId(): string {
  try {
    const existing = window.sessionStorage.getItem(CLIENT_ID_STORAGE_KEY);
    if (existing && existing.length >= 6) return existing;
    const created = `u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    window.sessionStorage.setItem(CLIENT_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return `u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }
}

function loadSavedProfile(): SavedProfile {
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedProfile>;
      const validAvatar = getAllChibis().some((c) => c.id === parsed.avatarId)
        ? (parsed.avatarId as string)
        : CHIBI_ROSTER[0].id;
      const validName =
        typeof parsed.name === 'string' && parsed.name.trim().length > 0
          ? parsed.name.trim().slice(0, 24)
          : CHIBI_ROSTER[0].name;
      // Default to Thành viên ('student') on entry; host eligibility is validated by server
      const validRole: UserRole = parsed.role === 'teacher' ? 'teacher' : 'student';
      return { name: validName, role: validRole, avatarId: validAvatar };
    }
  } catch {
    // Ignore storage errors
  }
  return {
    name: CHIBI_ROSTER[0].name,
    role: 'student',
    avatarId: CHIBI_ROSTER[0].id,
  };
}

function saveProfileToStorage(profile: SavedProfile) {
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage errors
  }
}

function getInitialRoomId(): string {
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get('room')?.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  return fromUrl || DEFAULT_PUBLIC_ROOM_ID;
}

function shouldSkipIntro(): boolean {
  const params = new URLSearchParams(window.location.search);
  return params.get('skipIntro') === '1' || params.get('autostart') === '1';
}

type EntryPhase = 'loading' | 'opener' | 'character-select' | 'ready';

export default function App() {
  const { t } = useLanguage();
  // 3-Stage Entry Flow: White Fullscreen Logo Loader -> Klee Blue Circle Opener -> Character Select Layer over live map
  const [entryPhase, setEntryPhase] = useState<EntryPhase>(() =>
    shouldSkipIntro() ? 'ready' : 'loading'
  );
  const handleLoaderComplete = useCallback(() => setEntryPhase('opener'), []);
  const handleIntroComplete = useCallback(() => setEntryPhase('character-select'), []);
  const handleEntryCharacterDone = useCallback(() => setEntryPhase('ready'), []);

  // Google Auth / Drive State (silent background check; user can Login anytime from header)
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  // Self-Hosted VPS Account & Saved Boards State (token held strictly in memory inside vpsAuth.ts)
  const [vpsUser, setVpsUser] = useState<VpsUser | null>(null);
  const vpsUserRef = useRef<VpsUser | null>(null);
  vpsUserRef.current = vpsUser;

  // Room & Board Content State
  const [roomId, setRoomId] = useState<string>(() => getInitialRoomId());
  const [lessonTitle, setLessonTitle] = useState('ANCAV World');
  const [activeDriveFileId, setActiveDriveFileId] = useState<string | null>(null);
  const [strokes, setStrokes] = useState<StrokeItem[]>([]);
  const [texts, setTexts] = useState<TextItem[]>([]);
  const [images, setImages] = useState<BoardImageItem[]>([]);
  const [shapes, setShapes] = useState<ShapeItem[]>([]);
  const [barriers, setBarriers] = useState<BarrierZoneItem[]>([]);

  // Per-Author Undo / Redo Stacks (ONLY tracks & restores the current user's own items)
  const boardStateRef = useRef<AuthorBoardSlice>({ strokes, texts, images, shapes, barriers });
  boardStateRef.current = { strokes, texts, images, shapes, barriers };
  const undoStackRef = useRef<AuthorBoardSlice[]>([]);
  const redoStackRef = useRef<AuthorBoardSlice[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);

  // Tool, Top-Center Canva Options & Layer State (default to Walk mode)
  const [tool, setTool] = useState<ToolMode>('walk');
  const [showSettingsBar, setShowSettingsBar] = useState(false);
  const [activeShapeKind, setActiveShapeKind] = useState<GeometricShapeKind>('rect');
  const [activeConnectorKind, setActiveConnectorKind] = useState<ConnectorKind>('arrow');
  const [activeTextFont, setActiveTextFont] = useState<TextFontId>('harmony');
  const [textDefaults, setTextDefaults] = useState<TextToolDefaults>({
    fontSize: 22,
    fontWeight: 'bold',
    fontStyle: 'normal',
    align: 'left',
  });
  const [shapeDefaults, setShapeDefaults] = useState<ShapeToolDefaults>({
    fillMode: 'solid',
    fillColor: '#EFF6FF',
    strokeWidth: 2,
    strokeStyle: 'solid',
  });
  const [activeLayerBand, setActiveLayerBand] = useState<ObjectLayerBand>('below-characters');
  const [characterLayerMode, setCharacterLayerMode] = useState<CharacterLayerMode>('normal');
  const [color, setColor] = useState('#111827');
  const [penOpacity, setPenOpacity] = useState(1);
  const [strokeWidth, setStrokeWidth] = useState(5);
  const [stylusConfig, setStylusConfig] = useState<StylusConfig>(DEFAULT_STYLUS_CONFIG);
  const [livePressure, setLivePressure] = useState(0);
  const [, setLastPointerType] = useState('mouse');
  const [selectedObjectRef, setSelectedObjectRef] = useState<SelectedObjectRef>(null);

  // Stable Tab Identity + Persistent Chibi Profile (never resets after idle reconnects!)
  const stableClientIdRef = useRef<string>(getOrCreateStableClientId());
  const [selfId, setSelfId] = useState<string>(() => stableClientIdRef.current);
  const [selfProfile, setSelfProfile] = useState<SavedProfile>(() => loadSavedProfile());
  const selfProfileRef = useRef<SavedProfile>(selfProfile);
  selfProfileRef.current = selfProfile;

  // Room Host Exclusivity (only first entrant in a room may select Chủ phòng)
  const [roomHostId, setRoomHostId] = useState<string | null>(null);
  const [roomFirstUserId, setRoomFirstUserId] = useState<string | null>(null);

  // Chibi Idle, Summon Ritual & Chat State
  const [selfIdleVariant, setSelfIdleVariant] = useState<IdleAnimationKind>('calmBreathe');
  const selfIdleVariantRef = useRef<IdleAnimationKind>(selfIdleVariant);
  selfIdleVariantRef.current = selfIdleVariant;
  const isManualIdleLockRef = useRef(false);
  const reactionResetTimerRef = useRef<number | null>(null);
  const [targetedUserId, setTargetedUserId] = useState<string | null>(null);
  const [selectedActorId, setSelectedActorId] = useState<string | null>(null);
  const [teleportingIds, setTeleportingIds] = useState<Set<string>>(() => new Set());
  const [castingSummonIds, setCastingSummonIds] = useState<Set<string>>(() => new Set());
  const [pendingSummon, setPendingSummon] = useState<SummonRequestPayload | null>(null);
  const [summonCooldownUntil, setSummonCooldownUntil] = useState(0);
  const [teleportCooldownUntil, setTeleportCooldownUntil] = useState(0);

  // Room Chat History & 10-Second Character Chat Bubbles
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [activeChatBubbles, setActiveChatBubbles] = useState<Record<string, ChatMessage>>({});
  const chatBubbleTimersRef = useRef<Map<string, number>>(new Map());

  const [isFollowingTeacher, setIsFollowingTeacher] = useState(false);
  const [users, setUsers] = useState<ChibiUser[]>(() => {
    const initial = selfProfileRef.current;
    return [
      {
        id: stableClientIdRef.current,
        name: initial.name,
        role: initial.role,
        avatarId: initial.avatarId,
        x: WORLD_CENTER_X - 80,
        y: WORLD_CENTER_Y + 60,
        facing: 'right',
        isMoving: false,
        isFollowingTeacher: false,
        isMicOn: false,
        audioLevel: 0,
        cursorX: null,
        cursorY: null,
        color: '#2563EB',
        idleVariant: 'calmBreathe',
        isAutoIdle: true,
      },
    ];
  });
  const [reactions, setReactions] = useState<ReactionBurst[]>([]);
  const [walkTarget, setWalkTarget] = useState<{ x: number; y: number; id: number } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Camera State (60fps pan & character follow applied imperatively via GPU spatialStore; React synced on settle/zoom)
  const [camera, setCamera] = useState<CameraState>(() =>
    computeTargetFollowCamera(
      createInitialCamera(),
      WORLD_CENTER_X - 80,
      WORLD_CENTER_Y + 60,
      true
    )
  );
  const cameraTargetRef = useRef<CameraState>(camera);
  const cameraRef = useRef<CameraState>(camera);
  const [isCameraFollowSelf, setIsCameraFollowSelf] = useState(true);
  const isCameraFollowSelfRef = useRef(true);
  isCameraFollowSelfRef.current = isCameraFollowSelf;
  const lastSyncedZoomPctRef = useRef(Math.round(camera.zoom * 100));
  const wasCameraMovingRef = useRef(false);
  const lastBoundaryGlitchRef = useRef(0);
  const handleUndoRef = useRef<() => void>(() => {});
  const handleRedoRef = useRef<() => void>(() => {});

  // Modals & Panels
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [showVpsAuthModal, setShowVpsAuthModal] = useState(false);
  const [showDriveDrawer, setShowDriveDrawer] = useState(false);
  const [showRoomPanel, setShowRoomPanel] = useState(false);
  const [showGeminiAi, setShowGeminiAi] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Networking, 60fps Spatial Transform Store & Physics Refs (zero React re-renders on X:Y movement)
  const spatialStoreRef = useRef<WorldSpatialStore | null>(null);
  if (!spatialStoreRef.current) {
    spatialStoreRef.current = new WorldSpatialStore();
  }
  const spatialStore = spatialStoreRef.current;
  const socketRef = useRef<Socket | null>(null);
  const [isSocketConnected, setIsSocketConnected] = useState(false);
  const keysRef = useRef<KeyInputState>({ up: false, down: false, left: false, right: false });
  const walkTargetRef = useRef<{ x: number; y: number } | null>(null);
  const selfPosRef = useRef({
    x: WORLD_CENTER_X - 80,
    y: WORLD_CENTER_Y + 60,
    facing: 'right' as 'left' | 'right',
    isMoving: false,
  });
  const posSeqRef = useRef(0);
  const usersRef = useRef<ChibiUser[]>(users);
  usersRef.current = users;
  const selfIdRef = useRef(selfId);
  selfIdRef.current = selfId;
  const isFollowingRef = useRef(isFollowingTeacher);
  isFollowingRef.current = isFollowingTeacher;
  const selfRoleRef = useRef(selfProfile.role);
  selfRoleRef.current = selfProfile.role;
  const selfAvatarIdRef = useRef(selfProfile.avatarId);
  selfAvatarIdRef.current = selfProfile.avatarId;
  const entryPhaseRef = useRef(entryPhase);
  entryPhaseRef.current = entryPhase;
  const femmeSoulStateRef = useRef<FemmeSoulDrunkState>(createInitialFemmeSoulState());
  const autoDrunkWanderTargetRef = useRef<{ x: number; y: number } | null>(null);
  const stageSizeRef = useRef({ width: 1440, height: 900 });
  const lastCursorEmitRef = useRef(0);
  const lastSteerEmitRef = useRef<{ vx: number; vy: number; at: number }>({
    vx: 0,
    vy: 0,
    at: 0,
  });
  const lastAutoWalkEmitRef = useRef<{ tx: number; ty: number; at: number }>({
    tx: NaN,
    ty: NaN,
    at: 0,
  });

  const emitMoveAction = useCallback(
    (action: Omit<ClientMoveActionPacket, 'seq'>) => {
      posSeqRef.current += 1;
      const packet: ClientMoveActionPacket = {
        ...action,
        x: Math.round(action.x),
        y: Math.round(action.y),
        seq: posSeqRef.current,
      };
      socketRef.current?.emit('move:action', packet);
    },
    []
  );

  // Keep imperative spatial store roster synchronized whenever users join/leave/change metadata
  useEffect(() => {
    spatialStore.syncRoster(users, selfId);
    spatialStore.setSelfTransform(
      selfId,
      selfPosRef.current.x,
      selfPosRef.current.y,
      selfPosRef.current.facing,
      selfPosRef.current.isMoving
    );
  }, [selfId, spatialStore, users]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  const triggerTeleportFx = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    setTeleportingIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      return next;
    });
    window.setTimeout(() => {
      setTeleportingIds((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
    }, 1150);
  }, []);

  const triggerMagicCircleFx = useCallback((userId: string) => {
    setCastingSummonIds((prev) => {
      const next = new Set(prev);
      next.add(userId);
      return next;
    });
    window.setTimeout(() => {
      setCastingSummonIds((prev) => {
        const next = new Set(prev);
        next.delete(userId);
        return next;
      });
    }, 2250);
  }, []);

  const showCharacterChatBubble = useCallback((msg: ChatMessage) => {
    const existingTimer = chatBubbleTimersRef.current.get(msg.userId);
    if (existingTimer) {
      window.clearTimeout(existingTimer);
    }
    setActiveChatBubbles((prev) => ({ ...prev, [msg.userId]: msg }));
    const timer = window.setTimeout(() => {
      chatBubbleTimersRef.current.delete(msg.userId);
      setActiveChatBubbles((prev) => {
        if (prev[msg.userId]?.id !== msg.id) return prev;
        const next = { ...prev };
        delete next[msg.userId];
        return next;
      });
    }, 10000);
    chatBubbleTimersRef.current.set(msg.userId, timer);
  }, []);

  // Initialize Firebase Google Auth listener (preserve user's saved character profile name!)
  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, token) => {
        setUser(signedInUser);
        setAccessToken(token);
      },
      () => {
        setUser(null);
        setAccessToken(null);
      }
    );
    return unsubscribe;
  }, []);

  // Restore existing Supabase Cloud session on mount
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const restored = await restoreSupabaseSession();
        if (!active || !restored) return;
        setVpsUser(restored);
        const nextProfile: SavedProfile = {
          ...selfProfileRef.current,
          name: restored.displayName || selfProfileRef.current.name,
          avatarId: restored.avatarId || selfProfileRef.current.avatarId,
        };
        selfProfileRef.current = nextProfile;
        setSelfProfile(nextProfile);
        saveProfileToStorage(nextProfile);
        setUsers((prev) =>
          prev.map((u) =>
            u.id === selfIdRef.current
              ? { ...u, name: nextProfile.name, avatarId: nextProfile.avatarId }
              : u
          )
        );
      } catch {
        // Guest mode fallback when offline or unauthenticated
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Hybrid Firebase Auth -> VPS SQLite session restoration (zero tokens in localStorage)
  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeFirebaseAuthUser((fbUser) => {
      if (!fbUser) {
        if (vpsUserRef.current?.authProvider === 'firebase') {
          setVpsUser(null);
        }
        return;
      }
      if (vpsUserRef.current?.firebaseUid === fbUser.uid) {
        return;
      }
      void (async () => {
        try {
          const idToken = await fbUser.getIdToken();
          if (!active) return;
          const synced = await vpsSyncFirebaseSession(idToken, selfProfileRef.current.avatarId);
          if (!active) return;
          setVpsUser(synced);
          const nextProfile: SavedProfile = {
            ...selfProfileRef.current,
            name: synced.displayName || selfProfileRef.current.name,
            avatarId: synced.avatarId || selfProfileRef.current.avatarId,
          };
          selfProfileRef.current = nextProfile;
          setSelfProfile(nextProfile);
          saveProfileToStorage(nextProfile);
          setUsers((prev) =>
            prev.map((u) =>
              u.id === selfIdRef.current
                ? { ...u, name: nextProfile.name, avatarId: nextProfile.avatarId }
                : u
            )
          );
          socketRef.current?.emit('avatar:update', {
            name: nextProfile.name,
            avatarId: nextProfile.avatarId,
          });
        } catch {
          // Silent fallback if VPS backend is temporarily unreachable during initial boot
        }
      })();
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const handleGoogleLogin = useCallback(async () => {
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setAccessToken(result.accessToken);
        showToast('Đã đăng nhập Google Drive thành công.');
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Đăng nhập Google đã bị hủy hoặc trình duyệt chặn cửa sổ bật lên.';
      showToast(msg);
    }
  }, [showToast]);

  const handleSignOut = useCallback(async () => {
    await logout();
    setUser(null);
    setAccessToken(null);
    setActiveDriveFileId(null);
    showToast('Đã đăng xuất Google Drive.');
  }, [showToast]);

  const handleDriveAuthExpired = useCallback(() => {
    clearAccessToken();
    setAccessToken(null);
    showToast('Phiên Google Drive đã hết hạn. Vui lòng đăng nhập lại.');
  }, [showToast]);

  const handleVpsAuthSuccess = useCallback(
    (loggedInUser: VpsUser) => {
      setVpsUser(loggedInUser);
      const nextProfile: SavedProfile = {
        ...selfProfileRef.current,
        name: loggedInUser.displayName || selfProfileRef.current.name,
        avatarId: loggedInUser.avatarId || selfProfileRef.current.avatarId,
      };
      selfProfileRef.current = nextProfile;
      setSelfProfile(nextProfile);
      saveProfileToStorage(nextProfile);
      setUsers((prev) =>
        prev.map((u) =>
          u.id === selfIdRef.current
            ? { ...u, name: nextProfile.name, avatarId: nextProfile.avatarId }
            : u
        )
      );
      socketRef.current?.emit('avatar:update', {
        name: nextProfile.name,
        avatarId: nextProfile.avatarId,
      });
      showToast(`Đã đăng nhập tài khoản VPS (@${loggedInUser.username}).`);
    },
    [showToast]
  );

  const handleVpsSignOut = useCallback(async () => {
    await vpsLogout();
    setVpsUser(null);
    showToast('Đã đăng xuất tài khoản VPS.');
  }, [showToast]);

  const inWorkspace = true;

  // Connect real-time multiplayer room: uses Supabase Realtime on static hosting (GitHub Pages),
  // or falls back to Socket.IO when VITE_VPS_SOCKET_URL / VITE_VPS_API_URL is explicitly configured.
  useEffect(() => {
    if (!inWorkspace) return;

    const hasCustomVpsSocket = Boolean(
      (import.meta.env.VITE_VPS_SOCKET_URL ?? '').trim() ||
        (import.meta.env.VITE_VPS_API_URL ?? '').trim()
    );

    const socket: Socket =
      !hasCustomVpsSocket && isSupabaseConfigured()
        ? (createSupabaseRealtimeSocket(
            roomId,
            () => boardStateRef.current,
            () => lessonTitle
          ) as unknown as Socket)
        : io(getVpsSocketUrl(), {
            transports: ['websocket', 'polling'],
            reconnection: true,
          });
    socketRef.current = socket;

    const joinRoom = () => {
      const curProfile = selfProfileRef.current;
      socket.emit('room:join', {
        roomId,
        clientId: stableClientIdRef.current,
        user: {
          name: curProfile.name,
          role: curProfile.role,
          avatarId: curProfile.avatarId,
          x: selfPosRef.current.x,
          y: selfPosRef.current.y,
          facing: selfPosRef.current.facing,
          isMoving: false,
          isFollowingTeacher: isFollowingRef.current,
          isMicOn: false,
          audioLevel: 0,
          cursorX: null,
          cursorY: null,
          color: '#2563EB',
          idleVariant: selfIdleVariantRef.current,
          isAutoIdle: !isManualIdleLockRef.current,
        },
      });
    };

    socket.on('connect', () => {
      setIsSocketConnected(true);
      joinRoom();
    });

    socket.on('disconnect', () => {
      setIsSocketConnected(false);
    });

    socket.on('room:state', (payload: { selfId: string; snapshot: RoomSnapshot }) => {
      setSelfId(payload.selfId);
      setRoomHostId(payload.snapshot.hostId ?? null);
      setRoomFirstUserId(payload.snapshot.firstUserId ?? null);
      const serverSelf = payload.snapshot.users.find((u) => u.id === payload.selfId);
      if (serverSelf) {
        selfPosRef.current = {
          x: serverSelf.x,
          y: serverSelf.y,
          facing: serverSelf.facing,
          isMoving: false,
        };
        if (serverSelf.role !== selfProfileRef.current.role) {
          const synced: SavedProfile = {
            ...selfProfileRef.current,
            role: serverSelf.role,
          };
          selfProfileRef.current = synced;
          setSelfProfile(synced);
          saveProfileToStorage(synced);
        }
        if (isCameraFollowSelfRef.current) {
          const aligned = computeTargetFollowCamera(
            cameraRef.current,
            serverSelf.x,
            serverSelf.y,
            true
          );
          cameraTargetRef.current = aligned;
          cameraRef.current = aligned;
          spatialStore.setCameraTransform(
            aligned,
            stageSizeRef.current.width,
            stageSizeRef.current.height
          );
          setCamera(aligned);
        }
      }
      spatialStore.syncRoster(payload.snapshot.users, payload.selfId);
      setLessonTitle(payload.snapshot.title);
      boardStateRef.current = {
        strokes: payload.snapshot.strokes,
        texts: payload.snapshot.texts,
        images: payload.snapshot.images,
        shapes: payload.snapshot.shapes,
        barriers: payload.snapshot.barriers ?? [],
      };
      setStrokes(payload.snapshot.strokes);
      setTexts(payload.snapshot.texts);
      setImages(payload.snapshot.images);
      setShapes(payload.snapshot.shapes);
      setBarriers(payload.snapshot.barriers ?? []);
      setUsers(payload.snapshot.users);
      setTargetedUserId(payload.snapshot.targetedUserId ?? null);
      setChatMessages(payload.snapshot.chatMessages ?? []);
    });

    socket.on('room:title', (title: string) => setLessonTitle(title));

    socket.on('stroke:add', (stroke: StrokeItem) => {
      setStrokes((prev) => (prev.some((s) => s.id === stroke.id) ? prev : [...prev, stroke]));
    });

    socket.on('stroke:delete', (strokeId: string) => {
      setStrokes((prev) => prev.filter((s) => s.id !== strokeId));
    });

    socket.on('text:upsert', (item: TextItem) => {
      setTexts((prev) =>
        prev.some((t) => t.id === item.id)
          ? prev.map((t) => (t.id === item.id ? item : t))
          : [...prev, item]
      );
    });

    socket.on('text:delete', (id: string) => {
      setTexts((prev) => prev.filter((t) => t.id !== id));
    });

    socket.on('image:upsert', (item: BoardImageItem) => {
      setImages((prev) =>
        prev.some((im) => im.id === item.id)
          ? prev.map((im) => (im.id === item.id ? item : im))
          : [...prev, item]
      );
    });

    socket.on('image:delete', (id: string) => {
      setImages((prev) => prev.filter((im) => im.id !== id));
    });

    socket.on('shape:upsert', (item: ShapeItem) => {
      setShapes((prev) =>
        prev.some((sh) => sh.id === item.id)
          ? prev.map((sh) => (sh.id === item.id ? item : sh))
          : [...prev, item]
      );
    });

    socket.on('shape:delete', (id: string) => {
      setShapes((prev) => prev.filter((sh) => sh.id !== id));
    });

    socket.on('barrier:upsert', (item: BarrierZoneItem) => {
      setBarriers((prev) =>
        prev.some((b) => b.id === item.id)
          ? prev.map((b) => (b.id === item.id ? item : b))
          : [...prev, item]
      );
    });

    socket.on('barrier:delete', (id: string) => {
      setBarriers((prev) => prev.filter((b) => b.id !== id));
    });

    socket.on('board:clear', () => {
      setStrokes([]);
      setTexts([]);
      setImages([]);
      setShapes([]);
      setBarriers([]);
    });

    socket.on('board:clear-author', (authorId: string) => {
      setStrokes((prev) => prev.filter((s) => s.authorId !== authorId));
      setTexts((prev) => prev.filter((t) => t.authorId !== authorId));
      setImages((prev) => prev.filter((im) => im.authorId !== authorId));
      setShapes((prev) => prev.filter((sh) => sh.authorId !== authorId));
      setBarriers((prev) => prev.filter((b) => b.authorId !== authorId));
    });

    socket.on(
      'board:author-synced',
      (payload: { authorId: string; slice: AuthorBoardSlice }) => {
        if (!payload?.authorId || !payload?.slice) return;
        const merged = mergeAuthorBoardSlice(
          boardStateRef.current,
          payload.authorId,
          payload.slice
        );
        boardStateRef.current = merged;
        setStrokes(merged.strokes);
        setTexts(merged.texts);
        setImages(merged.images);
        setShapes(merged.shapes);
        setBarriers(merged.barriers ?? []);
      }
    );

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
        setLessonTitle(payload.title);
        const nextBarriers = payload.barriers ?? [];
        boardStateRef.current = {
          strokes: payload.strokes,
          texts: payload.texts,
          images: payload.images,
          shapes: payload.shapes,
          barriers: nextBarriers,
        };
        setStrokes(payload.strokes);
        setTexts(payload.texts);
        setImages(payload.images);
        setShapes(payload.shapes);
        setBarriers(nextBarriers);
      }
    );

    socket.on(
      'user:joined',
      (payload: { user: ChibiUser; hostId?: string | null; firstUserId?: string | null } | ChibiUser) => {
        const u = 'user' in payload ? payload.user : payload;
        if ('hostId' in payload) setRoomHostId(payload.hostId ?? null);
        if ('firstUserId' in payload) setRoomFirstUserId(payload.firstUserId ?? null);
        setUsers((prev) => (prev.some((p) => p.id === u.id) ? prev : [...prev, u]));
        showToast(`${u.name} vừa vào phòng học.`);
      }
    );

    socket.on(
      'user:left',
      (payload: { userId: string; hostId?: string | null; firstUserId?: string | null }) => {
        if ('hostId' in payload) setRoomHostId(payload.hostId ?? null);
        if ('firstUserId' in payload) setRoomFirstUserId(payload.firstUserId ?? null);
        setUsers((prev) => prev.filter((u) => u.id !== payload.userId));
      }
    );

    // Discrete authoritative movement actions from Server Coordinate Processor (replayed at 60fps locally!)
    socket.on('world:move-action', (action: ServerMoveActionPacket) => {
      if (!action || !action.id) return;
      spatialStore.applyServerMoveAction(action, selfIdRef.current);
    });

    // Legacy batched X:Y coordinate packets from server (ZERO React state re-renders!)
    socket.on('world:positions', (packet: WorldPositionsPacket) => {
      if (!packet || !Array.isArray(packet.p)) return;
      spatialStore.applyServerPositionBatch(packet.p, selfIdRef.current);
    });

    // Server-authoritative coordinate correction if client attempted an unwalkable X:Y spot
    socket.on('pos:correct', (corr: PositionCorrectionPacket) => {
      selfPosRef.current = {
        ...selfPosRef.current,
        x: corr.x,
        y: corr.y,
        isMoving: false,
      };
      if (corr.blocked) {
        walkTargetRef.current = null;
        setWalkTarget(null);
      }
      spatialStore.setSelfTransform(
        selfIdRef.current,
        corr.x,
        corr.y,
        selfPosRef.current.facing,
        false
      );
    });

    // Lightweight volatile cursor packet (direct DOM update, ZERO React re-renders)
    socket.on('cursor:moved', (packet: { id: string; x: number; y: number }) => {
      if (!packet || packet.id === selfIdRef.current) return;
      spatialStore.applyRemoteCursor(packet.id, packet.x, packet.y);
    });

    socket.on(
      'avatar:updated',
      (payload: { user: ChibiUser; hostId?: string | null; firstUserId?: string | null } | ChibiUser) => {
        const u = 'user' in payload ? payload.user : payload;
        if ('hostId' in payload) setRoomHostId(payload.hostId ?? null);
        if ('firstUserId' in payload) setRoomFirstUserId(payload.firstUserId ?? null);
        setUsers((prev) =>
          prev.some((p) => p.id === u.id)
            ? prev.map((p) => (p.id === u.id ? u : p))
            : [...prev, u]
        );
        if (u.id === selfIdRef.current && u.role !== selfProfileRef.current.role) {
          const synced: SavedProfile = {
            ...selfProfileRef.current,
            role: u.role,
          };
          selfProfileRef.current = synced;
          setSelfProfile(synced);
          saveProfileToStorage(synced);
        }
      }
    );

    // 2-Stage Summon Ritual: Stage 1 Magic Circle -> Stage 2 Consent Prompt -> Teleport on Yes
    socket.on(
      'teacher:summon-cast',
      (payload: { summonerId: string; summonerName: string; x: number; y: number; facing?: 'left' | 'right' }) => {
        if (!payload?.summonerId) return;
        triggerMagicCircleFx(payload.summonerId);
      }
    );

    socket.on('teacher:summon-request', (payload: SummonRequestPayload) => {
      if (!payload || payload.summonerId === selfIdRef.current) return;
      if (payload.targetUserId && payload.targetUserId !== selfIdRef.current) return;
      setPendingSummon(payload);
    });

    socket.on('teacher:summon-arrived', (payload: { userId: string }) => {
      if (!payload?.userId) return;
      triggerTeleportFx([payload.userId]);
    });

    socket.on(
      'magic:teleport-confirm',
      (payload: { x: number; y: number; facing: 'left' | 'right'; targetName: string }) => {
        if (!payload) return;
        walkTargetRef.current = null;
        setWalkTarget(null);
        selfPosRef.current = {
          ...selfPosRef.current,
          x: payload.x,
          y: payload.y,
          facing: payload.facing,
          isMoving: false,
        };
        spatialStore.setSelfTransform(selfIdRef.current, payload.x, payload.y, payload.facing, false);
        setUsers((prev) =>
          prev.map((u) =>
            u.id === selfIdRef.current
              ? { ...u, x: payload.x, y: payload.y, facing: payload.facing, isMoving: false }
              : u
          )
        );
        triggerTeleportFx([selfIdRef.current]);
        cameraTargetRef.current = {
          ...cameraTargetRef.current,
          x: payload.x,
          y: payload.y,
        };
        showToast(`Đã dịch chuyển tới vị trí của ${payload.targetName}.`);
      }
    );

    socket.on('magic:cooldown', (payload: { action: 'summon' | 'teleport'; remainingMs: number }) => {
      if (!payload) return;
      const until = Date.now() + Math.max(0, payload.remainingMs);
      const sec = Math.max(1, Math.ceil(payload.remainingMs / 1000));
      if (payload.action === 'summon') {
        setSummonCooldownUntil(until);
        showToast(`Triệu hồi đang hồi chiêu (${sec}s).`);
      } else {
        setTeleportCooldownUntil(until);
        showToast(`Dịch chuyển đang hồi chiêu (${sec}s).`);
      }
    });

    socket.on('chat:message', (msg: ChatMessage) => {
      if (!msg?.id) return;
      setChatMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev.slice(-99), msg];
      });
      showCharacterChatBubble(msg);
    });

    socket.on('teacher:targeted', (payload: { userId: string | null }) => {
      setTargetedUserId(payload.userId);
    });

    socket.on('reaction:burst', (burst: ReactionBurst) => {
      setReactions((prev) => [...prev, burst]);
      window.setTimeout(() => {
        setReactions((prev) => prev.filter((r) => r.id !== burst.id));
      }, 2250);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
      setIsSocketConnected(false);
    };
  }, [
    inWorkspace,
    roomId,
    showCharacterChatBubble,
    showToast,
    spatialStore,
    triggerMagicCircleFx,
    triggerTeleportFx,
  ]);

  // Real WebRTC Voice Chat — stabilize remoteUserIds by joined/left ID key so movement never churns peers
  const remoteIdsKey = users
    .filter((u) => u.id !== selfId)
    .map((u) => u.id)
    .sort()
    .join(',');
  const remoteUserIds = useMemo(
    () => (remoteIdsKey ? remoteIdsKey.split(',') : []),
    [remoteIdsKey]
  );

  const handleVoiceAudioLevel = useCallback((level: number, micOn: boolean) => {
    setUsers((prev) =>
      prev.map((u) =>
        u.id === selfIdRef.current ? { ...u, isMicOn: micOn, audioLevel: level } : u
      )
    );
    socketRef.current?.emit('avatar:update', { isMicOn: micOn, audioLevel: level });
  }, []);

  const voice = useVoiceChat({
    socket: socketRef.current,
    remoteUserIds,
    onAudioLevelChange: handleVoiceAudioLevel,
  });

  // WASD / Arrow Keyboard Controls for Chibi Walking + Undo/Redo shortcuts + focus-loss key reset
  useEffect(() => {
    if (!inWorkspace || entryPhase !== 'ready' || showAvatarModal) return;
    const clearKeys = () => {
      keysRef.current.up = false;
      keysRef.current.down = false;
      keysRef.current.left = false;
      keysRef.current.right = false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      const keyLower = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (keyLower === 'z' || e.code === 'KeyZ')) {
        e.preventDefault();
        if (e.shiftKey) handleRedoRef.current();
        else handleUndoRef.current();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (keyLower === 'y' || e.code === 'KeyY')) {
        e.preventDefault();
        handleRedoRef.current();
        return;
      }

      const k = e.key.toLowerCase();
      if (k === 'w' || e.key === 'ArrowUp') keysRef.current.up = true;
      if (k === 's' || e.key === 'ArrowDown') keysRef.current.down = true;
      if (k === 'a' || e.key === 'ArrowLeft') keysRef.current.left = true;
      if (k === 'd' || e.key === 'ArrowRight') keysRef.current.right = true;
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'w' || e.key === 'ArrowUp') keysRef.current.up = false;
      if (k === 's' || e.key === 'ArrowDown') keysRef.current.down = false;
      if (k === 'a' || e.key === 'ArrowLeft') keysRef.current.left = false;
      if (k === 'd' || e.key === 'ArrowRight') keysRef.current.right = false;
    };

    const onVisibility = () => {
      if (document.hidden) clearKeys();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearKeys);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [entryPhase, inWorkspace, showAvatarModal]);

  // Smooth 60fps Chibi Movement + Follow-Teacher Steering + Game Camera Spring Loop
  useEffect(() => {
    if (!inWorkspace) return;
    let rafId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      // Determine Follow-Teacher auto target or Femme Soul's drunken autonomous wander target
      const hasManualKeys =
        keysRef.current.up || keysRef.current.down || keysRef.current.left || keysRef.current.right;
      if (hasManualKeys || walkTargetRef.current) {
        autoDrunkWanderTargetRef.current = null;
      }

      let targetPoint = walkTargetRef.current ?? autoDrunkWanderTargetRef.current;
      const teacher = usersRef.current.find((u) => u.role === 'teacher') ?? null;
      const teacherLivePos = teacher
        ? spatialStore.getActorPosition(teacher.id) ?? {
            x: teacher.x,
            y: teacher.y,
            facing: teacher.facing,
          }
        : null;

      if (
        isFollowingRef.current &&
        selfRoleRef.current === 'student' &&
        teacher &&
        teacherLivePos &&
        teacher.id !== selfIdRef.current
      ) {
        autoDrunkWanderTargetRef.current = null;
        const followers = usersRef.current.filter(
          (u) => u.role === 'student' && u.isFollowingTeacher
        );
        const myIndex = Math.max(
          0,
          followers.findIndex((u) => u.id === selfIdRef.current)
        );
        targetPoint = computeFollowTarget(
          teacherLivePos.x,
          teacherLivePos.y,
          teacherLivePos.facing,
          myIndex,
          Math.max(1, followers.length)
        );
      }

      const isFemmeSoul = isFemmeSoulCharacter(selfAvatarIdRef.current);
      const activeDrunkLevel = isFemmeSoul ? femmeSoulStateRef.current.drunkLevel : 0;

      const { next, arrivedAtTarget } = stepChibiMotion(
        selfPosRef.current,
        keysRef.current,
        targetPoint,
        dt,
        undefined,
        INFO_CENTER_OBSTACLES,
        activeDrunkLevel >= 3
          ? { level: activeDrunkLevel, elapsedSeconds: now / 1000 }
          : undefined
      );

      if (arrivedAtTarget && walkTargetRef.current) {
        walkTargetRef.current = null;
        setWalkTarget(null);
      }
      if (arrivedAtTarget && autoDrunkWanderTargetRef.current) {
        autoDrunkWanderTargetRef.current = null;
      }

      // Advance Femme Soul's drinking -> tipsy -> drunk stagger state machine when active in workspace
      if (isFemmeSoul && entryPhaseRef.current === 'ready') {
        const isAutoWandering = Boolean(autoDrunkWanderTargetRef.current);
        const isMovingManually = next.isMoving && !isAutoWandering;
        const prevFs = femmeSoulStateRef.current;
        const { next: nextFs, shouldStartWander } = advanceFemmeSoulDrunkState(prevFs, dt, {
          isMovingManually,
          isAutoWandering,
          manualPoseLocked: isManualIdleLockRef.current && prevFs.drunkLevel < 3,
        });
        femmeSoulStateRef.current = nextFs;

        if (shouldStartWander && !walkTargetRef.current && !hasManualKeys) {
          autoDrunkWanderTargetRef.current = pickDrunkWanderTarget(
            next.x,
            next.y,
            nextFs.wanderStepIndex,
            INFO_CENTER_OBSTACLES
          );
        }

        if (
          nextFs.drunkLevel !== prevFs.drunkLevel ||
          nextFs.recommendedIdle !== prevFs.recommendedIdle
        ) {
          setSelfIdleVariant(nextFs.recommendedIdle);
          setUsers((prev) =>
            prev.map((u) =>
              u.id === selfIdRef.current
                ? {
                    ...u,
                    idleVariant: nextFs.recommendedIdle,
                    drunkLevel: nextFs.drunkLevel,
                    isAutoIdle: nextFs.drunkLevel === 0,
                  }
                : u
            )
          );
          socketRef.current?.emit('avatar:update', {
            idleVariant: nextFs.recommendedIdle,
            drunkLevel: nextFs.drunkLevel,
            isAutoIdle: nextFs.drunkLevel === 0,
          });
        }
      }

      const prevPos = selfPosRef.current;
      const moved =
        Math.abs(next.x - prevPos.x) > 0.25 ||
        Math.abs(next.y - prevPos.y) > 0.25 ||
        next.isMoving !== prevPos.isMoving ||
        next.facing !== prevPos.facing;

      if (moved) {
        const startedMoving = next.isMoving && !prevPos.isMoving;
        const stoppedMoving = !next.isMoving && prevPos.isMoving;
        const keepDrunkPose = isFemmeSoul && femmeSoulStateRef.current.drunkLevel >= 3;

        if (startedMoving && isManualIdleLockRef.current && !keepDrunkPose) {
          isManualIdleLockRef.current = false;
          setSelfIdleVariant('calmBreathe');
          setUsers((prev) =>
            prev.map((u) =>
              u.id === selfIdRef.current
                ? { ...u, idleVariant: 'calmBreathe' as const, isAutoIdle: true }
                : u
            )
          );
          socketRef.current?.emit('avatar:update', {
            idleVariant: 'calmBreathe' as const,
            isAutoIdle: true,
          });
        }

        // Update GPU-composited transform + 2.5D Y-sorting + X:Y HUD directly (ZERO React re-renders!)
        selfPosRef.current = next;
        spatialStore.setSelfTransform(
          selfIdRef.current,
          next.x,
          next.y,
          next.facing,
          next.isMoving
        );

        // Report discrete movement actions to the Server Coordinate Processor so other clients
        // replay the walking motion locally at 60fps with minimal network traffic and zero lag.
        const rawKx = (keysRef.current.right ? 1 : 0) - (keysRef.current.left ? 1 : 0);
        const rawKy = (keysRef.current.down ? 1 : 0) - (keysRef.current.up ? 1 : 0);
        const facingCode: 'L' | 'R' = next.facing === 'left' ? 'L' : 'R';

        if (stoppedMoving) {
          lastSteerEmitRef.current = { vx: 0, vy: 0, at: now };
          lastAutoWalkEmitRef.current = { tx: NaN, ty: NaN, at: now };
          emitMoveAction({
            kind: 'stop',
            x: next.x,
            y: next.y,
            f: facingCode,
          });
        } else if (rawKx !== 0 || rawKy !== 0) {
          const prevSteer = lastSteerEmitRef.current;
          const dirChanged = prevSteer.vx !== rawKx || prevSteer.vy !== rawKy;
          const heartbeatDue = now - prevSteer.at >= 260;
          if (dirChanged || heartbeatDue) {
            lastSteerEmitRef.current = { vx: rawKx, vy: rawKy, at: now };
            lastAutoWalkEmitRef.current = { tx: NaN, ty: NaN, at: now };
            emitMoveAction({
              kind: 'steer',
              x: next.x,
              y: next.y,
              vx: rawKx,
              vy: rawKy,
              f: facingCode,
            });
          }
        } else if (targetPoint && next.isMoving) {
          // Click-to-walk / follow-teacher / auto-wander: send walkTo only when destination shifts
          const prevAuto = lastAutoWalkEmitRef.current;
          const targetMoved =
            !Number.isFinite(prevAuto.tx) ||
            Math.hypot(targetPoint.x - prevAuto.tx, targetPoint.y - prevAuto.ty) > 18;
          if (targetMoved) {
            lastAutoWalkEmitRef.current = { tx: targetPoint.x, ty: targetPoint.y, at: now };
            lastSteerEmitRef.current = { vx: 0, vy: 0, at: now };
            emitMoveAction({
              kind: 'walkTo',
              x: targetPoint.x,
              y: targetPoint.y,
              f: facingCode,
            });
          }
        }
      }

      // Smooth 60fps local action playback for all remote players & follow-teacher SVG tethers (0 React re-renders)
      spatialStore.tickRemoteActors(dt, selfIdRef.current, teacher?.id ?? null);

      // Target Camera Follow (Default ON): smoothly trails behind the walking character so
      // WASD / Arrow movement visibly walks the character across the board while camera follows smoothly.
      if (isCameraFollowSelfRef.current) {
        cameraTargetRef.current = computeTargetFollowCamera(
          cameraTargetRef.current,
          selfPosRef.current.x,
          selfPosRef.current.y,
          true
        );
      }

      const curCam = cameraRef.current;
      const tgtCam = cameraTargetRef.current;
      const camDiff =
        Math.abs(curCam.x - tgtCam.x) +
        Math.abs(curCam.y - tgtCam.y) +
        Math.abs(curCam.zoom - tgtCam.zoom) * 100;

      if (camDiff > 0.15) {
        const followResponsiveness = isCameraFollowSelfRef.current ? 6.4 : 10;
        const stepped = stepCameraToward(curCam, tgtCam, dt, followResponsiveness);
        cameraRef.current = stepped;
        wasCameraMovingRef.current = true;
        // Apply GPU transform directly with ZERO React re-renders per frame!
        spatialStore.setCameraTransform(
          stepped,
          stageSizeRef.current.width,
          stageSizeRef.current.height
        );

        // Only notify React when zoom % changes (BottomControlDock readout) or boundary glitch crosses threshold
        const nextZoomPct = Math.round(stepped.zoom * 100);
        const glitchNow = computeBoundaryGlitchIntensity(
          stepped.x,
          stepped.y,
          WORLD_WIDTH,
          WORLD_HEIGHT
        );
        const glitchChanged =
          (glitchNow > 0.04) !== (lastBoundaryGlitchRef.current > 0.04) ||
          (glitchNow > 0.04 && Math.abs(glitchNow - lastBoundaryGlitchRef.current) > 0.06);

        if (nextZoomPct !== lastSyncedZoomPctRef.current || glitchChanged) {
          lastSyncedZoomPctRef.current = nextZoomPct;
          lastBoundaryGlitchRef.current = glitchNow;
          setCamera(stepped);
        }
      } else if (wasCameraMovingRef.current) {
        wasCameraMovingRef.current = false;
        const settled = tgtCam;
        cameraRef.current = settled;
        spatialStore.setCameraTransform(
          settled,
          stageSizeRef.current.width,
          stageSizeRef.current.height
        );
        lastSyncedZoomPctRef.current = Math.round(settled.zoom * 100);
        lastBoundaryGlitchRef.current = computeBoundaryGlitchIntensity(
          settled.x,
          settled.y,
          WORLD_WIDTH,
          WORLD_HEIGHT
        );
        setCamera(settled);
      }

      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, [emitMoveAction, inWorkspace, spatialStore]);

  // Quiet ambient idle cadence: 50% gentle sway, 30% scratch head, 20% hands on hips (no auto emote badges).
  // Paused for Femme Soul (who uses her dedicated drinking/drunk progression) and manual/reaction locks.
  useEffect(() => {
    if (!inWorkspace) return;
    const intervalId = window.setInterval(() => {
      if (
        selfPosRef.current.isMoving ||
        isManualIdleLockRef.current ||
        isFemmeSoulCharacter(selfAvatarIdRef.current)
      ) {
        return;
      }
      const next = pickWeightedAmbientIdle(Math.random());
      setSelfIdleVariant(next);
      setUsers((prev) =>
        prev.map((u) =>
          u.id === selfIdRef.current ? { ...u, idleVariant: next, isAutoIdle: true } : u
        )
      );
      socketRef.current?.emit('avatar:update', { idleVariant: next, isAutoIdle: true });
    }, 5500);

    return () => window.clearInterval(intervalId);
  }, [inWorkspace]);

  const handleSelectIdle = useCallback((variant: IdleAnimationKind) => {
    if (reactionResetTimerRef.current) {
      window.clearTimeout(reactionResetTimerRef.current);
      reactionResetTimerRef.current = null;
    }
    const isFemmeSoul = isFemmeSoulCharacter(selfAvatarIdRef.current);
    const nextDrunkLevel = isFemmeSoul ? getDrunkLevelForIdleVariant(variant) : 0;

    if (isFemmeSoul) {
      femmeSoulStateRef.current = {
        ...femmeSoulStateRef.current,
        idleSeconds:
          nextDrunkLevel === 3 ? 15 : nextDrunkLevel === 2 ? 10 : nextDrunkLevel === 1 ? 5 : 0,
        drunkLevel: nextDrunkLevel,
        isDrunk: nextDrunkLevel >= 3,
        recommendedIdle: variant,
        autoWanderTimer: nextDrunkLevel >= 3 ? 2.4 : 0,
      };
      if (nextDrunkLevel < 3) {
        autoDrunkWanderTargetRef.current = null;
      }
    }

    isManualIdleLockRef.current = variant !== 'calmBreathe';
    setSelfIdleVariant(variant);
    setUsers((prev) =>
      prev.map((u) =>
        u.id === selfIdRef.current
          ? { ...u, idleVariant: variant, isAutoIdle: false, drunkLevel: nextDrunkLevel }
          : u
      )
    );
    socketRef.current?.emit('avatar:update', {
      idleVariant: variant,
      isAutoIdle: false,
      drunkLevel: nextDrunkLevel,
    });
  }, []);

  const handleCycleIdle = useCallback(() => {
    if (reactionResetTimerRef.current) {
      window.clearTimeout(reactionResetTimerRef.current);
      reactionResetTimerRef.current = null;
    }
    const next = cycleNextIdleVariant(selfIdleVariant, selfAvatarIdRef.current);
    handleSelectIdle(next);
  }, [handleSelectIdle, selfIdleVariant]);

  // Per-Author Synchronous History Helper: ONLY tracks & restores elements owned by the current user!
  const pushUndoSnapshot = useCallback(() => {
    const mySlice = extractAuthorBoardSlice(boardStateRef.current, selfIdRef.current);
    undoStackRef.current = [...undoStackRef.current.slice(-39), mySlice];
    redoStackRef.current = [];
    setUndoCount(undoStackRef.current.length);
    setRedoCount(0);
  }, []);

  const handleUndo = useCallback(() => {
    if (undoStackRef.current.length === 0) return;
    const myId = selfIdRef.current;
    const lastSlice = undoStackRef.current[undoStackRef.current.length - 1];
    undoStackRef.current = undoStackRef.current.slice(0, -1);
    const curMySlice = extractAuthorBoardSlice(boardStateRef.current, myId);
    redoStackRef.current = [...redoStackRef.current.slice(-39), curMySlice];

    const merged = mergeAuthorBoardSlice(boardStateRef.current, myId, lastSlice);
    boardStateRef.current = merged;
    setStrokes(merged.strokes);
    setTexts(merged.texts);
    setImages(merged.images);
    setShapes(merged.shapes);
    setBarriers(merged.barriers ?? []);
    setUndoCount(undoStackRef.current.length);
    setRedoCount(redoStackRef.current.length);
    socketRef.current?.emit('board:sync-author', lastSlice);
  }, []);

  const handleRedo = useCallback(() => {
    if (redoStackRef.current.length === 0) return;
    const myId = selfIdRef.current;
    const nextSlice = redoStackRef.current[redoStackRef.current.length - 1];
    redoStackRef.current = redoStackRef.current.slice(0, -1);
    const curMySlice = extractAuthorBoardSlice(boardStateRef.current, myId);
    undoStackRef.current = [...undoStackRef.current.slice(-39), curMySlice];

    const merged = mergeAuthorBoardSlice(boardStateRef.current, myId, nextSlice);
    boardStateRef.current = merged;
    setStrokes(merged.strokes);
    setTexts(merged.texts);
    setImages(merged.images);
    setShapes(merged.shapes);
    setBarriers(merged.barriers ?? []);
    setUndoCount(undoStackRef.current.length);
    setRedoCount(redoStackRef.current.length);
    socketRef.current?.emit('board:sync-author', nextSlice);
  }, []);

  handleUndoRef.current = handleUndo;
  handleRedoRef.current = handleRedo;

  // Board Mutations (strict per-author ownership lock + 5000x5000 bounds)
  const handleCommitStroke = useCallback(
    (stroke: StrokeItem) => {
      pushUndoSnapshot();
      const ownedStroke: StrokeItem = {
        ...stroke,
        authorId: selfIdRef.current,
        authorName: stroke.authorName || selfProfileRef.current.name,
      };
      const nextStrokes = [...boardStateRef.current.strokes, ownedStroke];
      boardStateRef.current = { ...boardStateRef.current, strokes: nextStrokes };
      setStrokes(nextStrokes);
      socketRef.current?.emit('stroke:add', ownedStroke);
    },
    [pushUndoSnapshot]
  );

  const handleDeleteStroke = useCallback(
    (strokeId: string) => {
      const target = boardStateRef.current.strokes.find((s) => s.id === strokeId);
      if (target && !canUserDeleteElement(target.authorId, selfIdRef.current)) {
        showToast('Nét vẽ này đã được khóa — không thể xóa nét vẽ của người khác.');
        return;
      }
      pushUndoSnapshot();
      const nextStrokes = boardStateRef.current.strokes.filter((s) => s.id !== strokeId);
      boardStateRef.current = { ...boardStateRef.current, strokes: nextStrokes };
      setStrokes(nextStrokes);
      socketRef.current?.emit('stroke:delete', strokeId);
    },
    [pushUndoSnapshot, showToast]
  );

  const handleMoveStroke = useCallback((strokeId: string, dx: number, dy: number) => {
    const target = boardStateRef.current.strokes.find((s) => s.id === strokeId);
    if (!target) return;
    const onlineIds = usersRef.current.map((u) => u.id);
    if (!canUserMoveStroke(target.authorId, selfIdRef.current, onlineIds)) return;
    const movedStroke: StrokeItem = {
      ...target,
      points: target.points.map((pt) => ({
        ...pt,
        x: Math.max(0, Math.min(WORLD_WIDTH, pt.x + dx)),
        y: Math.max(0, Math.min(WORLD_HEIGHT, pt.y + dy)),
      })),
    };
    const nextStrokes = boardStateRef.current.strokes.map((s) =>
      s.id === strokeId ? movedStroke : s
    );
    boardStateRef.current = { ...boardStateRef.current, strokes: nextStrokes };
    setStrokes(nextStrokes);
    socketRef.current?.emit('stroke:add', movedStroke);
  }, []);

  const handleUpsertText = useCallback(
    (item: TextItem) => {
      const existing = boardStateRef.current.texts.find((t) => t.id === item.id);
      if (existing && !canUserDeleteElement(existing.authorId, selfIdRef.current)) {
        showToast('Khung chữ này đã được khóa bởi người tạo.');
        return;
      }
      const isNew = !existing;
      if (isNew) {
        pushUndoSnapshot();
      }
      const clampedPos = clampRectToWorld(
        item.x,
        item.y,
        Math.max(120, item.width),
        80,
        WORLD_WIDTH,
        WORLD_HEIGHT,
        120
      );
      const ownedItem: TextItem = {
        ...item,
        x: clampedPos.x,
        y: clampedPos.y,
        width: clampedPos.width,
        authorId: existing?.authorId ?? selfIdRef.current,
        authorName: existing?.authorName || item.authorName || selfProfileRef.current.name,
      };
      const nextTexts = isNew
        ? [...boardStateRef.current.texts, ownedItem]
        : boardStateRef.current.texts.map((t) => (t.id === ownedItem.id ? ownedItem : t));
      boardStateRef.current = { ...boardStateRef.current, texts: nextTexts };
      setTexts(nextTexts);
      socketRef.current?.emit('text:upsert', ownedItem);
    },
    [pushUndoSnapshot, showToast]
  );

  const handleDeleteText = useCallback(
    (id: string) => {
      const target = boardStateRef.current.texts.find((t) => t.id === id);
      if (target && !canUserDeleteElement(target.authorId, selfIdRef.current)) {
        showToast('Bạn chỉ có thể xóa phần tử do chính mình tạo.');
        return;
      }
      pushUndoSnapshot();
      const nextTexts = boardStateRef.current.texts.filter((t) => t.id !== id);
      boardStateRef.current = { ...boardStateRef.current, texts: nextTexts };
      setTexts(nextTexts);
      setSelectedObjectRef((prev) => (prev?.kind === 'text' && prev.id === id ? null : prev));
      socketRef.current?.emit('text:delete', id);
    },
    [pushUndoSnapshot, showToast]
  );

  const handleUpsertImage = useCallback(
    (item: BoardImageItem) => {
      const existing = boardStateRef.current.images.find((im) => im.id === item.id);
      const onlineIds = usersRef.current.map((u) => u.id);
      if (existing && !canUserManageImageLayer(existing.authorId, selfIdRef.current, onlineIds)) {
        showToast('Hình ảnh này đang được khóa bởi người tạo đang online.');
        return;
      }
      const isNew = !existing;
      if (isNew) {
        pushUndoSnapshot();
      }
      const clamped = clampRectToWorld(
        item.x,
        item.y,
        item.width,
        item.height,
        WORLD_WIDTH,
        WORLD_HEIGHT,
        80
      );
      const ownedItem: BoardImageItem = {
        ...item,
        x: clamped.x,
        y: clamped.y,
        width: clamped.width,
        height: clamped.height,
        authorId: existing?.authorId ?? selfIdRef.current,
        authorName: existing?.authorName || item.authorName || selfProfileRef.current.name,
      };
      const nextImages = isNew
        ? [...boardStateRef.current.images, ownedItem]
        : boardStateRef.current.images.map((im) => (im.id === ownedItem.id ? ownedItem : im));
      boardStateRef.current = { ...boardStateRef.current, images: nextImages };
      setImages(nextImages);
      socketRef.current?.emit('image:upsert', ownedItem);
    },
    [pushUndoSnapshot, showToast]
  );

  const handleDeleteImage = useCallback(
    (id: string) => {
      const target = boardStateRef.current.images.find((im) => im.id === id);
      if (target && !canUserDeleteElement(target.authorId, selfIdRef.current)) {
        showToast('Bạn chỉ có thể xóa hình ảnh do chính mình thêm.');
        return;
      }
      pushUndoSnapshot();
      const nextImages = boardStateRef.current.images.filter((im) => im.id !== id);
      boardStateRef.current = { ...boardStateRef.current, images: nextImages };
      setImages(nextImages);
      setSelectedObjectRef((prev) => (prev?.kind === 'image' && prev.id === id ? null : prev));
      socketRef.current?.emit('image:delete', id);
    },
    [pushUndoSnapshot, showToast]
  );

  const handleUpsertShape = useCallback(
    (item: ShapeItem) => {
      const existing = boardStateRef.current.shapes.find((sh) => sh.id === item.id);
      if (existing && !canUserDeleteElement(existing.authorId, selfIdRef.current)) {
        showToast('Hình dạng này đã được khóa bởi người tạo.');
        return;
      }
      const isNew = !existing;
      if (isNew) {
        pushUndoSnapshot();
      }
      const isLineOrArrow = item.kind === 'line' || item.kind === 'arrow';
      const clamped = isLineOrArrow
        ? {
            x: Math.max(0, Math.min(WORLD_WIDTH, item.x)),
            y: Math.max(0, Math.min(WORLD_HEIGHT, item.y)),
            width: item.width,
            height: item.height,
          }
        : clampRectToWorld(item.x, item.y, item.width, item.height, WORLD_WIDTH, WORLD_HEIGHT, 24);
      const ownedItem: ShapeItem = {
        ...item,
        x: clamped.x,
        y: clamped.y,
        width: clamped.width,
        height: clamped.height,
        authorId: existing?.authorId ?? selfIdRef.current,
        authorName: existing?.authorName || item.authorName || selfProfileRef.current.name,
      };
      const nextShapes = isNew
        ? [...boardStateRef.current.shapes, ownedItem]
        : boardStateRef.current.shapes.map((sh) => (sh.id === ownedItem.id ? ownedItem : sh));
      boardStateRef.current = { ...boardStateRef.current, shapes: nextShapes };
      setShapes(nextShapes);
      socketRef.current?.emit('shape:upsert', ownedItem);
    },
    [pushUndoSnapshot, showToast]
  );

  const handleDeleteShape = useCallback(
    (id: string) => {
      const target = boardStateRef.current.shapes.find((sh) => sh.id === id);
      if (target && !canUserDeleteElement(target.authorId, selfIdRef.current)) {
        showToast('Bạn chỉ có thể xóa hình dạng do chính mình vẽ.');
        return;
      }
      pushUndoSnapshot();
      const nextShapes = boardStateRef.current.shapes.filter((sh) => sh.id !== id);
      boardStateRef.current = { ...boardStateRef.current, shapes: nextShapes };
      setShapes(nextShapes);
      setSelectedObjectRef((prev) => (prev?.kind === 'shape' && prev.id === id ? null : prev));
      socketRef.current?.emit('shape:delete', id);
    },
    [pushUndoSnapshot, showToast]
  );

  const handleUpsertBarrier = useCallback(
    (item: BarrierZoneItem) => {
      const existing = (boardStateRef.current.barriers ?? []).find((b) => b.id === item.id);
      if (existing && !canUserDeleteElement(existing.authorId, selfIdRef.current)) {
        showToast('Vùng kết giới này đã được khóa bởi người tạo.');
        return;
      }
      const isNew = !existing;
      if (isNew) {
        pushUndoSnapshot();
      }
      const clamped = clampRectToWorld(item.x, item.y, item.width, item.height, WORLD_WIDTH, WORLD_HEIGHT, 80);
      const ownedItem: BarrierZoneItem = {
        ...item,
        ...clamped,
        authorId: existing?.authorId ?? selfIdRef.current,
        authorName: existing?.authorName || item.authorName || selfProfileRef.current.name,
      };
      const curBarriers = boardStateRef.current.barriers ?? [];
      const nextBarriers = isNew
        ? [...curBarriers, ownedItem]
        : curBarriers.map((b) => (b.id === ownedItem.id ? ownedItem : b));
      boardStateRef.current = { ...boardStateRef.current, barriers: nextBarriers };
      setBarriers(nextBarriers);
      socketRef.current?.emit('barrier:upsert', ownedItem);
    },
    [pushUndoSnapshot, showToast]
  );

  const handleDeleteBarrier = useCallback(
    (id: string) => {
      const curBarriers = boardStateRef.current.barriers ?? [];
      const target = curBarriers.find((b) => b.id === id);
      if (target && !canUserDeleteElement(target.authorId, selfIdRef.current)) {
        showToast('Bạn chỉ có thể xóa kết giới do chính mình tạo.');
        return;
      }
      pushUndoSnapshot();
      const nextBarriers = curBarriers.filter((b) => b.id !== id);
      boardStateRef.current = { ...boardStateRef.current, barriers: nextBarriers };
      setBarriers(nextBarriers);
      setSelectedObjectRef((prev) => (prev?.kind === 'barrier' && prev.id === id ? null : prev));
      socketRef.current?.emit('barrier:delete', id);
    },
    [pushUndoSnapshot, showToast]
  );

  const handleChangeObjectLayer = useCallback(
    (kind: 'text' | 'image' | 'shape', id: string, action: LayerAction) => {
      const cur = boardStateRef.current;
      const allZ = [
        ...cur.images.map((im) => im.zIndex ?? 13),
        ...cur.shapes.map((sh) => sh.zIndex ?? 15),
        ...cur.texts.map((t) => t.zIndex ?? 19),
      ];
      if (kind === 'text') {
        const target = cur.texts.find((t) => t.id === id);
        if (!target || !canUserDeleteElement(target.authorId, selfIdRef.current)) return;
        pushUndoSnapshot();
        const nextZ = computeLayerZIndex(allZ, target.zIndex ?? 19, action);
        handleUpsertText({ ...target, zIndex: nextZ });
      } else if (kind === 'image') {
        const target = cur.images.find((im) => im.id === id);
        const onlineIds = usersRef.current.map((u) => u.id);
        if (!target || !canUserManageImageLayer(target.authorId, selfIdRef.current, onlineIds)) return;
        pushUndoSnapshot();
        const nextZ = computeLayerZIndex(allZ, target.zIndex ?? 13, action);
        handleUpsertImage({ ...target, zIndex: nextZ });
      } else if (kind === 'shape') {
        const target = cur.shapes.find((sh) => sh.id === id);
        if (!target || !canUserDeleteElement(target.authorId, selfIdRef.current)) return;
        pushUndoSnapshot();
        const nextZ = computeLayerZIndex(allZ, target.zIndex ?? 15, action);
        handleUpsertShape({ ...target, zIndex: nextZ });
      }
    },
    [handleUpsertImage, handleUpsertShape, handleUpsertText, pushUndoSnapshot]
  );

  const handleDuplicateText = useCallback(
    (item: TextItem) => {
      const clamped = clampRectToWorld(
        item.x + 28,
        item.y + 28,
        Math.max(120, item.width),
        80,
        WORLD_WIDTH,
        WORLD_HEIGHT,
        120
      );
      const clone: TextItem = {
        ...item,
        id: `txt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        authorId: selfIdRef.current,
        authorName: selfProfileRef.current.name,
        x: clamped.x,
        y: clamped.y,
        width: clamped.width,
      };
      handleUpsertText(clone);
      setSelectedObjectRef({ kind: 'text', id: clone.id });
    },
    [handleUpsertText]
  );

  const handleInsertImageDataUrl = useCallback(
    (dataUrl: string, name: string) => {
      const img = new Image();
      img.onload = () => {
        const maxW = 480;
        const ratio = img.naturalHeight / Math.max(1, img.naturalWidth);
        const w = Math.min(maxW, Math.max(200, img.naturalWidth));
        const h = Math.round(w * ratio);
        const clamped = clampRectToWorld(
          Math.round(cameraRef.current.x - w / 2),
          Math.round(cameraRef.current.y - h / 2),
          w,
          h,
          WORLD_WIDTH,
          WORLD_HEIGHT,
          120
        );
        const item: BoardImageItem = {
          id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          authorId: selfIdRef.current,
          authorName: selfProfileRef.current.name,
          x: clamped.x,
          y: clamped.y,
          width: clamped.width,
          height: clamped.height,
          src: dataUrl,
          name,
          opacity: 1,
          zIndex: 13,
          borderEnabled: false,
          shadowEnabled: false,
          borderRadius: 0,
        };
        handleUpsertImage(item);
        setSelectedObjectRef({ kind: 'image', id: item.id });
        setTool('select');
      };
      img.src = dataUrl;
    },
    [handleUpsertImage]
  );

  const handleImportLocalImage = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          handleInsertImageDataUrl(reader.result, file.name);
        }
      };
      reader.readAsDataURL(file);
    },
    [handleInsertImageDataUrl]
  );

  const handleConfirmClearBoard = useCallback(() => {
    pushUndoSnapshot();
    const myId = selfIdRef.current;
    const nextStrokes = filterDeletableByAuthor(boardStateRef.current.strokes, myId);
    const nextTexts = filterDeletableByAuthor(boardStateRef.current.texts, myId);
    const nextImages = filterDeletableByAuthor(boardStateRef.current.images, myId);
    const nextShapes = filterDeletableByAuthor(boardStateRef.current.shapes, myId);
    const nextBarriers = filterDeletableByAuthor(boardStateRef.current.barriers ?? [], myId);
    boardStateRef.current = {
      strokes: nextStrokes,
      texts: nextTexts,
      images: nextImages,
      shapes: nextShapes,
      barriers: nextBarriers,
    };
    setStrokes(nextStrokes);
    setTexts(nextTexts);
    setImages(nextImages);
    setShapes(nextShapes);
    setBarriers(nextBarriers);
    socketRef.current?.emit('board:clear');
    setShowClearConfirm(false);
    showToast('Đã xóa các phần tử do bạn vẽ trên bảng.');
  }, [pushUndoSnapshot, showToast]);

  // Camera Handlers (strictly locked to flat 2D pan + zoom within 5000x5000 world; GPU-accelerated)
  // Right-click / Hand panning ALWAYS moves the camera freely and automatically unlocks Target Follow.
  const handleCameraChange = useCallback(
    (patch: Partial<CameraState>, immediate = false) => {
      const isManualPan = patch.x !== undefined || patch.y !== undefined;
      if (isManualPan && isCameraFollowSelfRef.current) {
        isCameraFollowSelfRef.current = false;
        setIsCameraFollowSelf(false);
      }

      const base =
        !isManualPan && isCameraFollowSelfRef.current
          ? computeTargetFollowCamera(
              cameraTargetRef.current,
              selfPosRef.current.x,
              selfPosRef.current.y,
              true
            )
          : cameraTargetRef.current;

      const next = clampCameraState({
        ...base,
        ...patch,
        pitch: 0,
        yaw: 0,
        preset: 'flat',
      });
      cameraTargetRef.current = next;

      if (immediate) {
        cameraRef.current = next;
        spatialStore.setCameraTransform(
          next,
          stageSizeRef.current.width,
          stageSizeRef.current.height
        );
        const nextZoomPct = Math.round(next.zoom * 100);
        const glitchNow = computeBoundaryGlitchIntensity(
          next.x,
          next.y,
          WORLD_WIDTH,
          WORLD_HEIGHT
        );
        const glitchChanged =
          (glitchNow > 0.04) !== (lastBoundaryGlitchRef.current > 0.04) ||
          (glitchNow > 0.04 && Math.abs(glitchNow - lastBoundaryGlitchRef.current) > 0.06);
        if (nextZoomPct !== lastSyncedZoomPctRef.current || glitchChanged) {
          lastSyncedZoomPctRef.current = nextZoomPct;
          lastBoundaryGlitchRef.current = glitchNow;
          setCamera(next);
        }
      }
    },
    [spatialStore]
  );

  const handleToggleCameraFollowSelf = useCallback(() => {
    setIsCameraFollowSelf((prev) => {
      const next = !prev;
      isCameraFollowSelfRef.current = next;
      if (next) {
        cameraTargetRef.current = computeTargetFollowCamera(
          cameraRef.current,
          selfPosRef.current.x,
          selfPosRef.current.y,
          true
        );
        wasCameraMovingRef.current = true;
      } else {
        const frozen = cameraRef.current;
        cameraTargetRef.current = frozen;
        setCamera(frozen);
      }
      return next;
    });
  }, []);

  // Chibi Actions
  const handleApplyAvatar = useCallback(
    (data: { avatarId: string; name: string; role: UserRole }) => {
      selfProfileRef.current = data;
      setSelfProfile(data);
      saveProfileToStorage(data);
      femmeSoulStateRef.current = createInitialFemmeSoulState();
      autoDrunkWanderTargetRef.current = null;
      isManualIdleLockRef.current = false;
      setSelfIdleVariant('calmBreathe');
      const nextFollow = data.role === 'teacher' ? false : isFollowingRef.current;
      setIsFollowingTeacher(nextFollow);
      setUsers((prev) =>
        prev.map((u) =>
          u.id === selfIdRef.current
            ? {
                ...u,
                avatarId: data.avatarId,
                name: data.name,
                role: data.role,
                isFollowingTeacher: nextFollow,
                idleVariant: 'calmBreathe',
                drunkLevel: 0,
                isAutoIdle: true,
              }
            : u
        )
      );
      socketRef.current?.emit('avatar:update', {
        avatarId: data.avatarId,
        name: data.name,
        role: data.role,
        isFollowingTeacher: nextFollow,
        idleVariant: 'calmBreathe',
        drunkLevel: 0,
        isAutoIdle: true,
      });
      if (vpsUserRef.current) {
        vpsUpdateProfile({
          displayName: data.name,
          avatarId: data.avatarId,
        })
          .then((updated) => setVpsUser(updated))
          .catch(() => {});
      }
    },
    []
  );

  const handleToggleTargetUser = useCallback(
    (userId: string) => {
      setTargetedUserId((curr) => {
        const next = curr === userId ? null : userId;
        socketRef.current?.emit('teacher:target', { userId: next });
        const targetUser = usersRef.current.find((u) => u.id === userId);
        if (next && targetUser) {
          showToast(`Đã chỉ định Target nhân vật ${targetUser.name}.`);
        } else {
          showToast('Đã bỏ chỉ định Target.');
        }
        return next;
      });
      setSelectedActorId(null);
    },
    [showToast]
  );

  // Targeted Summon (30s cooldown): casts 6-pointed star magic circle and notifies ONLY the selected user
  const handleCastSummonTarget = useCallback(
    (targetUserId: string) => {
      const now = Date.now();
      if (now < summonCooldownUntil) {
        const sec = Math.max(1, Math.ceil((summonCooldownUntil - now) / 1000));
        showToast(t(`Triệu hồi đang hồi chiêu (${sec}s).`, `Summon is on cooldown (${sec}s).`));
        return;
      }
      const targetUser = usersRef.current.find((u) => u.id === targetUserId);
      setSummonCooldownUntil(now + 30_000);
      triggerMagicCircleFx(selfIdRef.current);
      socketRef.current?.emit('magic:summon-cast', {
        targetUserId,
        x: selfPosRef.current.x,
        y: selfPosRef.current.y,
        facing: selfPosRef.current.facing,
        summonerName: selfProfileRef.current.name,
      });
      showToast(
        t(
          `Đang niệm vòng tròn phép thuật triệu hồi ${targetUser?.name ?? 'thành viên'}...`,
          `Casting summon spell for ${targetUser?.name ?? 'member'}...`
        )
      );
    },
    [showToast, summonCooldownUntil, t, triggerMagicCircleFx]
  );

  // Instant Teleport to a chosen participant (10s cooldown)
  const handleCastTeleportTo = useCallback(
    (targetUserId: string) => {
      const now = Date.now();
      if (now < teleportCooldownUntil) {
        const sec = Math.max(1, Math.ceil((teleportCooldownUntil - now) / 1000));
        showToast(t(`Dịch chuyển đang hồi chiêu (${sec}s).`, `Teleport is on cooldown (${sec}s).`));
        return;
      }
      const targetUser = usersRef.current.find((u) => u.id === targetUserId);
      if (!targetUser) return;
      setTeleportCooldownUntil(now + 10_000);
      triggerMagicCircleFx(selfIdRef.current);

      if (socketRef.current?.connected) {
        socketRef.current.emit('magic:teleport-to', { targetUserId });
      } else {
        const liveTarget = spatialStore.getActorPosition(targetUserId) ?? targetUser;
        const dest = computeFollowTarget(liveTarget.x, liveTarget.y, liveTarget.facing, 0, 1);
        const nextFacing = liveTarget.x >= dest.x ? 'right' : 'left';
        selfPosRef.current = { ...selfPosRef.current, x: dest.x, y: dest.y, facing: nextFacing, isMoving: false };
        spatialStore.setSelfTransform(selfIdRef.current, dest.x, dest.y, nextFacing, false);
        triggerTeleportFx([selfIdRef.current]);
        cameraTargetRef.current = { ...cameraTargetRef.current, x: dest.x, y: dest.y };
        showToast(
          t(
            `Đã dịch chuyển tới vị trí của ${targetUser.name}.`,
            `Teleported to ${targetUser.name}.`
          )
        );
      }
    },
    [showToast, spatialStore, t, teleportCooldownUntil, triggerMagicCircleFx, triggerTeleportFx]
  );

  // Stage 2: Invited member clicks Yes -> teleports into formation around summoner
  const handleAcceptSummon = useCallback(() => {
    if (!pendingSummon) return;
    const others = usersRef.current.filter((u) => u.id !== pendingSummon.summonerId);
    const myIdx = Math.max(
      0,
      others.findIndex((u) => u.id === selfIdRef.current)
    );
    const dest = computeFollowTarget(
      pendingSummon.x,
      pendingSummon.y,
      pendingSummon.facing ?? 'right',
      myIdx,
      Math.max(1, others.length)
    );
    const nextFacing = pendingSummon.x >= dest.x ? 'right' : 'left';
    walkTargetRef.current = null;
    setWalkTarget(null);
    selfPosRef.current = {
      ...selfPosRef.current,
      x: dest.x,
      y: dest.y,
      facing: nextFacing,
      isMoving: false,
    };
    spatialStore.setSelfTransform(selfIdRef.current, dest.x, dest.y, nextFacing, false);
    setUsers((prev) =>
      prev.map((u) =>
        u.id === selfIdRef.current
          ? { ...u, x: dest.x, y: dest.y, facing: nextFacing, isMoving: false }
          : u
      )
    );
    triggerTeleportFx([selfIdRef.current]);
    emitMoveAction({
      kind: 'teleport',
      x: dest.x,
      y: dest.y,
      f: nextFacing === 'left' ? 'L' : 'R',
    });
    socketRef.current?.emit('teacher:summon-accept', {
      summonerId: pendingSummon.summonerId,
      x: dest.x,
      y: dest.y,
      facing: nextFacing,
    });
    cameraTargetRef.current = {
      ...cameraTargetRef.current,
      x: pendingSummon.x,
      y: pendingSummon.y,
    };
    setPendingSummon(null);
    showToast(`Bạn đã dịch chuyển tới vị trí của ${pendingSummon.summonerName}.`);
  }, [pendingSummon, showToast, spatialStore, triggerTeleportFx]);

  const handleDeclineSummon = useCallback(() => {
    setPendingSummon(null);
  }, []);

  const handleSendChatMessage = useCallback(
    (rawText: string) => {
      const cleaned = rawText.trim().slice(0, 260);
      if (!cleaned) return;
      const msg: ChatMessage = {
        id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId: selfIdRef.current,
        userName: selfProfileRef.current.name,
        avatarId: selfProfileRef.current.avatarId,
        text: cleaned,
        createdAt: Date.now(),
      };
      if (socketRef.current?.connected) {
        socketRef.current.emit('chat:send', { id: msg.id, text: cleaned });
      } else {
        setChatMessages((prev) => [...prev.slice(-99), msg]);
        showCharacterChatBubble(msg);
      }
    },
    [showCharacterChatBubble]
  );

  const handleWalkTo = useCallback(
    (x: number, y: number) => {
      setIsFollowingTeacher(false);
      const dest = { x, y, id: Date.now() };
      walkTargetRef.current = dest;
      setWalkTarget(dest);
      lastAutoWalkEmitRef.current = { tx: x, ty: y, at: performance.now() };
      lastSteerEmitRef.current = { vx: 0, vy: 0, at: performance.now() };
      const facingCode: 'L' | 'R' = x < selfPosRef.current.x ? 'L' : 'R';
      emitMoveAction({
        kind: 'walkTo',
        x,
        y,
        f: facingCode,
      });
    },
    [emitMoveAction]
  );

  const handleSendReaction = useCallback(
    (reactionId: string, label: string) => {
      const burst: ReactionBurst = {
        id: `rx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId: selfIdRef.current,
        userName: selfProfile.name,
        reactionId,
        label,
        x: selfPosRef.current.x,
        y: selfPosRef.current.y,
        createdAt: Date.now(),
      };
      setReactions((prev) => [...prev, burst]);
      socketRef.current?.emit('reaction:send', {
        id: burst.id,
        userName: burst.userName,
        reactionId: burst.reactionId,
        label: burst.label,
        x: burst.x,
        y: burst.y,
        createdAt: burst.createdAt,
      });
      window.setTimeout(() => {
        setReactions((prev) => prev.filter((r) => r.id !== burst.id));
      }, 2250);

      // Automatically play the matching anime pose linked to this reaction
      const reactionOption = REACTION_OPTIONS.find((r) => r.id === reactionId);
      if (reactionOption) {
        const linked = reactionOption.linkedIdle;
        if (reactionResetTimerRef.current) {
          window.clearTimeout(reactionResetTimerRef.current);
        }
        isManualIdleLockRef.current = true;
        setSelfIdleVariant(linked);
        setUsers((prev) =>
          prev.map((u) =>
            u.id === selfIdRef.current ? { ...u, idleVariant: linked, isAutoIdle: false } : u
          )
        );
        socketRef.current?.emit('avatar:update', { idleVariant: linked, isAutoIdle: false });

        reactionResetTimerRef.current = window.setTimeout(() => {
          reactionResetTimerRef.current = null;
          isManualIdleLockRef.current = false;
          setSelfIdleVariant('calmBreathe');
          setUsers((prev) =>
            prev.map((u) =>
              u.id === selfIdRef.current
                ? { ...u, idleVariant: 'calmBreathe', isAutoIdle: true }
                : u
            )
          );
          socketRef.current?.emit('avatar:update', {
            idleVariant: 'calmBreathe',
            isAutoIdle: true,
          });
        }, 3200);
      }
    },
    [selfProfile.name]
  );

  const handleCursorMove = useCallback((x: number, y: number) => {
    const now = performance.now();
    if (now - lastCursorEmitRef.current > 65) {
      lastCursorEmitRef.current = now;
      socketRef.current?.emit('cursor:move', {
        x: Math.round(x),
        y: Math.round(y),
      });
    }
  }, []);

  // Serialization & PNG Export
  const buildCurrentDocument = useCallback(
    () =>
      serializeBoardDocument({
        title: lessonTitle,
        strokes,
        texts,
        images,
        shapes,
        barriers,
      }),
    [barriers, images, lessonTitle, shapes, strokes, texts]
  );

  const handleLoadDocument = useCallback(
    (doc: BoardDocument, driveFileId: string | null) => {
      pushUndoSnapshot();
      const nextBarriers = doc.barriers ?? [];
      setLessonTitle(doc.title);
      setStrokes(doc.strokes);
      setTexts(doc.texts);
      setImages(doc.images);
      setShapes(doc.shapes);
      setBarriers(nextBarriers);
      setActiveDriveFileId(driveFileId);
      socketRef.current?.emit('board:replace', {
        title: doc.title,
        strokes: doc.strokes,
        texts: doc.texts,
        images: doc.images,
        shapes: doc.shapes,
        barriers: nextBarriers,
      });
    },
    [pushUndoSnapshot]
  );

  const handleExportPngSnapshot = useCallback(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1920;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FAFBFC';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const fit = computeFitCamera(strokes, texts, images, shapes, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.scale(fit.zoom, fit.zoom);
    ctx.translate(-fit.x, -fit.y);

    for (const sh of shapes) {
      if (sh.kind === 'sticky') {
        ctx.fillStyle = sh.color || '#FEF08A';
        ctx.fillRect(sh.x, sh.y, sh.width, sh.height);
        ctx.fillStyle = '#111827';
        ctx.font = '600 14px "DM Sans", sans-serif';
        ctx.fillText(sh.text || '', sh.x + 12, sh.y + 28, sh.width - 24);
      } else if (sh.kind === 'arrow' || sh.kind === 'line') {
        ctx.strokeStyle = sh.color || '#2563EB';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(sh.x, sh.y);
        ctx.lineTo(sh.x + sh.width, sh.y + sh.height);
        ctx.stroke();
        if (sh.kind === 'arrow') {
          const angle = Math.atan2(sh.height, sh.width);
          const headLen = 14;
          const ex = sh.x + sh.width;
          const ey = sh.y + sh.height;
          ctx.fillStyle = sh.color || '#2563EB';
          ctx.beginPath();
          ctx.moveTo(ex, ey);
          ctx.lineTo(ex - headLen * Math.cos(angle - Math.PI / 6), ey - headLen * Math.sin(angle - Math.PI / 6));
          ctx.lineTo(ex - headLen * Math.cos(angle + Math.PI / 6), ey - headLen * Math.sin(angle + Math.PI / 6));
          ctx.closePath();
          ctx.fill();
        }
      } else {
        ctx.strokeStyle = sh.color || '#2563EB';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        if (sh.kind === 'rect') {
          ctx.rect(sh.x, sh.y, sh.width, sh.height);
        } else if (sh.kind === 'circle') {
          ctx.ellipse(
            sh.x + sh.width / 2,
            sh.y + sh.height / 2,
            Math.abs(sh.width) / 2,
            Math.abs(sh.height) / 2,
            0,
            0,
            Math.PI * 2
          );
        } else if (sh.kind === 'triangle') {
          ctx.moveTo(sh.x + sh.width / 2, sh.y);
          ctx.lineTo(sh.x + sh.width, sh.y + sh.height);
          ctx.lineTo(sh.x, sh.y + sh.height);
          ctx.closePath();
        } else if (sh.kind === 'diamond') {
          ctx.moveTo(sh.x + sh.width / 2, sh.y);
          ctx.lineTo(sh.x + sh.width, sh.y + sh.height / 2);
          ctx.lineTo(sh.x + sh.width / 2, sh.y + sh.height);
          ctx.lineTo(sh.x, sh.y + sh.height / 2);
          ctx.closePath();
        } else if (sh.kind === 'hexagon') {
          ctx.moveTo(sh.x + sh.width * 0.25, sh.y);
          ctx.lineTo(sh.x + sh.width * 0.75, sh.y);
          ctx.lineTo(sh.x + sh.width, sh.y + sh.height / 2);
          ctx.lineTo(sh.x + sh.width * 0.75, sh.y + sh.height);
          ctx.lineTo(sh.x + sh.width * 0.25, sh.y + sh.height);
          ctx.lineTo(sh.x, sh.y + sh.height / 2);
          ctx.closePath();
        } else if (sh.kind === 'star') {
          const pts = [
            [0.5, 0.03], [0.63, 0.36], [0.98, 0.38], [0.71, 0.6], [0.8, 0.95],
            [0.5, 0.75], [0.2, 0.95], [0.29, 0.6], [0.02, 0.38], [0.37, 0.36],
          ];
          pts.forEach(([px, py], i) => {
            if (i === 0) ctx.moveTo(sh.x + sh.width * px, sh.y + sh.height * py);
            else ctx.lineTo(sh.x + sh.width * px, sh.y + sh.height * py);
          });
          ctx.closePath();
        }
        ctx.stroke();
      }
    }

    for (const s of strokes) {
      ctx.save();
      ctx.globalAlpha = s.opacity;
      const poly = buildPressureRibbon(s.points, s.baseWidth);
      if (poly.length > 2) {
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.moveTo(poly[0].x, poly[0].y);
        for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    for (const t of texts) {
      const fontOpt = resolveBoardTextFont(t.fontFamily);
      ctx.fillStyle = t.color;
      ctx.font = `${t.fontStyle === 'italic' ? 'italic ' : ''}${t.fontWeight} ${t.fontSize}px ${fontOpt.cssFamily}`;
      const lines = t.text.split('\n');
      lines.forEach((line, idx) => {
        ctx.fillText(line, t.x + 8, t.y + t.fontSize + idx * (t.fontSize * 1.3));
      });
    }

    ctx.restore();
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${lessonTitle.replace(/[\\/:*?"<>|]/g, '-')}.png`;
    a.click();
    showToast('Đã xuất hình ảnh bảng trắng PNG.');
  }, [images, lessonTitle, shapes, showToast, strokes, texts]);

  const isTeacherSelf = selfProfile.role === 'teacher';
  const isPrivateRoom = roomId.trim().toUpperCase() !== DEFAULT_PUBLIC_ROOM_ID;
  const canSelectHost =
    (!roomFirstUserId || roomFirstUserId === selfId) &&
    (!roomHostId || roomHostId === selfId);

  const selectedBoardObject = useMemo<SelectedBoardObject | null>(() => {
    if (!selectedObjectRef) return null;
    if (selectedObjectRef.kind === 'text') {
      const item = texts.find((t) => t.id === selectedObjectRef.id);
      if (!item || !canUserDeleteElement(item.authorId, selfId)) return null;
      return { kind: 'text', item };
    }
    if (selectedObjectRef.kind === 'image') {
      const item = images.find((im) => im.id === selectedObjectRef.id);
      if (!item || !canUserDeleteElement(item.authorId, selfId)) return null;
      return { kind: 'image', item };
    }
    if (selectedObjectRef.kind === 'barrier') {
      const item = barriers.find((b) => b.id === selectedObjectRef.id);
      if (!item || !canUserDeleteElement(item.authorId, selfId)) return null;
      return { kind: 'barrier', item };
    }
    const item = shapes.find((sh) => sh.id === selectedObjectRef.id);
    if (!item || !canUserDeleteElement(item.authorId, selfId)) return null;
    return { kind: 'shape', item };
  }, [barriers, images, selectedObjectRef, selfId, shapes, texts]);

  const isTopBarVisible =
    Boolean(selectedBoardObject) ||
    showSettingsBar ||
    tool === 'text' ||
    tool === 'rect' ||
    tool === 'arrow' ||
    tool === 'pen' ||
    tool === 'highlighter' ||
    tool === 'barrier';

  const isWorldBlurred = entryPhase !== 'ready';

  return (
    <div
      data-entry-phase={entryPhase}
      data-world-blurred={isWorldBlurred ? 'true' : 'false'}
      className="h-screen w-screen overflow-hidden flex flex-col bg-[#E5E9F0]"
    >
      {entryPhase === 'loading' && <SplashLoaderScreen onLoaded={handleLoaderComplete} />}
      {entryPhase === 'opener' && <CircleIntroTransition onComplete={handleIntroComplete} />}

      {/* Live ANCAV World Workspace — stays non-interactive behind the frosted blur veil until character selection finishes */}
      <div
        data-testid="anva-world-shell"
        className={`flex-1 min-h-0 flex flex-col ${
          isWorldBlurred ? 'pointer-events-none select-none' : ''
        }`}
      >
      {/* Minimalist Endfield × Wuling Workspace Top Bar */}
      <header className="h-13 shrink-0 z-30 bg-white border-b border-slate-200 px-3 sm:px-4 flex items-center justify-between gap-4">
        {/* Zone 1: Brand Logo // Title */}
        <div className="flex items-center gap-2.5 min-w-0">
          <AnvaLogo size="sm" />

          <span
            className="hidden sm:inline font-mono-tech text-xs font-bold tracking-tighter text-slate-400 select-none"
            aria-hidden="true"
          >
            //
          </span>

          <label htmlFor="lesson-title-input" className="sr-only">
            {t('Tên bảng', 'Board Title')}
          </label>
          <input
            id="lesson-title-input"
            type="text"
            value={lessonTitle}
            onChange={(e) => {
              setLessonTitle(e.target.value);
              socketRef.current?.emit('room:title', e.target.value);
            }}
            className="w-36 sm:w-56 h-8 px-2 font-display text-xs sm:text-sm font-semibold text-[#111827] bg-transparent border border-transparent hover:border-slate-200 focus:border-[#2563EB] focus:bg-slate-50 focus:outline-none truncate"
          />
        </div>

        {/* Zone 2: Room Code & Quiet Metadata */}
        <div className="hidden md:flex items-center gap-3 text-xs text-slate-500">
          <button
            type="button"
            onClick={() => {
              const url = new URL(window.location.href);
              url.searchParams.set('room', roomId);
              navigator.clipboard?.writeText(url.toString()).catch(() => {});
              setCopiedCode(true);
              window.setTimeout(() => setCopiedCode(false), 1800);
            }}
            className="flex items-center gap-1.5 text-slate-700 hover:text-[#2563EB] transition-colors font-mono-tech whitespace-nowrap"
            title={t('Sao chép liên kết mời vào phòng', 'Copy room invite link')}
          >
            <span>{t(`Phòng ${roomId}`, `Room ${roomId}`)}</span>
            {copiedCode ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-slate-400" />
            )}
          </button>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">
            {selfProfile.role === 'teacher'
              ? t('Chế độ Chủ phòng', 'Host Mode')
              : t('Chế độ Thành viên', 'Member Mode')}
          </span>
        </div>

        {/* Zone 3: Quick Undo/Redo Icon Actions & Primary Workspace Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <div
            className="flex items-center border border-slate-200 bg-white"
            role="group"
            aria-label={t('Hoàn tác và làm lại thao tác bảng', 'Undo and redo board actions')}
          >
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoCount === 0}
              aria-label={t('Hoàn tác thao tác gần nhất', 'Undo last action')}
              title={t('Hoàn tác thao tác của bạn (Ctrl+Z)', 'Undo your action (Ctrl+Z)')}
              data-testid="header-undo-btn"
              className="h-9 w-9 flex items-center justify-center text-[#111827] hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent transition-colors"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <div className="h-5 w-px bg-slate-200" aria-hidden="true" />
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoCount === 0}
              aria-label={t('Làm lại thao tác gần nhất', 'Redo last action')}
              title={t('Làm lại thao tác của bạn (Ctrl+Y)', 'Redo your action (Ctrl+Y)')}
              data-testid="header-redo-btn"
              className="h-9 w-9 flex items-center justify-center text-[#111827] hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent transition-colors"
            >
              <Redo2 className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowRoomPanel((v) => !v)}
            aria-label={t('Mở danh sách thành viên phòng', 'Open room members panel')}
            className="h-9 px-2.5 sm:px-3 flex items-center gap-1.5 text-xs font-semibold text-[#111827] bg-slate-100 hover:bg-slate-200 transition-colors whitespace-nowrap"
          >
            <Users className="h-4 w-4 text-[#2563EB]" />
            <span className="font-numeric font-bold">{users.length}</span>
          </button>

          <button
            type="button"
            data-testid="header-gemini-ai-btn"
            onClick={() => setShowGeminiAi((v) => !v)}
            className={`h-9 px-3.5 flex items-center gap-1.5 text-xs font-semibold tracking-wide transition-colors whitespace-nowrap cursor-pointer ${
              showGeminiAi
                ? 'bg-[#2563EB] text-white'
                : 'border border-blue-200 bg-blue-50 text-[#2563EB] hover:bg-blue-100'
            }`}
            title={t('Mở trợ lý Gemini AI làm việc cùng bạn', 'Open Gemini AI Co-Worker')}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Gemini AI</span>
          </button>

          <button
            type="button"
            data-testid="header-login-btn"
            onClick={() => setShowVpsAuthModal(true)}
            className="h-9 px-4 flex items-center justify-center text-xs font-semibold tracking-wide bg-[#111827] text-white hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <span>{vpsUser ? `@${vpsUser.username}` : user ? 'Drive' : t('Đăng nhập', 'Login')}</span>
          </button>

          {vpsUser || user ? (
            <button
              type="button"
              data-testid="header-logout-btn"
              onClick={() => {
                if (vpsUser) {
                  void handleVpsSignOut();
                }
                if (user) {
                  void handleSignOut();
                }
              }}
              aria-label={t('Đăng xuất tài khoản', 'Sign out')}
              title={t(
                `Đăng xuất (${vpsUser ? `@${vpsUser.username}` : user?.email ?? 'Google'})`,
                `Sign out (${vpsUser ? `@${vpsUser.username}` : user?.email ?? 'Google'})`
              )}
              className="h-9 w-9 flex items-center justify-center text-slate-500 hover:text-red-600 hover:bg-slate-100 transition-colors"
            >
              <LogOut className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </header>

      {/* Main Full-Viewport Interactive Stage */}
      <main className="relative flex-1 overflow-hidden">
        <WhiteboardStage
          tool={tool}
          activeShapeKind={activeShapeKind}
          activeConnectorKind={activeConnectorKind}
          activeTextFont={activeTextFont}
          textDefaults={textDefaults}
          shapeDefaults={shapeDefaults}
          activeLayerBand={activeLayerBand}
          characterLayerMode={characterLayerMode}
          isTopBarVisible={isTopBarVisible}
          obstacles={INFO_CENTER_OBSTACLES}
          color={color}
          penOpacity={penOpacity}
          strokeWidth={strokeWidth}
          stylusConfig={stylusConfig}
          camera={camera}
          strokes={strokes}
          texts={texts}
          images={images}
          shapes={shapes}
          barriers={barriers}
          users={users}
          selfId={selfId}
          selfName={selfProfile.name}
          spatialStore={spatialStore}
          isTeacherSelf={isTeacherSelf}
          targetedUserId={targetedUserId}
          selectedActorId={selectedActorId}
          selectedObjectRef={selectedObjectRef}
          teleportingIds={teleportingIds}
          castingSummonIds={castingSummonIds}
          activeChatBubbles={activeChatBubbles}
          reactions={reactions}
          walkTarget={walkTarget}
          onCameraChange={handleCameraChange}
          onCommitStroke={handleCommitStroke}
          onDeleteStroke={handleDeleteStroke}
          onMoveStroke={handleMoveStroke}
          onUpsertText={handleUpsertText}
          onDeleteText={handleDeleteText}
          onUpsertImage={handleUpsertImage}
          onDeleteImage={handleDeleteImage}
          onUpsertShape={handleUpsertShape}
          onDeleteShape={handleDeleteShape}
          onUpsertBarrier={handleUpsertBarrier}
          onDeleteBarrier={handleDeleteBarrier}
          onBeginTransformHistory={pushUndoSnapshot}
          onSelectObjectRef={setSelectedObjectRef}
          onBlockedZoneNotice={(ownerName) =>
            showToast(
              t(
                `Vùng vẽ / Kết giới của ${ownerName} đã được khóa, không thể can thiệp.`,
                `${ownerName}'s drawing / barrier zone is locked and cannot be edited.`
              )
            )
          }
          onWalkTo={handleWalkTo}
          onSelectActor={setSelectedActorId}
          onToggleTargetUser={handleToggleTargetUser}
          onCursorMove={handleCursorMove}
          onStylusTelemetry={(p, type) => {
            setLivePressure(p);
            setLastPointerType(type);
          }}
          onStageViewportResize={(w, h) => {
            stageSizeRef.current = { width: w, height: h };
          }}
        />

        <WorldMinimap
          camera={camera}
          users={users}
          selfId={selfId}
          strokes={strokes}
          texts={texts}
          shapes={shapes}
          images={images}
          onPanToWorld={(x, y) => handleCameraChange({ x, y }, true)}
          onTeleportHome={() => {
            handleCameraChange({ x: WORLD_CENTER_X, y: WORLD_CENTER_Y, zoom: 1 }, true);
            handleWalkTo(WORLD_CENTER_X, WORLD_CENTER_Y + 60);
            showToast(t('Đã quay về Trạm Khởi Đầu (2500, 2500)', 'Returned to Info Center'));
          }}
          onExportJson={() => {
            const doc = buildCurrentDocument();
            const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `ancav-world-${roomId.toLowerCase()}.json`;
            a.click();
            URL.revokeObjectURL(url);
            showToast(t('Đã tải file JSON bảng trắng về máy!', 'Downloaded board JSON!'));
          }}
          onImportJson={(file) => {
            const reader = new FileReader();
            reader.onload = () => {
              try {
                const parsed = JSON.parse(String(reader.result)) as BoardDocument;
                if (parsed && Array.isArray(parsed.strokes) && Array.isArray(parsed.texts)) {
                  handleLoadDocument(parsed, null);
                  showToast(t('Đã nhập bảng trắng từ file JSON!', 'Loaded board from JSON!'));
                } else {
                  showToast(t('File JSON không đúng định dạng ANCAV World.', 'Invalid ANCAV World JSON.'));
                }
              } catch {
                showToast(t('Không đọc được file JSON này.', 'Failed to parse JSON file.'));
              }
            };
            reader.readAsText(file);
          }}
          onExportPng={handleExportPngSnapshot}
        />

        <GeminiAssistantPanel
          open={showGeminiAi}
          boardContext={{
            roomId,
            userName: selfProfile.name,
            strokeCount: strokes.length,
            textSamples: texts.map((tItem) => tItem.text.trim()).filter(Boolean),
            shapeCount: shapes.length,
            imageCount: images.length,
            onlineCount: users.length,
          }}
          onPinTextToBoard={(aiText) => {
            const selfActor = users.find((u) => u.id === selfId);
            const targetX = (selfActor?.x ?? camera.x) + 40;
            const targetY = (selfActor?.y ?? camera.y) - 60;
            const clamped = clampRectToWorld(targetX, targetY, 340, 140, WORLD_WIDTH, WORLD_HEIGHT);
            const id = `txt_ai_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            const note: TextItem = {
              id,
              authorId: selfId,
              authorName: `${selfProfile.name} · Gemini`,
              x: clamped.x,
              y: clamped.y,
              width: clamped.width,
              text: aiText,
              fontSize: 16,
              fontFamily: activeTextFont,
              fontWeight: 'normal',
              fontStyle: 'normal',
              align: 'left',
              color: '#0F172A',
              background: 'white',
              borderEnabled: true,
              borderColor: '#2563EB',
              borderWidth: 2,
              borderRadius: 12,
              shadowEnabled: true,
              opacity: 1,
              zIndex: 22,
              layerBand: activeLayerBand,
            };
            handleUpsertText(note);
            setSelectedObjectRef({ kind: 'text', id });
            handleCameraChange({ x: clamped.x + 150, y: clamped.y + 40 }, true);
            showToast(t('Gemini AI đã ghim ghi chú lên bảng!', 'Gemini AI pinned note to board!'));
          }}
          onClose={() => setShowGeminiAi(false)}
        />

        {/* Unified Canva-Style Top-Center Options Bar for ALL Tools, Colors/Gradients/Eyedropper, Fonts, Shapes & Layers */}
        <CanvaObjectToolbar
          selected={selectedBoardObject}
          tool={tool}
          showSettingsBar={showSettingsBar}
          activeShapeKind={activeShapeKind}
          onSelectShapeKind={setActiveShapeKind}
          activeConnectorKind={activeConnectorKind}
          onSelectConnectorKind={setActiveConnectorKind}
          activeTextFont={activeTextFont}
          onSelectTextFont={setActiveTextFont}
          textDefaults={textDefaults}
          onChangeTextDefaults={(patch) => setTextDefaults((prev) => ({ ...prev, ...patch }))}
          shapeDefaults={shapeDefaults}
          onChangeShapeDefaults={(patch) => setShapeDefaults((prev) => ({ ...prev, ...patch }))}
          color={color}
          onChangeColor={setColor}
          penOpacity={penOpacity}
          onChangePenOpacity={setPenOpacity}
          strokeWidth={strokeWidth}
          onChangeStrokeWidth={setStrokeWidth}
          stylusConfig={stylusConfig}
          onChangeStylusConfig={setStylusConfig}
          livePressure={livePressure}
          activeLayerBand={activeLayerBand}
          onChangeActiveLayerBand={setActiveLayerBand}
          characterLayerMode={characterLayerMode}
          onChangeCharacterLayerMode={setCharacterLayerMode}
          onUpdateText={handleUpsertText}
          onDuplicateText={handleDuplicateText}
          onDeleteText={handleDeleteText}
          onUpdateImage={handleUpsertImage}
          onDeleteImage={handleDeleteImage}
          onUpdateShape={handleUpsertShape}
          onDeleteShape={handleDeleteShape}
          onUpdateBarrier={handleUpsertBarrier}
          onDeleteBarrier={handleDeleteBarrier}
          onChangeLayer={handleChangeObjectLayer}
          onClose={() => {
            setSelectedObjectRef(null);
            setShowSettingsBar(false);
          }}
        />

        {/* Left Tool Rail (Clean Icon Strip — All Options Appear in Top-Center Canva Bar) */}
        <ToolRail
          tool={tool}
          onSelectTool={(nextTool) => {
            setTool(nextTool);
            setSelectedObjectRef(null);
          }}
          activeShapeKind={activeShapeKind}
          activeConnectorKind={activeConnectorKind}
          activeTextFont={activeTextFont}
          color={color}
          showSettingsBar={showSettingsBar}
          onToggleSettingsBar={() => setShowSettingsBar((v) => !v)}
          onImportLocalImage={handleImportLocalImage}
          onRequestClearBoard={() => setShowClearConfirm(true)}
        />

        {/* Bottom Dock: Private Voice Mic, Chibi Character/Idle, Hexagram Summon/Teleport, Zoom, Reactions */}
        <BottomControlDock
          isPrivateRoom={isPrivateRoom}
          isMicOn={voice.isMicOn}
          localAudioLevel={voice.localAudioLevel}
          micError={voice.micError}
          onToggleMic={voice.toggleMic}
          onClearMicError={voice.clearMicError}
          roomUsers={users}
          selfId={selfId}
          onCastSummonTarget={handleCastSummonTarget}
          onCastTeleportTo={handleCastTeleportTo}
          summonCooldownUntil={summonCooldownUntil}
          teleportCooldownUntil={teleportCooldownUntil}
          isCastingSummon={castingSummonIds.has(selfId)}
          pendingSummon={pendingSummon}
          onAcceptSummon={handleAcceptSummon}
          onDeclineSummon={handleDeclineSummon}
          onOpenAvatarModal={() => setShowAvatarModal(true)}
          selfAvatarId={selfProfile.avatarId}
          idleVariant={selfIdleVariant}
          onSelectIdle={handleSelectIdle}
          onCycleIdle={handleCycleIdle}
          camera={camera}
          isCameraFollowSelf={isCameraFollowSelf}
          onToggleCameraFollowSelf={handleToggleCameraFollowSelf}
          onAdjustCamera={(patch) => handleCameraChange(patch, false)}
          onSendReaction={handleSendReaction}
        />

        {/* Bottom-Right Collapsible Room Chat History & Composer */}
        <ChatPanel
          messages={chatMessages}
          selfId={selfId}
          onSendMessage={handleSendChatMessage}
        />

        {/* Live Notice Toast */}
        {toastMsg && (
          <div
            role="status"
            className={`fixed left-1/2 -translate-x-1/2 z-40 px-4 py-2 bg-[#111827] text-white text-xs font-medium shadow-xl border border-[#FACC15]/70 ${
              isTopBarVisible ? 'top-28' : 'top-16'
            }`}
          >
            {toastMsg}
          </div>
        )}
      </main>
      </div>

      {/* Viewport-scoped frosted blur veil during transition & character select so sharp ANCAV World never peeks early */}
      <div
        aria-hidden="true"
        data-testid="pregame-blur-veil"
        data-active={isWorldBlurred ? 'true' : 'false'}
        className={`pointer-events-none fixed inset-0 z-40 transition-opacity duration-500 ease-out ${
          isWorldBlurred
            ? 'opacity-100 bg-white/38 backdrop-blur-[14px]'
            : 'opacity-0'
        }`}
      />

      {/* Stage 3 Entry Character Selection Layer Floating Over Blurred Map OR In-Session Character Modal */}
      <ChibiSelectorModal
        open={entryPhase === 'character-select' || showAvatarModal}
        mode={entryPhase === 'character-select' ? 'entry' : 'modal'}
        currentAvatarId={selfProfile.avatarId}
        currentName={selfProfile.name}
        currentRole={selfProfile.role}
        canSelectHost={canSelectHost}
        onApply={handleApplyAvatar}
        onClose={() => {
          if (entryPhase === 'character-select') {
            handleEntryCharacterDone();
          } else {
            setShowAvatarModal(false);
          }
        }}
      />

      <RoomPanel
        open={showRoomPanel}
        roomId={roomId}
        selfId={selfId}
        users={users}
        isConnected={isSocketConnected}
        isTeacherSelf={isTeacherSelf}
        targetedUserId={targetedUserId}
        onFocusUser={(u) => {
          const live = spatialStore.getActorPosition(u.id) ?? u;
          if (u.id !== selfId) {
            isCameraFollowSelfRef.current = false;
            setIsCameraFollowSelf(false);
          }
          cameraTargetRef.current = { ...cameraTargetRef.current, x: live.x, y: live.y };
          setShowRoomPanel(false);
        }}
        onToggleTargetUser={handleToggleTargetUser}
        onSwitchRoom={(nextRoom) => {
          const normalized = nextRoom.trim().toUpperCase();
          if (normalized === DEFAULT_PUBLIC_ROOM_ID && voice.isMicOn) {
            voice.toggleMic();
          }
          setPendingSummon(null);
          setSelectedObjectRef(null);
          undoStackRef.current = [];
          redoStackRef.current = [];
          setUndoCount(0);
          setRedoCount(0);
          setRoomId(normalized);
          setShowRoomPanel(false);
          const url = new URL(window.location.href);
          url.searchParams.set('room', normalized);
          window.history.replaceState({}, '', url.toString());
        }}
        onClose={() => setShowRoomPanel(false)}
      />

      <VpsAuthModal
        open={showVpsAuthModal}
        vpsUser={vpsUser}
        roomId={roomId}
        lessonTitle={lessonTitle}
        currentAvatarId={selfProfile.avatarId}
        currentDisplayName={selfProfile.name}
        buildCurrentDocument={buildCurrentDocument}
        onAuthSuccess={handleVpsAuthSuccess}
        onSignOut={handleVpsSignOut}
        onLoadDocument={(doc) => handleLoadDocument(doc, null)}
        onOpenLocalDriveDrawer={() => setShowDriveDrawer(true)}
        onClose={() => setShowVpsAuthModal(false)}
      />

      <DriveDrawer
        open={showDriveDrawer}
        accessToken={accessToken}
        userEmail={user?.email ?? null}
        lessonTitle={lessonTitle}
        activeDriveFileId={activeDriveFileId}
        buildCurrentDocument={buildCurrentDocument}
        onExportPngSnapshot={handleExportPngSnapshot}
        onLoadDocument={handleLoadDocument}
        onInsertImageDataUrl={handleInsertImageDataUrl}
        onSignInGoogle={handleGoogleLogin}
        onAuthExpired={handleDriveAuthExpired}
        onClose={() => setShowDriveDrawer(false)}
      />

      <ConfirmDialog
        open={showClearConfirm}
        title={t('Xóa các phần tử của bạn?', 'Clear your elements?')}
        description={t(
          'Tất cả nét vẽ, khung chữ, hình dạng và hình ảnh do chính bạn tạo trên bảng sẽ được xóa. Phần tử của người khác trong phòng sẽ được giữ nguyên.',
          'All strokes, text boxes, shapes, and images created by you will be removed. Other members’ elements remain untouched.'
        )}
        confirmLabel={t('Xóa phần của tôi', 'Clear Mine')}
        cancelLabel={t('Hủy', 'Cancel')}
        variant="danger"
        onConfirm={handleConfirmClearBoard}
        onCancel={() => setShowClearConfirm(false)}
      />
    </div>
  );
}
