/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  Download,
  LogIn,
  LogOut,
  Menu,
  Settings,
  Settings2,
  Store,
  UserRound,
  UserRoundCheck,
  Redo2,
  Undo2,
  Upload,
  Users,
  X,
  Camera,
  Coffee,
  Sparkles,
  Wifi,
  WifiOff,
  Wine,
} from 'lucide-react';
import { AnvaModeSwitcher, type AnvaWorkspaceMode } from './components/AnvaModeSwitcher';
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
import { DiscordCaptchaModal } from './components/DiscordCaptchaModal';
import { SocialPanel, type SocialSelection } from './components/SocialPanel';
import { UserProfileModal } from './components/UserProfileModal';
import { PRESENCE_META } from './components/DiscordProfileCard';
import type { DecorationId } from './components/DecorationFrame';
import { DriveDrawer } from './components/DriveDrawer';
import { GeminiAssistantPanel } from './components/GeminiAssistantPanel';
import { InfoCenterEditorModal } from './components/InfoCenterEditorModal';
import { NetworkTestModal } from './components/NetworkTestModal';
import {
  applyAppSettingsToDom,
  loadAppSettings,
  SettingsModal,
  type AppSettingsState,
} from './components/SettingsModal';
import { StudyChillWidget } from './components/StudyChillWidget';
import { TrendHubModal } from './components/TrendHubModal';
import { WorldMinimap } from './components/WorldMinimap';
import { DrunkenRefluxArena } from './components/DrunkenRefluxArena';
import { buildLiveSummary } from './game/drunkenRefluxEngine';
import type {
  RefluxEntryIntent,
  RefluxLiveSummary,
  RefluxMatchState,
} from './game/drunkenRefluxTypes';
import { createSupabaseRealtimeSocket } from './services/realtimeSocket';
import { isSupabaseConfigured, SUPABASE_PROJECT_URL } from './services/supabaseClient';
import { assetUrl } from './utils/assetUrl';
import { sanitizeInfoCenterNotice } from './utils/infoCenter';
import {
  evaluateNetworkQuality,
  probeSocketPing,
  type NetworkQualityGrade,
} from './utils/networkDiagnostics';
import { ImageReportModal } from './components/ImageReportModal';
import { LeavePrivateRoomModal } from './components/LeavePrivateRoomModal';
import {
  NotriCustomizationModal,
  type NotriStudioTab,
} from './components/NotriCustomizationModal';
import { NotriUpgradeModal } from './components/NotriUpgradeModal';
import { NotriAdminModal } from './components/NotriAdminModal';
import { NotificationBell } from './components/NotificationBell';
import { createInbox } from './utils/notifications';
import type { NoticeDelivery } from './types/notification';
import { ProSpectateOverlay } from './components/ProSpectateOverlay';
import { ProStudioWorkspace } from './components/ProStudioWorkspace';
import { AnvaDesignWorkspace } from './components/design/AnvaDesignWorkspace';
import { DesignConfirmModal } from './components/design/DesignConfirmModal';
import { AdminBadge } from './components/RoleBadges';
import {
  clampBgmVolume,
  DEFAULT_BGM_VOLUME,
  EndfieldAudioToggle,
  EndfieldMusicAddButton,
  GetNotriButton,
  readSavedUserBgmMuted,
  readSavedUserBgmVolume,
  saveUserBgmMuted,
  saveUserBgmVolume,
} from './components/HeaderAudioAndNotri';
import { NowPlayingToast, type NowPlayingInfo } from './components/NowPlayingToast';
import {
  DEFAULT_WORLD_PLAYLIST,
  pickRandomDefaultWorldTrack,
  type DefaultWorldTrack,
} from './utils/roomMusicLogic';
import { RoomMusicPlayer, RoomMusicPopover } from './components/RoomMusicPopover';
import { PRESET_PUBLIC_ROOMS, RoomPanel, SwitchRoomOptions } from './components/RoomPanel';
import { RoomPasswordModal, RoomPasswordPromptState } from './components/RoomPasswordModal';
import { SplashLoaderScreen } from './components/SplashLoaderScreen';
import { ToolRail } from './components/ToolRail';
import { AccountAuthModal } from './components/AccountAuthModal';
import { RiftArenaCanvas } from './components/RiftArenaCanvas';
import { RiftTransitionOverlay } from './components/RiftTransitionOverlay';
import { SelectedObjectRef, WhiteboardStage } from './components/WhiteboardStage';
import {
  RIFT_BIN_OP_DELTA,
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
  type RiftDeltaPacket,
  type RiftStateSnapshot,
} from './types/rift';
import { decodeRiftDeltaBinary } from './utils/riftBinaryCodec';
import {
  ensureAnvaFontLoaded,
  isAnvaCustomFontId,
  loadAnvaFontCatalog,
  subscribeAnvaFonts,
} from './services/anvaFonts';
import {
  ANVA_CONFIG,
  DEFAULT_PUBLIC_ROOM_ID as SHARED_DEFAULT_PUBLIC_ROOM_ID,
  isPublicRoom,
  normalizeRoomCode,
} from './config/anvaConfig';
import { resolveBoardTextFont } from './data/boardFonts';
import {
  CHIBI_ROSTER,
  getAllCharacterSpriteUrls,
  getChibiById,
} from './data/chibiRoster';
import { getReactionOptionById } from './data/reactions';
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
  deletePrivateRoomDraft,
  hasMeaningfulBoardContent,
  loadPrivateRoomDraft,
  savePrivateRoomDraft,
  type PrivateRoomDraftRecord,
} from './services/privateRoomDrafts';
import {
  getApiBaseUrl,
  getAccountSessionToken,
  getSocketUrl,
  accountGetCurrentUser,
  accountGetSocialProfile,
  accountLogout,
  accountSavePrivateRoom,
  accountSyncFirebaseSession,
  accountUpdateProfile,
  type SavedPrivateRoomSummary,
  type AccountUser,
} from './services/accountAuth';
import {
  aliasLocalProtectedMedia,
  decodeImageDimensionsSafe,
  resolveProtectedMediaToBitmap,
  sealImageToVault,
  setProtectedMediaSocketFetcher,
} from './utils/protectedImageCodec';
import { getTransparentSpriteUrl } from './utils/spriteCutout';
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
  CursorVisibilityMode,
  CustomShapePresetId,
  DailyImageQuota,
  GeometricShapeKind,
  IdleAnimationKind,
  ImageInteractionState,
  InfoCenterNotice,
  LayerAction,
  MarkerBlendMode,
  NotriStyleConfig,
  ObjectLayerBand,
  PositionCorrectionPacket,
  ProLiveChatMessage,
  ProLiveCursorPacket,
  ProLiveToolStatus,
  ProLiveViewer,
  ReactionBurst,
  RoomMusicState,
  RoomSnapshot,
  ServerMoveActionPacket,
  ShapeItem,
  StrokeGroupModerationState,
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
  canEditElement,
  canModerateBoardImage,
  canUserDeleteElement,
  filterDeletableByAuthor,
} from './utils/boardPermissions';
import { parseBoardDocument, serializeBoardDocument } from './utils/boardSerializer';
import {
  checkRectRestrictedPlacement,
  clampRectToWorld,
  computeInitialBoardImageSize,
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
import { getCustomShapePoints } from './utils/customShapes';
import {
  cycleNextIdleVariant,
  getReactionIdle,
  pickAmbientIdle,
} from './utils/chibiIdleMachine';
import {
  computeFollowTarget,
  getCharacterWalkSpeed,
  KeyInputState,
  stepChibiMotion,
} from './utils/chibiPhysics';
import {
  getStrokeGroupMembers,
  isShortcutTargetEditable,
  resolveNormalModeToolShortcut,
  resolveStrokeGroupId,
  shouldAutoDeleteEmptyText,
  syncTextEmptyTimestamp,
} from './utils/stage3ToolsLogic';
import {
  buildGradientTextInlineStyle,
  DEFAULT_NOTRI_STYLE,
  formatCooldownVietnamese,
  getNotriNameFontFamily,
  hasNotriAccess,
  normalizeNotriStyle,
  REGULAR_DAILY_IMAGE_LIMIT,
} from './utils/notriLogic';
import {
  buildPressureRibbon,
  createStylusPressureChannel,
  DEFAULT_STYLUS_CONFIG,
  StylusConfig,
} from './utils/stylusEngine';
import { computeBoundaryGlitchIntensity, INFO_CENTER_OBSTACLES } from './utils/worldCollision';
import { WorldSpatialStore } from './utils/worldSpatialStore';
import {
  claimActiveWorldTab,
  createTabInstanceId,
  getOrCreateBrowserDeviceId,
} from './utils/singleTabSession';

export const DEFAULT_PUBLIC_ROOM_ID = SHARED_DEFAULT_PUBLIC_ROOM_ID;
const PROFILE_STORAGE_KEY = 'anva_self_profile_v1';
const NOTRI_STYLE_STORAGE_KEY = 'anva_notri_style_v1';
const BARRIER_LOCKED_NOTICE = 'Tính năng kết giới hiện đang tạm khóa.';
const DISCORD_INVITE_URL = 'https://discord.gg/k3FMzEPQCx';

function loadSavedNotriStyle(): NotriStyleConfig {
  try {
    const raw = window.localStorage.getItem(NOTRI_STYLE_STORAGE_KEY);
    if (raw) {
      return normalizeNotriStyle(JSON.parse(raw) as Partial<NotriStyleConfig>);
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_NOTRI_STYLE };
}

function saveNotriStyleToStorage(style: NotriStyleConfig) {
  try {
    window.localStorage.setItem(NOTRI_STYLE_STORAGE_KEY, JSON.stringify(style));
  } catch {
    // ignore storage errors (e.g. quota exceeded)
  }
}

interface SavedProfile {
  name: string;
  role: UserRole;
  avatarId: string;
}

function loadSavedProfile(): SavedProfile {
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedProfile>;
      const validAvatar = CHIBI_ROSTER.some((c) => c.id === parsed.avatarId)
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

type EntryPhase = 'splash' | 'opening' | 'character-select' | 'world-loading' | 'ready';

export default function App() {
  const { t } = useLanguage();
  // Full Entry Flow: Splash Boot + Click-to-Start -> Classic Circular Opener -> Character Selection -> Endfield World Loader -> Populated World
  const [entryPhase, setEntryPhase] = useState<EntryPhase>(() =>
    shouldSkipIntro() ? 'ready' : 'splash'
  );
  const [isOpenerRevealing, setIsOpenerRevealing] = useState(false);
  const [isMapReady, setIsMapReady] = useState<boolean>(() => shouldSkipIntro());
  const [mapLoadProgress, setMapLoadProgress] = useState<number>(() => (shouldSkipIntro() ? 100 : 12));
  const [mapLoadStatus, setMapLoadStatus] = useState<string>(
    'Đang kết nối máy chủ Anva World...'
  );
  const [isWorldRevealing, setIsWorldRevealing] = useState(false);
  const [isRoomSwitching, setIsRoomSwitching] = useState(false);
  const isRoomSwitchingRef = useRef(false);
  isRoomSwitchingRef.current = isRoomSwitching;
  const [worldLoadSessionKey, setWorldLoadSessionKey] = useState(0);
  const mapPreloadGenRef = useRef(0);

  // Opening / Background Music & Volume Controller:
  // Always starts ON on entry; mute preference persists ONLY for logged-in users.
  const [isBgmMuted, setIsBgmMuted] = useState<boolean>(false);
  const isBgmMutedRef = useRef(isBgmMuted);
  isBgmMutedRef.current = isBgmMuted;
  const accountUserIdRef = useRef<string | null>(null);
  const [nowPlayingToast, setNowPlayingToast] = useState<NowPlayingInfo | null>(null);
  const lastAnnouncedTrackKeyRef = useRef<string>('');
  const [bgmVolume, setBgmVolume] = useState<number>(DEFAULT_BGM_VOLUME);
  const bgmVolumeRef = useRef(bgmVolume);
  bgmVolumeRef.current = bgmVolume;
  const [isBgmPlaying, setIsBgmPlaying] = useState(false);
  const [roomMusicState, setRoomMusicState] = useState<RoomMusicState | null>(null);
  const [isRoomMusicPlaying, setIsRoomMusicPlaying] = useState(false);
  const [showMusicPopover, setShowMusicPopover] = useState(false);
  const hasActiveRoomTrackRef = useRef(false);
  hasActiveRoomTrackRef.current = Boolean(roomMusicState?.currentTrack);
  const [isRefluxArenaOpen, setIsRefluxArenaOpen] = useState(false);
  const isRefluxArenaOpenRef = useRef(isRefluxArenaOpen);
  isRefluxArenaOpenRef.current = isRefluxArenaOpen;

  const [activeDefaultTrack, setActiveDefaultTrack] = useState<DefaultWorldTrack>(() =>
    pickRandomDefaultWorldTrack()
  );
  const activeDefaultTrackRef = useRef<DefaultWorldTrack>(activeDefaultTrack);
  activeDefaultTrackRef.current = activeDefaultTrack;

  const bgmAudioRef = useRef<HTMLAudioElement | null>(null);
  const bgmFadeRafRef = useRef<number | null>(null);

  const stopBgmFade = useCallback(() => {
    if (bgmFadeRafRef.current !== null) {
      window.cancelAnimationFrame(bgmFadeRafRef.current);
      bgmFadeRafRef.current = null;
    }
  }, []);

  const advanceDefaultBgmTrack = useCallback((shouldPlay: boolean) => {
    const nextTrack = pickRandomDefaultWorldTrack(activeDefaultTrackRef.current.id);
    activeDefaultTrackRef.current = nextTrack;
    setActiveDefaultTrack(nextTrack);
    const audio = bgmAudioRef.current;
    if (!audio) return;
    audio.src = nextTrack.src;
    audio.currentTime = 0;
    if (shouldPlay && !isBgmMutedRef.current && bgmVolumeRef.current > 0 && !hasActiveRoomTrackRef.current && !isRefluxArenaOpenRef.current) {
      audio.volume = clampBgmVolume(bgmVolumeRef.current);
      audio.muted = false;
      void audio.play().catch(() => {
        setIsBgmPlaying(false);
      });
    }
  }, []);

  const ensureBgmAudio = useCallback((): HTMLAudioElement => {
    if (bgmAudioRef.current) return bgmAudioRef.current;
    const initialTrack = activeDefaultTrackRef.current;
    const audio = new Audio(initialTrack.src);
    audio.loop = DEFAULT_WORLD_PLAYLIST.length <= 1;
    audio.preload = 'auto';
    audio.volume = 0;
    audio.addEventListener('play', () => setIsBgmPlaying(true));
    audio.addEventListener('pause', () => setIsBgmPlaying(false));
    audio.addEventListener('ended', () => {
      if (DEFAULT_WORLD_PLAYLIST.length > 1) {
        advanceDefaultBgmTrack(true);
      } else {
        setIsBgmPlaying(false);
      }
    });
    bgmAudioRef.current = audio;
    return audio;
  }, [advanceDefaultBgmTrack]);

  const startOpeningBgm = useCallback(() => {
    if (isBgmMutedRef.current || bgmVolumeRef.current <= 0 || hasActiveRoomTrackRef.current || isRefluxArenaOpenRef.current) {
      return;
    }
    const audio = ensureBgmAudio();
    audio.muted = false;
    const targetVolume = clampBgmVolume(bgmVolumeRef.current);

    const rampVolume = () => {
      stopBgmFade();
      const from = Math.min(targetVolume, audio.volume);
      const startTs = performance.now();
      const durationMs = 900;
      const step = (now: number) => {
        if (isBgmMutedRef.current || hasActiveRoomTrackRef.current || isRefluxArenaOpenRef.current || audio.paused) {
          bgmFadeRafRef.current = null;
          return;
        }
        const liveTarget = clampBgmVolume(bgmVolumeRef.current);
        const ratio = Math.min(1, (now - startTs) / durationMs);
        audio.volume = from + (liveTarget - from) * ratio;
        if (ratio < 1) {
          bgmFadeRafRef.current = window.requestAnimationFrame(step);
        } else {
          audio.volume = liveTarget;
          bgmFadeRafRef.current = null;
        }
      };
      bgmFadeRafRef.current = window.requestAnimationFrame(step);
    };

    if (!audio.paused) {
      if (Math.abs(audio.volume - targetVolume) > 0.01) {
        audio.volume = targetVolume;
      }
      setIsBgmPlaying(true);
      return;
    }

    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          if (isBgmMutedRef.current || hasActiveRoomTrackRef.current || isRefluxArenaOpenRef.current) {
            audio.pause();
            return;
          }
          rampVolume();
        })
        .catch(() => {
          // Browser autoplay policy blocked before first user gesture; will start cleanly on click
          setIsBgmPlaying(false);
        });
    } else {
      rampVolume();
    }
  }, [ensureBgmAudio, stopBgmFade]);

  const handleToggleBgmMute = useCallback(() => {
    const nextMuted = !isBgmMutedRef.current;
    isBgmMutedRef.current = nextMuted;
    setIsBgmMuted(nextMuted);
    saveUserBgmMuted(accountUserIdRef.current, nextMuted);

    if (nextMuted) {
      stopBgmFade();
      const audio = bgmAudioRef.current;
      if (audio) {
        audio.muted = true;
        audio.pause();
      }
      setIsBgmPlaying(false);
    } else {
      if (bgmVolumeRef.current <= 0) {
        const restored = DEFAULT_BGM_VOLUME;
        bgmVolumeRef.current = restored;
        setBgmVolume(restored);
        saveUserBgmVolume(accountUserIdRef.current, restored);
      }
      if (!hasActiveRoomTrackRef.current && !isRefluxArenaOpenRef.current) {
        startOpeningBgm();
      }
    }
  }, [startOpeningBgm, stopBgmFade]);

  const handleChangeBgmVolume = useCallback(
    (rawVolume: number) => {
      const nextVol = clampBgmVolume(rawVolume);
      bgmVolumeRef.current = nextVol;
      setBgmVolume(nextVol);
      saveUserBgmVolume(accountUserIdRef.current, nextVol);

      if (nextVol <= 0) {
        if (!isBgmMutedRef.current) {
          isBgmMutedRef.current = true;
          setIsBgmMuted(true);
          saveUserBgmMuted(accountUserIdRef.current, true);
        }
        stopBgmFade();
        const audio = bgmAudioRef.current;
        if (audio) {
          audio.volume = 0;
          audio.muted = true;
          audio.pause();
        }
        setIsBgmPlaying(false);
        return;
      }

      if (isBgmMutedRef.current) {
        isBgmMutedRef.current = false;
        setIsBgmMuted(false);
        saveUserBgmMuted(accountUserIdRef.current, false);
      }

      const audio = bgmAudioRef.current;
      if (audio && !hasActiveRoomTrackRef.current && !isRefluxArenaOpenRef.current) {
        stopBgmFade();
        audio.muted = false;
        audio.volume = nextVol;
        if (audio.paused) {
          startOpeningBgm();
        }
      } else if (!hasActiveRoomTrackRef.current && !isRefluxArenaOpenRef.current) {
        startOpeningBgm();
      }
    },
    [startOpeningBgm, stopBgmFade]
  );

  // Switch cleanly between default Anva World BGM loop and NOTRI Room Music tracks
  useEffect(() => {
    const suppressWorldBgm = Boolean(roomMusicState?.currentTrack) || isRefluxArenaOpen;
    if (suppressWorldBgm) {
      stopBgmFade();
      const audio = bgmAudioRef.current;
      if (audio) {
        audio.muted = true;
        if (!audio.paused) {
          audio.pause();
        }
      }
      setIsBgmPlaying(false);
    } else if (!isBgmMuted && bgmVolume > 0) {
      startOpeningBgm();
    }
  }, [bgmVolume, isBgmMuted, isRefluxArenaOpen, roomMusicState?.currentTrack?.id, startOpeningBgm, stopBgmFade]);

  // Try starting opening music immediately on mount; if blocked by autoplay policy, unlock on first user interaction
  useEffect(() => {
    if (!isBgmMutedRef.current && bgmVolumeRef.current > 0 && !hasActiveRoomTrackRef.current && !isRefluxArenaOpenRef.current) {
      startOpeningBgm();
    }

    const handleFirstInteraction = (e: Event) => {
      if (isBgmMutedRef.current || bgmVolumeRef.current <= 0 || hasActiveRoomTrackRef.current || isRefluxArenaOpenRef.current) return;
      const targetEl = e.target instanceof Element ? e.target : null;
      if (
        targetEl?.closest(
          '[data-testid="header-audio-toggle-btn"], [data-testid="splash-audio-toggle-btn"], [data-testid="music-popover-mute-btn"]'
        )
      ) {
        return;
      }
      const audio = bgmAudioRef.current;
      if (!audio || audio.paused) {
        startOpeningBgm();
      }
    };

    window.addEventListener('pointerdown', handleFirstInteraction, { passive: true });
    window.addEventListener('keydown', handleFirstInteraction, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
      stopBgmFade();
      if (bgmAudioRef.current) {
        bgmAudioRef.current.pause();
        bgmAudioRef.current = null;
      }
    };
  }, [startOpeningBgm, stopBgmFade]);

  const handleSplashLoaded = useCallback(() => {
    setIsOpenerRevealing(false);
    setEntryPhase((prev) => (prev === 'splash' ? 'opening' : prev));
  }, []);
  const handleOpenerComplete = useCallback(() => {
    setIsOpenerRevealing(false);
    setEntryPhase((prev) => (prev === 'opening' ? 'character-select' : prev));
  }, []);
  const handleWorldLoadingComplete = useCallback(() => {
    setIsWorldRevealing(false);
    setIsRoomSwitching(false);
    isRoomSwitchingRef.current = false;
    entryPhaseRef.current = 'ready';
    setEntryPhase('ready');
  }, []);

  // Google Auth / Drive State (silent background check; user can Login anytime from header)
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  const [accountUser, setAccountUser] = useState<AccountUser | null>(null);
  accountUserIdRef.current = accountUser?.id ?? null;
  const prevAccountUserIdRef = useRef<string | null>(null);

  // Apply persisted BGM volume & mute preferences strictly for logged-in accounts;
  // guests always start at 40% (DEFAULT_BGM_VOLUME) with music unmuted.
  useEffect(() => {
    const uid = accountUser?.id ?? null;
    if (uid) {
      const savedVol = readSavedUserBgmVolume(uid);
      bgmVolumeRef.current = savedVol;
      setBgmVolume(savedVol);

      const savedMuted = readSavedUserBgmMuted(uid);
      const audio = bgmAudioRef.current;
      if (savedMuted || savedVol <= 0) {
        isBgmMutedRef.current = true;
        setIsBgmMuted(true);
        stopBgmFade();
        if (audio) {
          audio.volume = savedVol <= 0 ? 0 : savedVol;
          audio.muted = true;
          audio.pause();
        }
        setIsBgmPlaying(false);
      } else {
        isBgmMutedRef.current = false;
        setIsBgmMuted(false);
        if (audio && !hasActiveRoomTrackRef.current) {
          audio.muted = false;
          audio.volume = savedVol;
        }
        if (!hasActiveRoomTrackRef.current) {
          startOpeningBgm();
        }
      }
    } else if (prevAccountUserIdRef.current) {
      // Logged out: reset back to default guest 40% volume & unmuted state
      bgmVolumeRef.current = DEFAULT_BGM_VOLUME;
      setBgmVolume(DEFAULT_BGM_VOLUME);
      isBgmMutedRef.current = false;
      setIsBgmMuted(false);
      const audio = bgmAudioRef.current;
      if (audio && !hasActiveRoomTrackRef.current) {
        audio.muted = false;
        audio.volume = DEFAULT_BGM_VOLUME;
      }
      if (!hasActiveRoomTrackRef.current) {
        startOpeningBgm();
      }
    }
    prevAccountUserIdRef.current = uid;
  }, [accountUser?.id, startOpeningBgm, stopBgmFade]);

  // Trigger Spotify-style bottom-left NOW PLAYING toast when a track starts or changes
  useEffect(() => {
    if (isBgmMuted) {
      lastAnnouncedTrackKeyRef.current = '';
      setNowPlayingToast(null);
      return;
    }
    const ct = roomMusicState?.currentTrack;
    if (ct) {
      const key = `room:${ct.id}:${ct.activeSongId ?? ''}`;
      if (key !== lastAnnouncedTrackKeyRef.current) {
        lastAnnouncedTrackKeyRef.current = key;
        setNowPlayingToast({
          trackKey: `${key}:${Date.now()}`,
          title: ct.title,
          artist: ct.artist || (ct.addedByName ? `Phát bởi ${ct.addedByName}` : 'Nhạc phòng chung'),
          sourceLabel: ct.platform.toUpperCase(),
        });
      }
      return;
    }
    if (isBgmPlaying) {
      const key = `ost:${activeDefaultTrack.id}`;
      if (key !== lastAnnouncedTrackKeyRef.current) {
        lastAnnouncedTrackKeyRef.current = key;
        setNowPlayingToast({
          trackKey: `${key}:${Date.now()}`,
          title: activeDefaultTrack.title,
          artist: activeDefaultTrack.artist,
          sourceLabel: 'ANVA OST',
        });
      }
    }
  }, [
    isBgmMuted,
    isBgmPlaying,
    activeDefaultTrack.id,
    activeDefaultTrack.title,
    activeDefaultTrack.artist,
    roomMusicState?.currentTrack?.id,
    roomMusicState?.currentTrack?.title,
    roomMusicState?.currentTrack?.artist,
    roomMusicState?.currentTrack?.addedByName,
    roomMusicState?.currentTrack?.platform,
    roomMusicState?.currentTrack?.activeSongId,
  ]);
  const inbox = useMemo(() => createInbox(accountUser?.id ?? null), [accountUser?.id]);
  const inboxRef = useRef(inbox);
  inboxRef.current = inbox;
  const [socialSelection, setSocialSelection] = useState<SocialSelection | null>(null);
  const accountUserRef = useRef<AccountUser | null>(null);
  accountUserRef.current = accountUser;
  const isAdminSelf = Boolean(accountUser?.isAdmin);
  const isAdminRef = useRef(isAdminSelf);
  isAdminRef.current = isAdminSelf;

  // Room & Board Content State
  const [roomId, setRoomId] = useState<string>(() => getInitialRoomId());
  const isPrivateRoom = !isPublicRoom(roomId);
  const isPrivateRoomRef = useRef(isPrivateRoom);
  isPrivateRoomRef.current = isPrivateRoom;
  const [isRoomPasswordProtected, setIsRoomPasswordProtected] = useState(false);
  const [roomPasswordPrompt, setRoomPasswordPrompt] = useState<RoomPasswordPromptState | null>(null);
  const [pendingPrivateCaptcha, setPendingPrivateCaptcha] = useState<{
    roomId: string;
    setPassword?: string;
    password?: string;
  } | null>(null);
  const previousJoinedRoomRef = useRef<string>(DEFAULT_PUBLIC_ROOM_ID);
  const pendingRoomJoinAuthRef = useRef<{
    roomId: string;
    password?: string;
    setPassword?: string;
    captchaToken?: string;
  } | null>(null);
  const [spamCooldownUntil, setSpamCooldownUntil] = useState(0);
  const spamCooldownUntilRef = useRef(0);
  spamCooldownUntilRef.current = spamCooldownUntil;
  const [spamCooldownSeconds, setSpamCooldownSeconds] = useState(0);
  const [privateRoomDirty, setPrivateRoomDirty] = useState(false);
  const privateRoomDirtyRef = useRef(false);
  privateRoomDirtyRef.current = privateRoomDirty;
  const [availableLocalDraft, setAvailableLocalDraft] = useState<PrivateRoomDraftRecord | null>(null);
  const [privateRoomNoticeDismissed, setPrivateRoomNoticeDismissed] = useState(false);
  const privateSessionUploadRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    setPrivateRoomNoticeDismissed(false);
  }, [roomId]);
  const [pendingLeaveAction, setPendingLeaveAction] = useState<{
    nextRoom: string;
    options?: SwitchRoomOptions;
  } | null>(null);
  const [leaveSaving, setLeaveSaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [leaveOverwritePrompt, setLeaveOverwritePrompt] = useState<{
    quota: number;
    existingRooms: SavedPrivateRoomSummary[];
  } | null>(null);
  const pendingHydrateDocRef = useRef<{ roomId: string; doc: BoardDocument } | null>(null);
  const [editGrantId, setEditGrantId] = useState<string | null>(null);
  const editGrantIdRef = useRef<string | null>(null);
  editGrantIdRef.current = editGrantId;
  const [pendingModeration, setPendingModeration] = useState<{
    mode: 'edit' | 'delete';
    ref: NonNullable<SelectedObjectRef>;
  } | null>(null);
  const [lessonTitle, setLessonTitle] = useState('Anva World');
  const [activeDriveFileId, setActiveDriveFileId] = useState<string | null>(null);
  const [strokes, setStrokes] = useState<StrokeItem[]>([]);
  const [texts, setTexts] = useState<TextItem[]>([]);
  const [images, setImages] = useState<BoardImageItem[]>([]);
  const [shapes, setShapes] = useState<ShapeItem[]>([]);
  const [barriers, setBarriers] = useState<BarrierZoneItem[]>([]);
  const [infoCenterNotice, setInfoCenterNotice] = useState<InfoCenterNotice | null>(null);
  const infoCenterNoticeRef = useRef<InfoCenterNotice | null>(null);
  infoCenterNoticeRef.current = infoCenterNotice;
  const [showInfoCenterEditor, setShowInfoCenterEditor] = useState(false);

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
  const [activeCustomShapePreset, setActiveCustomShapePreset] =
    useState<CustomShapePresetId>('freeform');
  const [markerBlendMode, setMarkerBlendMode] = useState<MarkerBlendMode>('layered');
  const [activeConnectorKind, setActiveConnectorKind] = useState<ConnectorKind>('arrow');
  const [activeTextFont, setActiveTextFont] = useState<TextFontId>('harmony');
  const [textDefaults, setTextDefaults] = useState<TextToolDefaults>({
    fontSize: 22,
    fontWeight: 'bold',
    fontStyle: 'normal',
    align: 'left',
    background: 'none',
    backgroundColor: undefined,
    borderEnabled: false,
    borderColor: '#FFFFFF',
    borderWidth: 2,
    shadowEnabled: false,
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
  const [eraserSize, setEraserSize] = useState<number>(ANVA_CONFIG.roomTools.eraserDefaultSize);
  const [cursorVisibility, setCursorVisibility] = useState<CursorVisibilityMode>(
    ANVA_CONFIG.roomTools.defaultCursorVisibility
  );
  const cursorVisibilityRef = useRef<CursorVisibilityMode>(cursorVisibility);
  cursorVisibilityRef.current = cursorVisibility;
  const editingTextIdRef = useRef<string | null>(null);
  const [stylusConfig, setStylusConfig] = useState<StylusConfig>(DEFAULT_STYLUS_CONFIG);
  const stylusPressureChannel = useMemo(() => createStylusPressureChannel(), []);
  const showSettingsBarRef = useRef(showSettingsBar);
  showSettingsBarRef.current = showSettingsBar;
  const stylusModeEnabledRef = useRef(stylusConfig.stylusModeEnabled);
  stylusModeEnabledRef.current = stylusConfig.stylusModeEnabled;
  const lastStylusTelemetryTsRef = useRef(0);
  const [selectedObjectRef, setSelectedObjectRef] = useState<SelectedObjectRef>(null);
  const [imageInteractions, setImageInteractions] = useState<
    Record<string, ImageInteractionState>
  >({});
  const [strokeGroupModerations, setStrokeGroupModerations] = useState<
    Record<string, StrokeGroupModerationState>
  >({});
  const [reportingImage, setReportingImage] = useState<BoardImageItem | null>(null);
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);

  // Stable Browser Identity + Per-Tab Instance ID (enforces strictly 1 active character across tabs)
  const stableClientIdRef = useRef<string>(getOrCreateBrowserDeviceId());
  const tabInstanceIdRef = useRef<string>(createTabInstanceId());
  const [selfId, setSelfId] = useState<string>(() => stableClientIdRef.current);
  const [selfProfile, setSelfProfile] = useState<SavedProfile>(() => loadSavedProfile());
  const selfProfileRef = useRef<SavedProfile>(selfProfile);
  selfProfileRef.current = selfProfile;
  const [notriStyle, setNotriStyle] = useState<NotriStyleConfig>(() => loadSavedNotriStyle());
  const notriStyleRef = useRef<NotriStyleConfig>(notriStyle);
  notriStyleRef.current = notriStyle;
  const [selfAvatarUpdatedAt, setSelfAvatarUpdatedAt] = useState<number | null>(
    () => notriStyle.avatarUpdatedAt ?? null
  );
  const [dailyImageQuota, setDailyImageQuota] = useState<DailyImageQuota>({
    used: 0,
    limit: REGULAR_DAILY_IMAGE_LIMIT,
    unlimited: false,
  });
  const dailyImageQuotaRef = useRef<DailyImageQuota>(dailyImageQuota);
  dailyImageQuotaRef.current = dailyImageQuota;
  const [showNotriUpgradeModal, setShowNotriUpgradeModal] = useState(false);
  const [showNotriAdminModal, setShowNotriAdminModal] = useState(false);
  const [notriUpgradeReason, setNotriUpgradeReason] = useState<string | null>(null);
  const [showNotriCustomModal, setShowNotriCustomModal] = useState(false);
  const [notriCustomTab, setNotriCustomTab] = useState<NotriStudioTab>('benefits');
  const [showUserProfileModal, setShowUserProfileModal] = useState(false);
  const [userProfileInitialTab, setUserProfileInitialTab] = useState<'profile' | 'account'>('profile');
  const [showAvatarMenu, setShowAvatarMenu] = useState(false);
  const avatarMenuRef = useRef<HTMLDivElement | null>(null);
  const [showMobileHeaderMenu, setShowMobileHeaderMenu] = useState(false);

  useEffect(() => {
    if (!showAvatarMenu) return;
    const onOutsideMouseDown = (ev: MouseEvent) => {
      const target = ev.target as Node | null;
      if (avatarMenuRef.current && target && !avatarMenuRef.current.contains(target)) {
        setShowAvatarMenu(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setShowAvatarMenu(false);
    };
    window.addEventListener('mousedown', onOutsideMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onOutsideMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showAvatarMenu]);
  const [selfDecorationId, setSelfDecorationId] = useState<DecorationId | null>(null);
  const isNotriSelf = hasNotriAccess(selfProfile.name, {
    isNotri: Boolean(accountUser?.isNotri),
    isNotriPro: Boolean(accountUser?.isNotriPro),
  });
  const isNotriSelfRef = useRef(isNotriSelf);
  isNotriSelfRef.current = isNotriSelf;
  const paymentAccountId = accountUser?.id;
  const handleNotriPayment = useCallback((validUntil: string, tier: 'notri' | 'notri_pro' = 'notri') => {
    const current = accountUserRef.current;
    if (!current || current.id !== paymentAccountId || (current.isNotriPro && tier !== 'notri_pro') ||
        !Number.isFinite(Date.parse(validUntil)) ||
        Date.parse(validUntil) <= Math.max(Date.now(), Date.parse(current.notriExpiresAt || '') || 0)) return;
    setAccountUser(prev => prev && prev.id === paymentAccountId && (!prev.isNotriPro || tier === 'notri_pro')
      ? { ...prev, isNotri: true, isNotriPro: tier === 'notri_pro', notriExpiresAt: validUntil } : prev);
    const token = getAccountSessionToken();
    if (token) socketRef.current?.emit('auth:sync', { token });
  }, [paymentAccountId]);

  // Room Host Exclusivity (only first entrant in a room may select Chủ phòng)
  const [roomHostId, setRoomHostId] = useState<string | null>(null);
  const [roomFirstUserId, setRoomFirstUserId] = useState<string | null>(null);

  // Chibi Idle, Summon Ritual & Chat State
  const [selfIdleVariant, setSelfIdleVariant] = useState<IdleAnimationKind>('calmBreathe');
  const selfIdleVariantRef = useRef<IdleAnimationKind>(selfIdleVariant);
  selfIdleVariantRef.current = selfIdleVariant;
  const isManualIdleLockRef = useRef(false);

  const [targetedUserId, setTargetedUserId] = useState<string | null>(null);
  const [selectedActorId, setSelectedActorId] = useState<string | null>(null);
  const [teleportingIds, setTeleportingIds] = useState<Set<string>>(() => new Set());
  const [castingSummonIds, setCastingSummonIds] = useState<Set<string>>(() => new Set());
  const [easterCelebrations, setEasterCelebrations] = useState<
    Record<string, { eggId: string; xpReward: number; at: number }>
  >({});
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
  const ownBurst = reactions.filter(rx => rx.userId === selfId).at(-1);
  const ownReaction = ownBurst && getReactionOptionById(ownBurst.reactionId);
  const displayedIdle = ownReaction ? getReactionIdle(selfProfile.avatarId, ownReaction) : selfIdleVariant;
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
  const [showAccountAuthModal, setShowAccountAuthModal] = useState(false);
  const [showDriveDrawer, setShowDriveDrawer] = useState(false);
  const [showRoomPanel, setShowRoomPanel] = useState(false);
  const [showRoomDropdown, setShowRoomDropdown] = useState(false);
  const [headerRoomInput, setHeaderRoomInput] = useState('');
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [showGeminiAi, setShowGeminiAi] = useState(false);
  const [showTrendHub, setShowTrendHub] = useState(false);
  const [showStudyChill, setShowStudyChill] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [appSettings, setAppSettings] = useState<AppSettingsState>(() => loadAppSettings());
  const [isFollowTrainActive, setIsFollowTrainActive] = useState(false);

  useEffect(() => {
    applyAppSettingsToDom(appSettings);
  }, [appSettings]);

  // Đoàn Tàu Chibi (Follow Train): smoothly trail behind another online player
  useEffect(() => {
    if (!isFollowTrainActive) return;
    const interval = window.setInterval(() => {
      const others = usersRef.current.filter((u) => u.id !== selfIdRef.current);
      if (others.length === 0) return;
      const leader = others.find((u) => u.id === roomHostId) ?? others[0];
      const dx = leader.x - selfPosRef.current.x;
      const dy = leader.y - selfPosRef.current.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 82) {
        const stopX = leader.x - (dx / dist) * 68;
        const stopY = leader.y - (dy / dist) * 68;
        walkTargetRef.current = { x: stopX, y: stopY };
        setWalkTarget({ x: stopX, y: stopY, id: Date.now() });
      }
    }, 320);
    return () => window.clearInterval(interval);
  }, [isFollowTrainActive, roomHostId]);
  const [isProStudioOpen, setIsProStudioOpen] = useState(false);
  const [isDesignModeOpen, setIsDesignModeOpen] = useState(false);
  const [showDesignConfirmModal, setShowDesignConfirmModal] = useState(false);
  const isDesignModeOpenRef = useRef(false);
  isDesignModeOpenRef.current = isDesignModeOpen;
  const [inSpatialRift, setInSpatialRift] = useState(false);
  const inSpatialRiftRef = useRef(false);
  inSpatialRiftRef.current = inSpatialRift;
  const [riftInitialSnapshot, setRiftInitialSnapshot] = useState<RiftStateSnapshot | null>(null);
  const riftStreamListenersRef = useRef<{
    onFull?: (snap: RiftStateSnapshot) => void;
    onDelta?: (delta: RiftDeltaPacket) => void;
  }>({});
  const riftRawWsRef = useRef<WebSocket | null>(null);
  const riftCloudModeRef = useRef(false);
  const riftPendingResultRef = useRef<((receipt: string | null) => void) | null>(null);
  const riftPingSeqRef = useRef(1);
  const riftPendingPingsRef = useRef<
    Map<
      number,
      {
        started: number;
        timer: number;
        resolve: (res: { rttMs: number; transport: string } | null) => void;
      }
    >
  >(new Map());
  const [riftTransition, setRiftTransition] = useState<{
    direction: 'enter' | 'exit';
    progress: number;
    ready: boolean;
    statusText: string;
  } | null>(null);
  const riftTransitionRef = useRef(riftTransition);
  riftTransitionRef.current = riftTransition;
  const riftReturnPosRef = useRef<{ x: number; y: number }>({
    x: RIFT_RETURN_DEFAULT_X,
    y: RIFT_RETURN_DEFAULT_Y,
  });
  const [editingProArtwork, setEditingProArtwork] = useState<BoardImageItem | null>(null);
  const [spectatingUserId, setSpectatingUserId] = useState<string | null>(null);
  const [proPreviewsByUser, setProPreviewsByUser] = useState<
    Record<string, { dataUrl: string; updatedAt: number; canvasWidth?: number; canvasHeight?: number }>
  >({});
  const [proCursorsByUser, setProCursorsByUser] = useState<Record<string, ProLiveCursorPacket>>({});
  const [proToolStatusByUser, setProToolStatusByUser] = useState<Record<string, ProLiveToolStatus>>({});
  const [proViewersByArtist, setProViewersByArtist] = useState<Record<string, ProLiveViewer[]>>({});
  const [proLiveMessagesByArtist, setProLiveMessagesByArtist] = useState<
    Record<string, ProLiveChatMessage[]>
  >({});
  const [serverNoticeModal, setServerNoticeModal] = useState<{
    kind: 'afk' | 'room-full' | 'bot-blocked' | 'session-replaced';
    title: string;
    message: string;
    retryAfterSec?: number;
  } | null>(null);
  const [reconnectSeed, setReconnectSeed] = useState(0);
  const isProStudioOpenRef = useRef(false);
  isProStudioOpenRef.current = isProStudioOpen;
  const spectatingUserIdRef = useRef<string | null>(null);
  spectatingUserIdRef.current = spectatingUserId;
  const roomDropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showRoomDropdown) return;
    const handleOutside = (e: PointerEvent) => {
      if (roomDropdownRef.current && !roomDropdownRef.current.contains(e.target as Node)) {
        setShowRoomDropdown(false);
      }
    };
    window.addEventListener('pointerdown', handleOutside);
    return () => window.removeEventListener('pointerdown', handleOutside);
  }, [showRoomDropdown]);

  // Networking, 60fps Spatial Transform Store & Physics Refs (zero React re-renders on X:Y movement)
  const spatialStoreRef = useRef<WorldSpatialStore | null>(null);
  if (!spatialStoreRef.current) {
    spatialStoreRef.current = new WorldSpatialStore();
  }
  const spatialStore = spatialStoreRef.current;
  const socketRef = useRef<Socket | null>(null);
  const [isSocketConnected, setIsSocketConnected] = useState(false);
  const [showNetworkTest, setShowNetworkTest] = useState(false);
  const [livePingMs, setLivePingMs] = useState<number | null>(null);
  const [liveNetGrade, setLiveNetGrade] = useState<NetworkQualityGrade>('good');
  const [refluxEntryIntent, setRefluxEntryIntent] = useState<RefluxEntryIntent>('lobby');
  const [roomRefluxSummary, setRoomRefluxSummary] = useState<RefluxLiveSummary | null>(null);
  const cachedRefluxStateRef = useRef<RefluxMatchState | null>(null);
  const handleOpenRefluxArena = useCallback((intent: RefluxEntryIntent) => {
    setRefluxEntryIntent(intent);
    setIsRefluxArenaOpen(true);
  }, []);

  useEffect(() => {
    if (!roomRefluxSummary || isRefluxArenaOpen) return;
    const timer = window.setInterval(() => {
      setRoomRefluxSummary((prev) => {
        if (!prev) return null;
        if (prev.ended || Date.now() - prev.updatedAt > 45_000) {
          cachedRefluxStateRef.current = null;
          return null;
        }
        return prev;
      });
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [roomRefluxSummary, isRefluxArenaOpen]);
  const activeTransport: 'supabase-realtime' | 'socket-io' = useMemo(() => {
    const hasCustomVpsSocket = Boolean(
      (import.meta.env.VITE_VPS_SOCKET_URL ?? '').trim() ||
        (import.meta.env.VITE_VPS_API_URL ?? '').trim()
    );
    return !hasCustomVpsSocket && isSupabaseConfigured() ? 'supabase-realtime' : 'socket-io';
  }, []);

  const emitSocketPing = useCallback((cb: (ok: boolean) => void) => {
    const sock = socketRef.current;
    if (!sock || !sock.connected) {
      cb(false);
      return;
    }
    sock.emit('net:ping', { ts: Date.now() }, (res?: { ok?: boolean }) => {
      cb(Boolean(res?.ok !== false));
    });
  }, []);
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

  // Preload Anva Font catalog once & lazily fetch any custom font referenced on the board
  useEffect(() => {
    void loadAnvaFontCatalog();
    return subscribeAnvaFonts(() => {
      // Trigger lazy FontFace hydration for texts synced before catalog arrived
      setTexts((prev) => [...prev]);
    });
  }, []);

  useEffect(() => {
    const needed = new Set<string>();
    for (const item of texts) {
      if (isAnvaCustomFontId(item.fontFamily)) needed.add(item.fontFamily);
    }
    for (const sh of shapes) {
      if (sh.textStyle && isAnvaCustomFontId(sh.textStyle.fontFamily)) {
        needed.add(sh.textStyle.fontFamily);
      }
    }
    for (const fontId of needed) {
      void ensureAnvaFontLoaded(fontId);
    }
  }, [texts, shapes]);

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

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeFirebaseAuthUser((fbUser) => {
      if (!fbUser) {
        if (accountUserRef.current?.authProvider === 'firebase') {
          setAccountUser(null);
        }
        return;
      }
      if (accountUserRef.current?.firebaseUid === fbUser.uid) {
        return;
      }
      void (async () => {
        try {
          const idToken = await fbUser.getIdToken();
          if (!active) return;
          const synced = await accountSyncFirebaseSession(idToken, selfProfileRef.current.avatarId);
          if (!active) return;
          accountUserRef.current = synced;
          isAdminRef.current = Boolean(synced.isAdmin);
          setAccountUser(synced);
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
                ? {
                    ...u,
                    name: nextProfile.name,
                    avatarId: nextProfile.avatarId,
                    isNotri: Boolean(synced.isNotri) || u.isNotri,
                    isNotriPro: Boolean(synced.isNotriPro) || u.isNotriPro,
                  }
                : u
            )
          );
          if (socketRef.current?.connected) {
            socketRef.current.emit('auth:sync', { token: idToken });
          }
          socketRef.current?.emit('avatar:update', {
            name: nextProfile.name,
            avatarId: nextProfile.avatarId,
          });
        } catch {
          // Ignore transient sync error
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

  const hydrateRoomAssetsForReveal = useCallback(async (snapshot: RoomSnapshot) => {
    const gen = ++mapPreloadGenRef.current;
    const apiBase = getApiBaseUrl();
    setMapLoadProgress(32);
    setMapLoadStatus(
      isRoomSwitchingRef.current
        ? t('Đang đổi khu vực, vui lòng chờ một lát...', 'Switching area, please wait a moment...')
        : t(
            'Đang nạp vật thể, hình ảnh & nhân vật trong bản đồ...',
            'Loading map objects, images & characters...'
          )
    );

    const imageSources = Array.from(
      new Set(
        snapshot.images
          .map((im) => im.src)
          .filter((src): src is string => typeof src === 'string' && src.length > 0)
      )
    );

    const selfChar = getChibiById(selfProfileRef.current.avatarId);
    const peerBaseSprites = snapshot.users.map((u) => getChibiById(u.avatarId).image);
    const selfCoreSprites = [
      selfChar.image,
      ...(selfChar.walkSpriteSheet ? [selfChar.walkSpriteSheet] : []),
      ...(selfChar.walkSprites ?? []),
    ];
    const spriteUrls = Array.from(new Set([...selfCoreSprites, ...peerBaseSprites]));

    const totalAssets = imageSources.length + spriteUrls.length;
    let completed = 0;

    const updateAssetProgress = () => {
      if (mapPreloadGenRef.current !== gen) return;
      completed += 1;
      const ratio = totalAssets > 0 ? completed / totalAssets : 1;
      const pct = Math.min(96, Math.round(35 + ratio * 61));
      setMapLoadProgress(pct);
    };

    const withTimeout = <T,>(promise: Promise<T>, ms: number): Promise<T | null> =>
      new Promise((resolve) => {
        const timer = window.setTimeout(() => resolve(null), ms);
        promise.then(
          (val) => {
            window.clearTimeout(timer);
            resolve(val);
          },
          () => {
            window.clearTimeout(timer);
            resolve(null);
          }
        );
      });

    const imageTasks = imageSources.map((src) =>
      withTimeout(
        resolveProtectedMediaToBitmap(src, apiBase).then((decoded) => {
          decoded?.bitmap?.close?.();
        }),
        3000
      ).finally(updateAssetProgress)
    );

    const spriteTasks = spriteUrls.map((src) =>
      withTimeout(getTransparentSpriteUrl(src), 2200).finally(updateAssetProgress)
    );

    await Promise.all([...imageTasks, ...spriteTasks]);
    if (mapPreloadGenRef.current !== gen) return;

    // Warm up remaining idle/pose sprites for self non-blocking after core assets are ready
    const extraSelfSprites = getAllCharacterSpriteUrls(selfChar).filter(
      (src) => !spriteUrls.includes(src)
    );
    if (extraSelfSprites.length > 0) {
      void Promise.all(extraSelfSprites.map((src) => getTransparentSpriteUrl(src).catch(() => src)));
    }

    // Wait two animation frames so mounted ProtectedImageCanvas elements paint their cached pixels
    await new Promise<void>((resolve) => {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => resolve());
      });
    });
    if (mapPreloadGenRef.current !== gen) return;

    setMapLoadProgress(100);
    setMapLoadStatus(
      isRoomSwitchingRef.current
        ? t('Khu vực đã sẵn sàng!', 'Area ready!')
        : t('Bản đồ đã sẵn sàng!', 'Map ready!')
    );
    setIsMapReady(true);
  }, [t]);

  const handleEntryCharacterDone = useCallback(
    (targetRoomId?: string) => {
      if (entryPhaseRef.current === 'world-loading' || entryPhaseRef.current === 'ready') {
        return;
      }
      const resolvedRoom = normalizeRoomCode(targetRoomId || roomId);
      setIsRoomSwitching(false);
      isRoomSwitchingRef.current = false;
      setWorldLoadSessionKey((k) => k + 1);
      setIsWorldRevealing(false);
      setIsMapReady(false);
      setMapLoadProgress(16);
      setMapLoadStatus(
        t(`Đang kết nối vào phòng ${resolvedRoom}...`, `Connecting to room ${resolvedRoom}...`)
      );
      entryPhaseRef.current = 'world-loading';
      setEntryPhase('world-loading');
      // Pre-cut the chosen character's core sprites in parallel while connecting to the selected room
      const selectedChar = getChibiById(selfProfileRef.current.avatarId);
      const coreSprites = [
        selectedChar.image,
        ...(selectedChar.walkSpriteSheet ? [selectedChar.walkSpriteSheet] : []),
        ...(selectedChar.walkSprites ?? []),
      ];
      if (coreSprites.length > 0) {
        void Promise.all(
          coreSprites.map((src) => getTransparentSpriteUrl(src).catch(() => src))
        );
      }
    },
    [roomId, t]
  );

  // Safety timeout so an offline/broken network never leaves the player stuck on world-loading
  useEffect(() => {
    if (
      entryPhase !== 'world-loading' ||
      isMapReady ||
      pendingPrivateCaptcha ||
      roomPasswordPrompt
    ) {
      return;
    }
    const safetyTimer = window.setTimeout(() => {
      setMapLoadProgress(100);
      setMapLoadStatus(t('Đang mở bản đồ...', 'Opening map...'));
      setIsMapReady(true);
    }, 7500);
    return () => window.clearTimeout(safetyTimer);
  }, [entryPhase, isMapReady, pendingPrivateCaptcha, roomPasswordPrompt, t]);

  // Restore active account session on mount and synchronize it with the live socket
  useEffect(() => {
    let active = true;
    void accountGetCurrentUser().then((restored) => {
      if (!active || !restored) return;
      accountUserRef.current = restored;
      isAdminRef.current = Boolean(restored.isAdmin);
      setAccountUser(restored);
      if (restored.notriStyle) {
        const hydratedStyle = normalizeNotriStyle({
          ...restored.notriStyle,
          customAvatarUrl: restored.customAvatarUrl ?? restored.notriStyle.customAvatarUrl ?? null,
        });
        notriStyleRef.current = hydratedStyle;
        setNotriStyle(hydratedStyle);
        saveNotriStyleToStorage(hydratedStyle);
      }
      void accountGetSocialProfile(restored.id)
        .then((sp) => {
          if (active) setSelfDecorationId(sp.decorationId ?? null);
        })
        .catch(() => {
          /* ignore */
        });
      const token = getAccountSessionToken();
      if (token && socketRef.current?.connected) {
        socketRef.current.emit('auth:sync', { token });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleAccountAuthSuccess = useCallback(
    (loggedInUser: AccountUser) => {
      accountUserRef.current = loggedInUser;
      isAdminRef.current = Boolean(loggedInUser.isAdmin);
      setAccountUser(loggedInUser);
      if (loggedInUser.notriStyle) {
        const hydratedStyle = normalizeNotriStyle({
          ...loggedInUser.notriStyle,
          customAvatarUrl: loggedInUser.customAvatarUrl ?? loggedInUser.notriStyle.customAvatarUrl ?? null,
        });
        notriStyleRef.current = hydratedStyle;
        setNotriStyle(hydratedStyle);
        saveNotriStyleToStorage(hydratedStyle);
      }
      void accountGetSocialProfile(loggedInUser.id)
        .then((sp) => setSelfDecorationId(sp.decorationId ?? null))
        .catch(() => {
          /* ignore */
        });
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
            ? {
                ...u,
                name: nextProfile.name,
                avatarId: nextProfile.avatarId,
                username: loggedInUser.username,
                customAvatarUrl: loggedInUser.customAvatarUrl ?? u.customAvatarUrl ?? null,
                presenceStatus: loggedInUser.presenceStatus ?? 'online',
                bioStatus: loggedInUser.bioStatus ?? null,
                profileBannerColor: loggedInUser.profileBannerColor ?? null,
                profileBorderId: loggedInUser.profileBorderId ?? null,
                isAdmin: Boolean(loggedInUser.isAdmin),
              }
            : u
        )
      );
      const token = getAccountSessionToken();
      if (socketRef.current?.connected) {
        socketRef.current.emit('auth:sync', { token });
        socketRef.current.emit('avatar:update', {
          name: nextProfile.name,
          avatarId: nextProfile.avatarId,
        });
      } else {
        setReconnectSeed((s) => s + 1);
      }
      if (entryPhaseRef.current === 'opening' || entryPhaseRef.current === 'character-select') {
        setShowAccountAuthModal(false);
      }
      showToast(
        loggedInUser.isAdmin
          ? `Đã đăng nhập quản trị viên (@${loggedInUser.username}) — Toàn quyền chỉnh sửa & xóa.`
          : `Đã đăng nhập (@${loggedInUser.username}).`
      );
    },
    [showToast]
  );

  const handleAccountSignOut = useCallback(async () => {
    await accountLogout();
    accountUserRef.current = null;
    isAdminRef.current = false;
    setAccountUser(null);
    setSelfDecorationId(null);
    if (socketRef.current?.connected) {
      socketRef.current.emit('auth:sync', { token: null });
    }
    showToast('Đã đăng xuất.');
  }, [showToast]);

  // Defer live Socket.IO join, 60fps physics loop, and heavy WhiteboardStage DOM until
  // the user selects their room & character (or enters directly with ?skipIntro=1).
  const inWorkspace = entryPhase === 'world-loading' || entryPhase === 'ready';

  useEffect(() => {
    if (!inWorkspace) return;
    let cancelled = false;
    const sampleOnce = async () => {
      if (cancelled || document.hidden) return;
      const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      if (!online) {
        setLivePingMs(null);
        setLiveNetGrade('offline');
        return;
      }
      const rtt = await probeSocketPing(
        socketRef.current?.connected ? emitSocketPing : null,
        assetUrl('/anva-logo.svg'),
        3500
      );
      if (cancelled) return;
      setLivePingMs(rtt);
      setLiveNetGrade(
        evaluateNetworkQuality({
          online,
          avgMs: rtt,
          jitterMs: 0,
          packetLossPct: rtt === null ? 100 : 0,
        })
      );
    };
    const initialTimer = window.setTimeout(() => void sampleOnce(), 1600);
    const intervalId = window.setInterval(() => void sampleOnce(), 20_000);
    const onOnline = () => void sampleOnce();
    const onOffline = () => {
      setLivePingMs(null);
      setLiveNetGrade('offline');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      cancelled = true;
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [emitSocketPing, inWorkspace, isSocketConnected]);

  useEffect(() => {
    const updateRemaining = () => {
      const diff = spamCooldownUntilRef.current - Date.now();
      if (diff <= 0) {
        setSpamCooldownSeconds(0);
        return false;
      }
      setSpamCooldownSeconds(Math.ceil(diff / 1000));
      return true;
    };
    if (!updateRemaining()) return;
    const timer = window.setInterval(() => {
      if (!updateRemaining()) {
        window.clearInterval(timer);
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [spamCooldownUntil]);

  // Connect real-time Socket.IO room when inside workspace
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
            () => ({ ...boardStateRef.current, infoCenter: infoCenterNoticeRef.current }),
            () => lessonTitle
          ) as unknown as Socket)
        : io(getSocketUrl(), {
            transports: ['websocket', 'polling'],
            reconnection: true,
            auth: (cb) => cb({ token: getAccountSessionToken() || undefined }),
          });
    socketRef.current = socket;

    let replacedHandled = false;
    const handleSessionReplaced = (title: string, message: string) => {
      if (replacedHandled) return;
      replacedHandled = true;
      socket.io.opts.reconnection = false;
      if (socket.connected) {
        socket.disconnect();
      }
      setIsSocketConnected(false);
      setServerNoticeModal({
        kind: 'session-replaced',
        title,
        message,
      });
    };

    const tabClaim = claimActiveWorldTab(
      tabInstanceIdRef.current,
      stableClientIdRef.current,
      () =>
        handleSessionReplaced(
          'Phiên đã chuyển sang tab khác',
          'Bạn vừa mở Anva World ở một tab mới nên tab này đã tạm ngắt kết nối để giữ 1 nhân vật duy nhất và giảm tải máy chủ.'
        )
    );

    setProtectedMediaSocketFetcher(
      (mediaId, preferAesGcm) =>
        new Promise((resolve) => {
          if (!socket.connected) {
            resolve(null);
            return;
          }
          const timer = window.setTimeout(() => resolve(null), 8000);
          socket.emit(
            'media:fetch',
            { mediaId, preferAesGcm },
            (res?: {
              ok: boolean;
              mode?: 'aes-gcm' | 'xstream';
              nonceB64?: string;
              salt?: string;
              mimeType?: string;
              body?: Uint8Array | ArrayBuffer;
              error?: string;
            }) => {
              window.clearTimeout(timer);
              resolve(res ?? null);
            }
          );
        })
    );

    const joinRoom = (powSolution?: string) => {
      const curProfile = selfProfileRef.current;
      const pendingAuth =
        pendingRoomJoinAuthRef.current && pendingRoomJoinAuthRef.current.roomId === roomId
          ? pendingRoomJoinAuthRef.current
          : null;
      if (pendingAuth) {
        pendingRoomJoinAuthRef.current = null;
      }
      socket.emit('room:join', {
        roomId,
        clientId: stableClientIdRef.current,
        deviceId: stableClientIdRef.current,
        authToken: getAccountSessionToken() || undefined,
        password: pendingAuth?.password,
        setPassword: pendingAuth?.setPassword,
        captchaToken: pendingAuth?.captchaToken,
        powSolution,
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
          isProDrawing: isProStudioOpenRef.current || isDesignModeOpenRef.current,
          proActivityMode: isDesignModeOpenRef.current
            ? 'design'
            : isProStudioOpenRef.current
            ? 'studio'
            : undefined,
          notriStyle: isNotriSelfRef.current ? notriStyleRef.current : undefined,
        },
      });
    };

    const solveBrowserPowChallenge = async (
      nonce: string,
      difficulty: number
    ): Promise<string | null> => {
      if (!nonce || typeof crypto === 'undefined' || !crypto.subtle) return null;
      const prefix = '0'.repeat(Math.max(1, Math.min(6, Math.floor(difficulty))));
      const encoder = new TextEncoder();
      for (let i = 0; i < 250_000; i += 1) {
        const candidate = i.toString(36);
        const buf = await crypto.subtle.digest('SHA-256', encoder.encode(`${nonce}:${candidate}`));
        const bytes = new Uint8Array(buf);
        let hex = '';
        for (let b = 0; b < 4; b += 1) {
          hex += bytes[b].toString(16).padStart(2, '0');
        }
        if (hex.startsWith(prefix)) return candidate;
      }
      return null;
    };

    socket.on('connect', () => {
      setIsSocketConnected(true);
      joinRoom();
    });

    socket.on('disconnect', () => {
      setIsSocketConnected(false);
    });

    socket.on('server:notification', (delivery: NoticeDelivery) => {
      const message = inboxRef.current.receive(delivery);
      if (message) showToast(message);
    });

    let roomNoticeId = 0;
    const roomNotice = (message: string) => {
      inboxRef.current.receive({ recipientId: null, live: true,
        items: [{ id: `room-${socket.id}-${++roomNoticeId}`, message, kind: 'room', createdAt: Date.now() }] });
      showToast(message);
    };

    socket.on('room:auth-required', (payload: RoomPasswordPromptState) => {
      if (!payload?.roomId) return;
      setRoomPasswordPrompt(payload);
    });

    socket.on(
      'room:captcha-required',
      (payload: { roomId?: string; reason?: string; message?: string }) => {
        const targetCode = payload?.roomId || roomId;
        setPendingPrivateCaptcha({ roomId: targetCode });
        if (payload?.message) {
          showToast(payload.message);
        }
      }
    );

    socket.on('room:password-updated', (payload: { roomId: string; hasPassword: boolean }) => {
      if (!payload) return;
      setIsRoomPasswordProtected(Boolean(payload.hasPassword));
      roomNotice(
        payload.hasPassword
          ? 'Đã cập nhật mật khẩu phòng riêng tư.'
          : 'Đã gỡ mật khẩu phòng riêng tư.'
      );
    });

    socket.on('room:password-error', (payload: { roomId?: string; error?: string }) => {
      if (payload?.error) {
        showToast(payload.error);
      }
    });

    socket.on(
      'room:full',
      (payload: { roomId?: string; currentCount?: number; maxUsers?: number; error?: string }) => {
        const msg =
          payload?.error ||
          `Phòng Public đã đầy (${payload?.currentCount ?? 50}/${payload?.maxUsers ?? 50} người).`;
        if (entryPhaseRef.current === 'world-loading') {
          setIsWorldRevealing(false);
          if (isRoomSwitchingRef.current) {
            const fallback =
              previousJoinedRoomRef.current && previousJoinedRoomRef.current !== roomId
                ? previousJoinedRoomRef.current
                : DEFAULT_PUBLIC_ROOM_ID;
            setIsRoomSwitching(false);
            isRoomSwitchingRef.current = false;
            setIsMapReady(true);
            entryPhaseRef.current = 'ready';
            setEntryPhase('ready');
            if (fallback !== roomId) {
              setRoomId(fallback);
              const url = new URL(window.location.href);
              url.searchParams.set('room', fallback);
              window.history.replaceState({}, '', url.toString());
            }
          } else {
            setIsMapReady(false);
            entryPhaseRef.current = 'character-select';
            setEntryPhase('character-select');
          }
        }
        setServerNoticeModal({
          kind: 'room-full',
          title: 'Phòng Public đã đạt giới hạn 50 người',
          message: msg,
        });
        roomNotice(msg);
      }
    );

    socket.on('server:afk-warning', (payload: { remainingSec?: number }) => {
      const sec = Math.max(1, Number(payload?.remainingSec) || 30);
      roomNotice(
        `Bạn sắp bị ngắt kết nối do không hoạt động (${sec}s). Hãy di chuyển hoặc vẽ để duy trì kết nối.`
      );
    });

    socket.on(
      'server:kicked',
      (payload: { reason?: string; message?: string; blockedUntil?: number | null }) => {
        socket.io.opts.reconnection = false;
        const retrySec =
          typeof payload?.blockedUntil === 'number' && payload.blockedUntil > Date.now()
            ? Math.ceil((payload.blockedUntil - Date.now()) / 1000)
            : undefined;
        const message = payload?.message || 'Bạn đã bị ngắt kết nối khỏi máy chủ do không hoạt động quá 5 phút.';
        roomNotice(message);
        setServerNoticeModal({
          kind: 'afk',
          title: 'Đã ngắt kết nối do không hoạt động',
          message,
          retryAfterSec: retrySec,
        });
      }
    );

    socket.on(
      'server:bot-challenge',
      (payload: { nonce?: string; difficulty?: number }) => {
        if (!payload?.nonce) return;
        void solveBrowserPowChallenge(payload.nonce, Number(payload.difficulty) || 3).then(
          (solution) => {
            if (solution && socket.connected) {
              joinRoom(solution);
            }
          }
        );
      }
    );

    socket.on(
      'server:session-replaced',
      (payload?: { message?: string }) => {
        handleSessionReplaced(
          'Phiên đã chuyển sang tab/thiết bị khác',
          payload?.message ||
            'Tài khoản hoặc phiên của bạn vừa được mở ở tab/thiết bị khác. Tab này đã tạm ngắt kết nối để giữ 1 nhân vật duy nhất.'
        );
      }
    );

    socket.on(
      'server:bot-blocked',
      (payload: { reason?: string; retryAfterSec?: number; message?: string }) => {
        socket.io.opts.reconnection = false;
        const message = payload?.message || 'Kết nối tạm thời bị giới hạn do vào phòng liên tục nhưng không hoạt động.';
        roomNotice(message);
        setServerNoticeModal({
          kind: 'bot-blocked',
          title: 'Tạm giới hạn kết nối chống bot',
          message,
          retryAfterSec: payload?.retryAfterSec,
        });
      }
    );

    const clearProSessionForArtist = (artistId: string) => {
      setProPreviewsByUser((prev) => {
        if (!(artistId in prev)) return prev;
        const next = { ...prev };
        delete next[artistId];
        return next;
      });
      setProCursorsByUser((prev) => {
        if (!(artistId in prev)) return prev;
        const next = { ...prev };
        delete next[artistId];
        return next;
      });
      setProToolStatusByUser((prev) => {
        if (!(artistId in prev)) return prev;
        const next = { ...prev };
        delete next[artistId];
        return next;
      });
      setProViewersByArtist((prev) => {
        if (!(artistId in prev)) return prev;
        const next = { ...prev };
        delete next[artistId];
        return next;
      });
      setProLiveMessagesByArtist((prev) => {
        if (!(artistId in prev)) return prev;
        const next = { ...prev };
        delete next[artistId];
        return next;
      });
    };

    socket.on(
      'pro:status-changed',
      (payload: { userId?: string; active?: boolean; mode?: 'studio' | 'design' }) => {
        if (!payload?.userId) return;
        const targetId = payload.userId;
        const active = Boolean(payload.active);
        const mode = payload.mode === 'design' ? 'design' : 'studio';
        setUsers((prev) =>
          prev.map((u) =>
            u.id === targetId
              ? {
                  ...u,
                  isProDrawing: active,
                  proActivityMode: active ? mode : undefined,
                }
              : u
          )
        );
        if (!active) {
          clearProSessionForArtist(targetId);
          if (spectatingUserIdRef.current === targetId) {
            setSpectatingUserId(null);
            showToast(
              mode === 'design'
                ? 'Designer đã rời Anva Design.'
                : 'Artist đã rời Anva Studio.'
            );
          }
        }
      }
    );

    socket.on('pro:session-ended', (payload: { artistId?: string }) => {
      if (!payload?.artistId) return;
      const artistId = payload.artistId;
      clearProSessionForArtist(artistId);
      if (spectatingUserIdRef.current === artistId) {
        setSpectatingUserId(null);
        showToast('Phiên vẽ chuyên nghiệp đã kết thúc.');
      }
    });

    socket.on(
      'pro:preview',
      (payload: {
        userId?: string;
        dataUrl?: string;
        updatedAt?: number;
        canvasWidth?: number;
        canvasHeight?: number;
      }) => {
        // Mute heavy hidden whiteboard Pro previews while inside full-screen Rift to prevent JS main-thread stalls
        if (inSpatialRiftRef.current) return;
        if (!payload?.userId || typeof payload.dataUrl !== 'string') return;
        setProPreviewsByUser((prev) => ({
          ...prev,
          [payload.userId!]: {
            dataUrl: payload.dataUrl!,
            updatedAt: Number(payload.updatedAt) || Date.now(),
            canvasWidth:
              typeof payload.canvasWidth === 'number' && payload.canvasWidth > 0
                ? payload.canvasWidth
                : prev[payload.userId!]?.canvasWidth,
            canvasHeight:
              typeof payload.canvasHeight === 'number' && payload.canvasHeight > 0
                ? payload.canvasHeight
                : prev[payload.userId!]?.canvasHeight,
          },
        }));
      }
    );

    socket.on(
      'pro:cursor',
      (payload: (ProLiveCursorPacket & { userId?: string }) | undefined) => {
        if (inSpatialRiftRef.current) return;
        if (!payload?.userId) return;
        const artistId = payload.userId;
        setProCursorsByUser((prev) => ({
          ...prev,
          [artistId]: {
            xNorm: payload.xNorm,
            yNorm: payload.yNorm,
            visible: Boolean(payload.visible),
            isDrawing: Boolean(payload.isDrawing),
            sizeNorm: payload.sizeNorm,
            color: payload.color,
            isEraser: Boolean(payload.isEraser),
            toolStatus: payload.toolStatus,
          },
        }));
        if (payload.toolStatus) {
          setProToolStatusByUser((prev) => ({
            ...prev,
            [artistId]: payload.toolStatus!,
          }));
        }
      }
    );

    socket.on(
      'pro:viewers-updated',
      (payload: { artistId?: string; viewers?: ProLiveViewer[] }) => {
        if (!payload?.artistId || !Array.isArray(payload.viewers)) return;
        setProViewersByArtist((prev) => ({
          ...prev,
          [payload.artistId!]: payload.viewers!,
        }));
      }
    );

    socket.on('pro:live-chat-message', (msg: ProLiveChatMessage) => {
      if (!msg?.id || !msg.artistId) return;
      setProLiveMessagesByArtist((prev) => {
        const list = prev[msg.artistId] ?? [];
        if (list.some((m) => m.id === msg.id)) return prev;
        return {
          ...prev,
          [msg.artistId]: [...list.slice(-79), msg],
        };
      });
    });

    socket.on(
      'spam:cooldown',
      (payload: { scope?: 'chat' | 'reaction'; cooldownUntil?: number; remainingMs?: number }) => {
        if (!payload) return;
        const targetUntil = Math.max(
          Number(payload.cooldownUntil) || 0,
          Date.now() + Math.max(1000, Number(payload.remainingMs) || 10000)
        );
        spamCooldownUntilRef.current = targetUntil;
        setSpamCooldownUntil(targetUntil);
        setSpamCooldownSeconds(Math.max(1, Math.ceil((targetUntil - Date.now()) / 1000)));
      }
    );

    socket.on('notri:membership', (membership: Pick<AccountUser, 'id' | 'isNotri' | 'isNotriPro' | 'notriExpiresAt'>) => {
      setAccountUser(prev => prev && prev.id === membership.id ? { ...prev, ...membership } : prev);
    });

    socket.on('user:xp-updated', (payload: { userId?: string; xp?: number }) => {
      if (!payload?.userId || typeof payload.xp !== 'number' || !Number.isFinite(payload.xp)) return;
      const nextXp = payload.xp;
      setAccountUser((prev) => (prev && prev.id === payload.userId ? { ...prev, xp: nextXp } : prev));
      setUsers((prev) =>
        prev.map((u) => (u.id === payload.userId ? { ...u, xp: nextXp } : u))
      );
    });

    socket.on(
      'room:state',
      (payload: {
        selfId: string;
        hasPassword?: boolean;
        dailyImageQuota?: DailyImageQuota;
        avatarUpdatedAt?: number | null;
        snapshot: RoomSnapshot;
      }) => {
      setSelfId(payload.selfId);
      setRoomPasswordPrompt(null);
      setServerNoticeModal(null);
      setIsRoomPasswordProtected(Boolean(payload.hasPassword));
      if (payload.dailyImageQuota) {
        dailyImageQuotaRef.current = payload.dailyImageQuota;
        setDailyImageQuota(payload.dailyImageQuota);
      }
      if (payload.avatarUpdatedAt !== undefined) {
        setSelfAvatarUpdatedAt(payload.avatarUpdatedAt);
      }
      if (isProStudioOpenRef.current || isDesignModeOpenRef.current) {
        socket.emit('pro:status', {
          active: true,
          mode: isDesignModeOpenRef.current ? 'design' : 'studio',
        });
      }
      previousJoinedRoomRef.current = payload.snapshot.roomId || roomId;
      setRoomHostId(payload.snapshot.hostId ?? null);
      setRoomFirstUserId(payload.snapshot.firstUserId ?? null);
      setRoomMusicState(payload.snapshot.musicState ?? null);
      const serverSelf = payload.snapshot.users.find((u) => u.id === payload.selfId);
      if (serverSelf) {
        if (serverSelf.notriStyle) {
          const syncedStyle = normalizeNotriStyle(serverSelf.notriStyle);
          notriStyleRef.current = syncedStyle;
          setNotriStyle(syncedStyle);
          saveNotriStyleToStorage(syncedStyle);
        }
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
      spatialStore.hideAllRemoteCursors();
      spatialStore.syncRoster(payload.snapshot.users, payload.selfId);
      if (cursorVisibilityRef.current !== 'off') {
        socket.emit('cursor:visibility', { mode: cursorVisibilityRef.current });
      }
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
      const nextInfoCenter = sanitizeInfoCenterNotice(payload.snapshot.infoCenter);
      infoCenterNoticeRef.current = nextInfoCenter;
      setInfoCenterNotice(nextInfoCenter);
      setUsers(payload.snapshot.users);
      setTargetedUserId(payload.snapshot.targetedUserId ?? null);
      setChatMessages(payload.snapshot.chatMessages ?? []);
      setImageInteractions(payload.snapshot.imageInteractions ?? {});
      setStrokeGroupModerations(payload.snapshot.strokeGroupModerations ?? {});
      setProPreviewsByUser({});
      setProCursorsByUser({});
      setProToolStatusByUser({});
      setProViewersByArtist({});
      setProLiveMessagesByArtist({});
      setSpectatingUserId(null);
      setReportingImage(null);
      setPrivateRoomDirty(false);
      setAvailableLocalDraft(null);
      void hydrateRoomAssetsForReveal(payload.snapshot);
      socket.emit('reflux:sync-request', { intent: 'badge' });

      const joinedCode = payload.snapshot.roomId || roomId;
      if (
        pendingHydrateDocRef.current &&
        pendingHydrateDocRef.current.roomId === joinedCode &&
        !isPublicRoom(joinedCode)
      ) {
        const docToLoad = pendingHydrateDocRef.current.doc;
        pendingHydrateDocRef.current = null;
        const nextBarriers = docToLoad.barriers ?? [];
        setLessonTitle(docToLoad.title);
        boardStateRef.current = {
          strokes: docToLoad.strokes,
          texts: docToLoad.texts,
          images: docToLoad.images,
          shapes: docToLoad.shapes,
          barriers: nextBarriers,
        };
        setStrokes(docToLoad.strokes);
        setTexts(docToLoad.texts);
        setImages(docToLoad.images);
        setShapes(docToLoad.shapes);
        const hydratedInfoCenter = sanitizeInfoCenterNotice(docToLoad.infoCenter);
        infoCenterNoticeRef.current = hydratedInfoCenter;
        setInfoCenterNotice(hydratedInfoCenter);
        setBarriers(nextBarriers);
        socket.emit('board:replace', {
          title: docToLoad.title,
          strokes: docToLoad.strokes,
          texts: docToLoad.texts,
          images: docToLoad.images,
          shapes: docToLoad.shapes,
          barriers: nextBarriers,
          infoCenter: hydratedInfoCenter,
        });
      } else if (
        !isPublicRoom(joinedCode) &&
        !hasMeaningfulBoardContent(payload.snapshot)
      ) {
        void loadPrivateRoomDraft(joinedCode).then((draft) => {
          if (draft && draft.roomId === joinedCode && hasMeaningfulBoardContent(draft.document)) {
            setAvailableLocalDraft(draft);
          }
        });
      }
    });

    socket.on('room:title', (title: string) => setLessonTitle(title));

    socket.on('stroke:add', (stroke: StrokeItem) => {
      setStrokes((prev) => (prev.some((s) => s.id === stroke.id) ? prev : [...prev, stroke]));
    });

    socket.on('stroke:update', (stroke: StrokeItem) => {
      setStrokes((prev) => prev.map((s) => (s.id === stroke.id ? stroke : s)));
    });

    socket.on('stroke:delete', (strokeId: string) => {
      setStrokes((prev) => prev.filter((s) => s.id !== strokeId));
    });

    socket.on('stroke:delete-batch', (payload: { ids?: string[] }) => {
      if (!payload?.ids || payload.ids.length === 0) return;
      const idSet = new Set(payload.ids);
      setStrokes((prev) => {
        const next = prev.filter((s) => !idSet.has(s.id));
        boardStateRef.current = { ...boardStateRef.current, strokes: next };
        return next;
      });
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
      setImages((prev) => {
        const existing = prev.find((im) => im.id === item.id);
        if (existing && existing.src && item.src && existing.src !== item.src) {
          aliasLocalProtectedMedia(existing.src, item.src);
        }
        const next = existing
          ? prev.map((im) => (im.id === item.id ? item : im))
          : [...prev, item];
        boardStateRef.current = { ...boardStateRef.current, images: next };
        return next;
      });
    });

    socket.on(
      'image:rejected',
      (payload: { rejectedId?: string; reason?: string; message?: string }) => {
        if (payload?.rejectedId) {
          setImages((prev) => {
            const next = prev.filter((im) => im.id !== payload.rejectedId);
            boardStateRef.current = { ...boardStateRef.current, images: next };
            return next;
          });
          setSelectedObjectRef((prev) =>
            prev?.kind === 'image' && prev.id === payload.rejectedId ? null : prev
          );
        }
        roomNotice(
          payload?.message ||
            'Không thể tải hình ảnh lên phòng. Vui lòng thử lại với tệp khác.'
        );
      }
    );

    socket.on('image:delete', (id: string) => {
      setImages((prev) => {
        const next = prev.filter((im) => im.id !== id);
        boardStateRef.current = { ...boardStateRef.current, images: next };
        return next;
      });
      setImageInteractions((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setSelectedObjectRef((prev) => (prev?.kind === 'image' && prev.id === id ? null : prev));
      setReportingImage((prev) => (prev?.id === id ? null : prev));
    });

    socket.on('image:quota-updated', (quota: DailyImageQuota) => {
      if (!quota) return;
      dailyImageQuotaRef.current = quota;
      setDailyImageQuota(quota);
    });

    socket.on(
      'image:daily-limit-reached',
      (payload: {
        rejectedId?: string;
        used?: number;
        limit?: number;
        windowType?: DailyImageQuota['windowType'];
        resetAt?: number | null;
        canUpgrade?: boolean;
        message?: string;
      }) => {
        if (payload?.rejectedId) {
          setImages((prev) => {
            const next = prev.filter((im) => im.id !== payload.rejectedId);
            boardStateRef.current = { ...boardStateRef.current, images: next };
            return next;
          });
          setSelectedObjectRef((prev) =>
            prev?.kind === 'image' && prev.id === payload.rejectedId ? null : prev
          );
        }
        const limit = payload?.limit ?? REGULAR_DAILY_IMAGE_LIMIT;
        const used = payload?.used ?? limit;
        const nextQuota: DailyImageQuota = {
          used,
          limit,
          unlimited: false,
          windowType: payload?.windowType,
          resetAt: payload?.resetAt ?? null,
          isPrivateRoom: false,
        };
        dailyImageQuotaRef.current = nextQuota;
        setDailyImageQuota(nextQuota);
        const msg =
          payload?.message ||
          `Bạn đã đạt hạn mức ${limit} ảnh ở phòng Public. Nâng cấp NOTRI hoặc tạo phòng riêng để đăng thêm ảnh!`;
        roomNotice(msg);
        const canOfferUpgrade =
          payload?.canUpgrade !== false && !accountUserRef.current?.isNotriPro;
        if (canOfferUpgrade) {
          setNotriUpgradeReason(msg);
          setShowNotriUpgradeModal(true);
        }
      }
    );

    socket.on(
      'image:nsfw-blocked',
      (payload: { rejectedId?: string; message?: string }) => {
        if (payload?.rejectedId) {
          setImages((prev) => {
            const next = prev.filter((im) => im.id !== payload.rejectedId);
            boardStateRef.current = { ...boardStateRef.current, images: next };
            return next;
          });
          setSelectedObjectRef((prev) =>
            prev?.kind === 'image' && prev.id === payload.rejectedId ? null : prev
          );
        }
        roomNotice(
          payload?.message ||
            'Ảnh có dấu hiệu nội dung nhạy cảm (NSFW / 18+) và đã bị bộ lọc tự động từ chối.'
        );
      }
    );

    socket.on('image:interaction-updated', (state: ImageInteractionState) => {
      if (!state || typeof state.imageId !== 'string') return;
      setImageInteractions((prev) => ({
        ...prev,
        [state.imageId]: state,
      }));
    });

    socket.on('rift:state', (snap: RiftStateSnapshot) => {
      if (!snap) return;
      if (inSpatialRiftRef.current || riftTransitionRef.current?.direction === 'enter') {
        riftStreamListenersRef.current.onFull?.(snap);
      }
    });

    socket.on('rift:delta', (delta: RiftDeltaPacket) => {
      if (!delta) return;
      if (inSpatialRiftRef.current || riftTransitionRef.current?.direction === 'enter') {
        riftStreamListenersRef.current.onDelta?.(delta);
      }
    });

    socket.on('stroke-group:moderation-updated', (state: StrokeGroupModerationState) => {
      if (!state || typeof state.groupId !== 'string') return;
      setStrokeGroupModerations((prev) => ({
        ...prev,
        [state.groupId]: state,
      }));
    });

    socket.on(
      'stroke-group:moderation-deleted',
      (payload: { groupId?: string; ids?: string[] }) => {
        const deletedGroupId = payload?.groupId;
        const deletedIds = Array.isArray(payload?.ids) ? payload.ids : [];
        if (deletedIds.length > 0) {
          const idSet = new Set(deletedIds);
          setStrokes((prev) => {
            const next = prev.filter((s) => !idSet.has(s.id));
            boardStateRef.current = { ...boardStateRef.current, strokes: next };
            return next;
          });
          setSelectedObjectRef((prev) =>
            prev?.kind === 'stroke' && idSet.has(prev.id) ? null : prev
          );
        }
        if (deletedGroupId) {
          setStrokeGroupModerations((prev) => {
            if (!(deletedGroupId in prev)) return prev;
            const next = { ...prev };
            delete next[deletedGroupId];
            return next;
          });
          roomNotice('Nhóm nét vẽ đã bị xóa theo bình chọn của phòng.');
        }
      }
    );

    socket.on('image:moderation-deleted', (payload: { imageId?: string }) => {
      const deletedId = payload?.imageId;
      if (deletedId) {
        setImages((prev) => {
          const next = prev.filter((im) => im.id !== deletedId);
          boardStateRef.current = { ...boardStateRef.current, images: next };
          return next;
        });
        setImageInteractions((prev) => {
          if (!(deletedId in prev)) return prev;
          const next = { ...prev };
          delete next[deletedId];
          return next;
        });
        setSelectedObjectRef((prev) =>
          prev?.kind === 'image' && prev.id === deletedId ? null : prev
        );
        setReportingImage((prev) => (prev?.id === deletedId ? null : prev));
      }
      roomNotice('Một hình ảnh đã bị xóa theo bình chọn của phòng.');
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

    socket.on('barrier:locked', (payload: { rejectedId?: string; message?: string }) => {
      if (payload?.rejectedId) {
        setBarriers((prev) => {
          const next = prev.filter((b) => b.id !== payload.rejectedId);
          boardStateRef.current = { ...boardStateRef.current, barriers: next };
          return next;
        });
      }
      showToast(payload?.message || BARRIER_LOCKED_NOTICE);
    });

    socket.on('barrier:limit-reached', (payload: { max?: number; rejectedId?: string }) => {
      if (payload?.rejectedId) {
        setBarriers((prev) => {
          const next = prev.filter((b) => b.id !== payload.rejectedId);
          boardStateRef.current = { ...boardStateRef.current, barriers: next };
          return next;
        });
      }
      const limit = payload?.max ?? ANVA_CONFIG.roomTools.maxBarriersPerUser;
      showToast(
        `Mỗi người chỉ được tạo tối đa ${limit} kết giới trong mỗi phòng. Hãy xóa kết giới cũ trước.`
      );
    });

    socket.on('board:clear', () => {
      setStrokes([]);
      setTexts([]);
      setImages([]);
      setShapes([]);
      setBarriers([]);
      setImageInteractions({});
      setStrokeGroupModerations({});
      setReportingImage(null);
    });

    socket.on('board:clear-author', (authorId: string) => {
      setStrokes((prev) => prev.filter((s) => s.authorId !== authorId));
      setTexts((prev) => prev.filter((t) => t.authorId !== authorId));
      setImages((prev) => {
        const removedIds = new Set(prev.filter((im) => im.authorId === authorId).map((im) => im.id));
        if (removedIds.size > 0) {
          setImageInteractions((mapPrev) => {
            const next = { ...mapPrev };
            for (const rid of removedIds) delete next[rid];
            return next;
          });
        }
        return prev.filter((im) => im.authorId !== authorId);
      });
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
        infoCenter?: InfoCenterNotice | null;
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
        if ('infoCenter' in payload) {
          const nextInfoCenter = sanitizeInfoCenterNotice(payload.infoCenter);
          infoCenterNoticeRef.current = nextInfoCenter;
          setInfoCenterNotice(nextInfoCenter);
        }
      }
    );

    socket.on('info-center:updated', (notice: InfoCenterNotice | null) => {
      const clean = sanitizeInfoCenterNotice(notice);
      infoCenterNoticeRef.current = clean;
      setInfoCenterNotice(clean);
    });

    socket.on('reflux:presence', (summary: RefluxLiveSummary | null) => {
      if (!summary || summary.ended) {
        cachedRefluxStateRef.current = null;
        setRoomRefluxSummary(null);
        return;
      }
      setRoomRefluxSummary(summary);
    });

    socket.on('reflux:state', (incoming: RefluxMatchState | null) => {
      if (!incoming || !incoming.matchId) return;
      cachedRefluxStateRef.current = incoming;
      setRoomRefluxSummary(buildLiveSummary(incoming));
    });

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
        spatialStore.hideRemoteCursor(payload.userId);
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

    // Lightweight volatile cursor packet (direct DOM update, ZERO React re-renders; gated by mutual visibility)
    socket.on('cursor:moved', (packet: { id: string; x: number; y: number }) => {
      if (inSpatialRiftRef.current) return;
      if (!packet || packet.id === selfIdRef.current) return;
      if (cursorVisibilityRef.current === 'off') return;
      spatialStore.applyRemoteCursor(packet.id, packet.x, packet.y);
    });

    socket.on('cursor:hide', (packet: { id: string }) => {
      if (!packet?.id) return;
      spatialStore.hideRemoteCursor(packet.id);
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
      if (!msg.musicAnnouncement && !msg.easterEggAnnouncement) {
        showCharacterChatBubble(msg);
      }
    });

    socket.on(
      'easter:feedback',
      (payload: {
        ok?: boolean;
        message?: string;
        xp?: number;
        unlockedEggIds?: string[];
      }) => {
        if (payload?.ok && Array.isArray(payload.unlockedEggIds)) {
          const nextEggs = payload.unlockedEggIds;
          setAccountUser((prev) =>
            prev
              ? {
                  ...prev,
                  easterEggIds: nextEggs,
                  ...(typeof payload.xp === 'number' && Number.isFinite(payload.xp)
                    ? { xp: payload.xp }
                    : {}),
                }
              : prev
          );
        }
        if (payload?.message) {
          showToast(payload.message);
        }
      }
    );

    socket.on(
      'easter:unlocked',
      (payload: {
        userId?: string;
        eggId?: string;
        xpReward?: number;
      }) => {
        if (!payload?.userId || !payload?.eggId) return;
        const targetId = payload.userId;
        const at = Date.now();
        setEasterCelebrations((prev) => ({
          ...prev,
          [targetId]: { eggId: payload.eggId!, xpReward: payload.xpReward ?? 0, at },
        }));
        window.setTimeout(() => {
          setEasterCelebrations((prev) => {
            if (prev[targetId]?.at !== at) return prev;
            const next = { ...prev };
            delete next[targetId];
            return next;
          });
        }, 4600);
      }
    );

    socket.on('music:state', (nextMusic: RoomMusicState) => {
      setRoomMusicState(nextMusic ?? null);
    });

    socket.on('chat:cleared', () => {
      setChatMessages([]);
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
      tabClaim.dispose();
      setProtectedMediaSocketFetcher(null);
      socket.disconnect();
      socketRef.current = null;
      setIsSocketConnected(false);
    };
  }, [
    inWorkspace,
    hydrateRoomAssetsForReveal,
    reconnectSeed,
    roomId,
    showCharacterChatBubble,
    showToast,
    spatialStore,
    triggerMagicCircleFx,
    triggerTeleportFx,
  ]);

  // Broadcast self live creative status whenever Anva Studio or Anva Design opens or closes
  const isIsolatedCreativeOpen = isProStudioOpen || isDesignModeOpen;
  useEffect(() => {
    const activeMode: 'studio' | 'design' = isDesignModeOpen ? 'design' : 'studio';
    setUsers((prev) =>
      prev.map((u) =>
        u.id === selfId
          ? {
              ...u,
              isProDrawing: isIsolatedCreativeOpen,
              proActivityMode: isIsolatedCreativeOpen ? activeMode : undefined,
            }
          : u
      )
    );
    if (!isIsolatedCreativeOpen && selfId) {
      setProViewersByArtist((prev) => {
        if (!(selfId in prev)) return prev;
        const next = { ...prev };
        delete next[selfId];
        return next;
      });
      setProLiveMessagesByArtist((prev) => {
        if (!(selfId in prev)) return prev;
        const next = { ...prev };
        delete next[selfId];
        return next;
      });
    }
    if (socketRef.current?.connected) {
      socketRef.current.emit('pro:status', {
        active: isIsolatedCreativeOpen,
        mode: activeMode,
      });
    }
  }, [isIsolatedCreativeOpen, isDesignModeOpen, selfId]);

  const handleCloseSpectate = useCallback(() => {
    const prevTarget = spectatingUserIdRef.current;
    if (prevTarget) {
      socketRef.current?.emit('pro:spectate-leave', { targetUserId: prevTarget });
    }
    setSpectatingUserId(null);
  }, []);

  const handleSpectateProUser = useCallback(
    (targetUserId: string) => {
      if (!targetUserId) return;
      if (targetUserId === selfId) {
        handleCloseSpectate();
        if (isDesignModeOpenRef.current) setIsDesignModeOpen(true);
        else setIsProStudioOpen(true);
        return;
      }
      if (spectatingUserIdRef.current && spectatingUserIdRef.current !== targetUserId) {
        socketRef.current?.emit('pro:spectate-leave', {
          targetUserId: spectatingUserIdRef.current,
        });
      }
      setIsProStudioOpen(false);
      setIsDesignModeOpen(false);
      setSpectatingUserId(targetUserId);
      socketRef.current?.emit(
        'pro:spectate',
        { targetUserId },
        (res?: {
          ok?: boolean;
          userId?: string;
          dataUrl?: string | null;
          updatedAt?: number | null;
          canvasWidth?: number;
          canvasHeight?: number;
          cursor?: ProLiveCursorPacket | null;
          toolStatus?: ProLiveToolStatus | null;
          viewers?: ProLiveViewer[];
          messages?: ProLiveChatMessage[];
        }) => {
          if (!res?.ok || !res.userId) return;
          const artistId = res.userId;
          if (typeof res.dataUrl === 'string' && res.dataUrl.length > 0) {
            setProPreviewsByUser((prev) => ({
              ...prev,
              [artistId]: {
                dataUrl: res.dataUrl!,
                updatedAt: Number(res.updatedAt) || Date.now(),
                canvasWidth: res.canvasWidth,
                canvasHeight: res.canvasHeight,
              },
            }));
          }
          if (res.cursor) {
            setProCursorsByUser((prev) => ({ ...prev, [artistId]: res.cursor! }));
          }
          if (res.toolStatus) {
            setProToolStatusByUser((prev) => ({ ...prev, [artistId]: res.toolStatus! }));
          }
          if (Array.isArray(res.viewers)) {
            setProViewersByArtist((prev) => ({ ...prev, [artistId]: res.viewers! }));
          }
          if (Array.isArray(res.messages)) {
            setProLiveMessagesByArtist((prev) => ({ ...prev, [artistId]: res.messages! }));
          }
        }
      );
    },
    [handleCloseSpectate, selfId]
  );

  const handleProPreviewSnapshot = useCallback(
    (dataUrl: string, canvasWidth?: number, canvasHeight?: number) => {
      if (!dataUrl) return;
      socketRef.current?.emit('pro:preview', { dataUrl, canvasWidth, canvasHeight });
    },
    []
  );

  const handleProCursorUpdate = useCallback((packet: ProLiveCursorPacket) => {
    socketRef.current?.emit('pro:cursor', packet);
  }, []);

  const handleSendProLiveChat = useCallback((artistId: string, text: string) => {
    const clean = text.trim();
    if (!artistId || !clean) return;
    socketRef.current?.emit('pro:live-chat', {
      artistId,
      id: `plc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text: clean,
    });
  }, []);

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
    const allowedMicOn = isPrivateRoomRef.current ? micOn : false;
    const allowedLevel = isPrivateRoomRef.current ? level : 0;
    setUsers((prev) =>
      prev.map((u) =>
        u.id === selfIdRef.current
          ? { ...u, isMicOn: allowedMicOn, audioLevel: allowedLevel }
          : u
      )
    );
    socketRef.current?.emit('avatar:update', {
      isMicOn: allowedMicOn,
      audioLevel: allowedLevel,
    });
  }, []);

  const voice = useVoiceChat({
    socket: socketRef.current,
    remoteUserIds,
    enabled: isPrivateRoom && entryPhase === 'ready',
    onAudioLevelChange: handleVoiceAudioLevel,
  });

  const performSwitchRoom = useCallback(
    (nextRoomRaw: string, options?: SwitchRoomOptions) => {
      const normalized = normalizeRoomCode(nextRoomRaw);
      if (isPublicRoom(normalized) && voice.isMicOn) {
        voice.stopMic();
      }
      if (!roomPasswordPrompt) {
        previousJoinedRoomRef.current = roomId;
      }
      pendingRoomJoinAuthRef.current = options
        ? {
            roomId: normalized,
            password: options.password,
            setPassword: options.setPassword,
            captchaToken: options.captchaToken,
          }
        : null;
      setRoomPasswordPrompt(null);
      setPendingPrivateCaptcha(null);
      setIsRoomPasswordProtected(false);
      setPrivateRoomDirty(false);
      setAvailableLocalDraft(null);
      setPendingLeaveAction(null);
      setLeaveOverwritePrompt(null);
      setLeaveError(null);
      setPendingSummon(null);
      setSelectedObjectRef(null);
      undoStackRef.current = [];
      redoStackRef.current = [];
      setUndoCount(0);
      setRedoCount(0);

      // Trigger Transition #2 (world-load) whenever switching to a different room while already in world
      if (
        normalized !== roomId &&
        (entryPhaseRef.current === 'ready' || isRoomSwitchingRef.current)
      ) {
        setIsRoomSwitching(true);
        isRoomSwitchingRef.current = true;
        setWorldLoadSessionKey((k) => k + 1);
        setIsWorldRevealing(false);
        setIsMapReady(false);
        setMapLoadProgress(16);
        setMapLoadStatus(
          t('Đang đổi khu vực, vui lòng chờ một lát...', 'Switching area, please wait a moment...')
        );
        entryPhaseRef.current = 'world-loading';
        setEntryPhase('world-loading');
      }

      setRoomId(normalized);
      const url = new URL(window.location.href);
      url.searchParams.set('room', normalized);
      window.history.replaceState({}, '', url.toString());
    },
    [roomId, roomPasswordPrompt, t, voice]
  );

  const switchToRoom = useCallback(
    (nextRoomRaw: string, options?: SwitchRoomOptions) => {
      const normalized = normalizeRoomCode(nextRoomRaw);
      if (
        isPrivateRoomRef.current &&
        privateRoomDirtyRef.current &&
        normalized !== roomId &&
        hasMeaningfulBoardContent(boardStateRef.current)
      ) {
        setPendingLeaveAction({ nextRoom: normalized, options });
        setLeaveOverwritePrompt(null);
        setLeaveError(null);
        return;
      }
      if (!isPublicRoom(normalized) && options?.isCreatePrivate && !options.captchaToken) {
        setPendingPrivateCaptcha({
          roomId: normalized,
          setPassword: options.setPassword,
          password: options.password,
        });
        return;
      }
      performSwitchRoom(normalized, options);
    },
    [performSwitchRoom, roomId]
  );

  const handlePrivateCaptchaVerified = useCallback(
    (captchaToken: string) => {
      if (!pendingPrivateCaptcha) return;
      const target = pendingPrivateCaptcha;
      setPendingPrivateCaptcha(null);

      if (target.roomId === roomId && socketRef.current?.connected) {
        const curProfile = selfProfileRef.current;
        socketRef.current.emit('room:join', {
          roomId: target.roomId,
          clientId: stableClientIdRef.current,
          deviceId: stableClientIdRef.current,
          authToken: getAccountSessionToken() || undefined,
          password: target.password,
          setPassword: target.setPassword,
          captchaToken,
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
        return;
      }

      performSwitchRoom(target.roomId, {
        password: target.password,
        setPassword: target.setPassword,
        captchaToken,
      });
    },
    [pendingPrivateCaptcha, performSwitchRoom, roomId]
  );

  const handleCancelPrivateCaptcha = useCallback(() => {
    const cancelledTarget = pendingPrivateCaptcha;
    setPendingPrivateCaptcha(null);
    if (entryPhaseRef.current === 'world-loading' && !isRoomSwitchingRef.current) {
      setIsWorldRevealing(false);
      setIsMapReady(false);
      entryPhaseRef.current = 'character-select';
      setEntryPhase('character-select');
      setRoomId(DEFAULT_PUBLIC_ROOM_ID);
      const url = new URL(window.location.href);
      url.searchParams.set('room', DEFAULT_PUBLIC_ROOM_ID);
      window.history.replaceState({}, '', url.toString());
      return;
    }
    if (cancelledTarget && cancelledTarget.roomId === roomId && !isPublicRoom(roomId)) {
      const fallback =
        previousJoinedRoomRef.current && previousJoinedRoomRef.current !== roomId
          ? previousJoinedRoomRef.current
          : DEFAULT_PUBLIC_ROOM_ID;
      performSwitchRoom(fallback);
    }
  }, [pendingPrivateCaptcha, performSwitchRoom, roomId]);

  const handleSubmitRoomPassword = useCallback((targetRoomId: string, password: string) => {
    const curProfile = selfProfileRef.current;
    socketRef.current?.emit('room:join', {
      roomId: targetRoomId,
      clientId: stableClientIdRef.current,
      deviceId: stableClientIdRef.current,
      authToken: getAccountSessionToken() || undefined,
      password,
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
  }, []);

  const handleCancelRoomPassword = useCallback(() => {
    setRoomPasswordPrompt(null);
    if (entryPhaseRef.current === 'world-loading' && !isRoomSwitchingRef.current) {
      setIsWorldRevealing(false);
      setIsMapReady(false);
      entryPhaseRef.current = 'character-select';
      setEntryPhase('character-select');
      setRoomId(DEFAULT_PUBLIC_ROOM_ID);
      const url = new URL(window.location.href);
      url.searchParams.set('room', DEFAULT_PUBLIC_ROOM_ID);
      window.history.replaceState({}, '', url.toString());
      return;
    }
    const fallback =
      previousJoinedRoomRef.current && previousJoinedRoomRef.current !== roomId
        ? previousJoinedRoomRef.current
        : DEFAULT_PUBLIC_ROOM_ID;
    switchToRoom(fallback);
  }, [roomId, switchToRoom]);

  const handleUpdateRoomPassword = useCallback((nextPassword: string | null) => {
    socketRef.current?.emit('room:set-password', { password: nextPassword });
  }, []);

  const anyModalOpen =
    isProStudioOpen ||
    isDesignModeOpen ||
    showDesignConfirmModal ||
    inSpatialRift ||
    isRefluxArenaOpen ||
    Boolean(riftTransition) ||
    Boolean(spectatingUserId) ||
    Boolean(serverNoticeModal) ||
    showAvatarModal ||
    showAccountAuthModal ||
    showDriveDrawer ||
    showRoomPanel ||
    showClearConfirm ||
    Boolean(roomPasswordPrompt) ||
    Boolean(pendingPrivateCaptcha) ||
    Boolean(pendingLeaveAction) ||
    Boolean(pendingModeration) ||
    Boolean(pendingSummon) ||
    Boolean(reportingImage) ||
    showNotriUpgradeModal ||
    showNotriCustomModal ||
    showUserProfileModal;

  // WASD / Arrow Keyboard Controls for Chibi Walking + Normal-Mode Tool Shortcuts (E/T/B/V) + Undo/Redo
  useEffect(() => {
    if (!inWorkspace || entryPhase !== 'ready' || anyModalOpen) return;
    const clearKeys = () => {
      keysRef.current.up = false;
      keysRef.current.down = false;
      keysRef.current.left = false;
      keysRef.current.right = false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (isShortcutTargetEditable(target)) {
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

      const nextShortcutTool = resolveNormalModeToolShortcut(e.key, {
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
      });
      if (nextShortcutTool) {
        e.preventDefault();
        setTool(nextShortcutTool);
        setSelectedObjectRef(null);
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
      clearKeys();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [anyModalOpen, entryPhase, inWorkspace]);

  // Smooth 60fps Chibi Movement + Follow-Teacher Steering + Game Camera Spring Loop
  // Paused automatically while inside full-screen Pro Studio so 100% GPU/CPU goes to painting
  // (Socket.IO room connection and live sync remain connected!)
  useEffect(() => {
    if (!inWorkspace || isIsolatedCreativeOpen) return;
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
        getCharacterWalkSpeed(selfAvatarIdRef.current),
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
      if (isFemmeSoul && activeDrunkLevel > 0 && entryPhaseRef.current === 'ready') {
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
                    isAutoIdle: !isManualIdleLockRef.current,
                  }
                : u
            )
          );
          socketRef.current?.emit('avatar:update', {
            idleVariant: nextFs.recommendedIdle,
            drunkLevel: nextFs.drunkLevel,
            isAutoIdle: !isManualIdleLockRef.current,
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
  }, [emitMoveAction, inWorkspace, isIsolatedCreativeOpen, spatialStore]);

  const applyIdle = useCallback((variant: IdleAnimationKind, automatic: boolean) => {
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

    isManualIdleLockRef.current = !automatic;
    setSelfIdleVariant(variant);
    setUsers((prev) =>
      prev.map((u) =>
        u.id === selfIdRef.current
          ? { ...u, idleVariant: variant, isAutoIdle: automatic, drunkLevel: nextDrunkLevel }
          : u
      )
    );
    socketRef.current?.emit('avatar:update', {
      idleVariant: variant,
      isAutoIdle: automatic,
      drunkLevel: nextDrunkLevel,
    });
  }, []);

  const handleSelectIdle = useCallback((variant: IdleAnimationKind) => {
    setReactions(prev => prev.filter(rx => rx.userId !== selfIdRef.current));
    applyIdle(variant, variant === 'calmBreathe');
  }, [applyIdle]);

  // A burst temporarily covers the current pose. Manual choices persist until walking.
  useEffect(() => {
    if (!inWorkspace || ownBurst) return;
    const intervalId = window.setInterval(() => {
      if (selfPosRef.current.isMoving || isManualIdleLockRef.current) return;
      const avatar = selfAvatarIdRef.current;
      // Let a drinking sequence finish before the next random pose.
      const level = femmeSoulStateRef.current.drunkLevel;
      if (isFemmeSoulCharacter(avatar) && (level === 1 || level === 2)) return;
      applyIdle(pickAmbientIdle(avatar, selfIdleVariantRef.current, Math.random()), true);
    }, 5500);
    return () => window.clearInterval(intervalId);
  }, [inWorkspace, ownBurst, applyIdle, selfProfile.avatarId]);

  const handleCycleIdle = useCallback(() => {
    const next = cycleNextIdleVariant(displayedIdle, selfAvatarIdRef.current);
    handleSelectIdle(next);
  }, [handleSelectIdle, displayedIdle]);

  // Per-Author Synchronous History Helper: ONLY tracks & restores elements owned by the current user!
  const markPrivateDirty = useCallback(() => {
    if (isPrivateRoomRef.current) {
      setPrivateRoomDirty(true);
    }
  }, []);

  const pushUndoSnapshot = useCallback(() => {
    const mySlice = extractAuthorBoardSlice(boardStateRef.current, selfIdRef.current);
    undoStackRef.current = [...undoStackRef.current.slice(-39), mySlice];
    redoStackRef.current = [];
    setUndoCount(undoStackRef.current.length);
    setRedoCount(0);
    markPrivateDirty();
  }, [markPrivateDirty]);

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

  const handleCommitStroke = useCallback(
    (stroke: StrokeItem) => {
      pushUndoSnapshot();
      const createdAt = stroke.createdAt ?? Date.now();
      const authorId = selfIdRef.current;
      const groupId =
        stroke.groupId ??
        resolveStrokeGroupId(
          { ...stroke, authorId, createdAt },
          boardStateRef.current.strokes,
          { nowMs: createdAt }
        );
      const ownedStroke: StrokeItem = {
        ...stroke,
        authorId,
        authorName: stroke.authorName || selfProfileRef.current.name,
        createdAt,
        groupId,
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
      if (target && !canUserDeleteElement(target.authorId, selfIdRef.current, isAdminRef.current)) {
        showToast('Nét vẽ này đã được khóa bởi người tạo.');
        return;
      }
      pushUndoSnapshot();
      const nextStrokes = boardStateRef.current.strokes.filter((s) => s.id !== strokeId);
      boardStateRef.current = { ...boardStateRef.current, strokes: nextStrokes };
      setStrokes(nextStrokes);
      setSelectedObjectRef((prev) => (prev?.kind === 'stroke' && prev.id === strokeId ? null : prev));
      socketRef.current?.emit(
        'stroke:delete',
        isAdminRef.current ? { id: strokeId, confirmed: true } : strokeId
      );
    },
    [pushUndoSnapshot, showToast]
  );

  const handleBatchDeleteStrokes = useCallback(
    (strokeIds: string[]) => {
      if (!strokeIds || strokeIds.length === 0) return;
      const requested = new Set(strokeIds);
      const deletableIds = boardStateRef.current.strokes
        .filter(
          (s) =>
            requested.has(s.id) &&
            (canUserDeleteElement(s.authorId, selfIdRef.current, isAdminRef.current) ||
              canEditElement(
                s.authorId,
                selfIdRef.current,
                s.id,
                editGrantIdRef.current,
                isAdminRef.current
              ))
        )
        .map((s) => s.id);
      if (deletableIds.length === 0) return;

      pushUndoSnapshot();
      const deletableSet = new Set(deletableIds);
      const nextStrokes = boardStateRef.current.strokes.filter((s) => !deletableSet.has(s.id));
      boardStateRef.current = { ...boardStateRef.current, strokes: nextStrokes };
      setStrokes(nextStrokes);
      setSelectedObjectRef((prev) => (prev?.kind === 'stroke' && deletableSet.has(prev.id) ? null : prev));
      socketRef.current?.emit('stroke:delete-batch', {
        ids: deletableIds,
        confirmed: isAdminRef.current,
      });
    },
    [pushUndoSnapshot]
  );

  const handleUpdateStroke = useCallback(
    (stroke: StrokeItem) => {
      const existing = boardStateRef.current.strokes.find((s) => s.id === stroke.id);
      if (
        existing &&
        !canEditElement(
          existing.authorId,
          selfIdRef.current,
          existing.id,
          editGrantIdRef.current,
          isAdminRef.current
        )
      ) {
        showToast('Nét vẽ này đã được khóa bởi người tạo.');
        return;
      }
      const ownedStroke: StrokeItem = {
        ...stroke,
        authorId: existing?.authorId ?? selfIdRef.current,
        authorName: existing?.authorName || stroke.authorName || selfProfileRef.current.name,
      };
      const nextStrokes = boardStateRef.current.strokes.map((s) =>
        s.id === ownedStroke.id ? ownedStroke : s
      );
      boardStateRef.current = { ...boardStateRef.current, strokes: nextStrokes };
      setStrokes(nextStrokes);
      markPrivateDirty();
      socketRef.current?.emit('stroke:update', ownedStroke);
    },
    [markPrivateDirty, showToast]
  );

  const handleBatchUpdateStrokes = useCallback(
    (updatedStrokes: StrokeItem[]) => {
      if (!updatedStrokes || updatedStrokes.length === 0) return;
      const existingById = new Map(boardStateRef.current.strokes.map((s) => [s.id, s]));
      const allowedUpdates = new Map<string, StrokeItem>();
      for (const stroke of updatedStrokes) {
        const existing = existingById.get(stroke.id);
        if (
          existing &&
          !canEditElement(
            existing.authorId,
            selfIdRef.current,
            existing.id,
            editGrantIdRef.current,
            isAdminRef.current
          )
        ) {
          continue;
        }
        allowedUpdates.set(stroke.id, {
          ...stroke,
          authorId: existing?.authorId ?? selfIdRef.current,
          authorName: existing?.authorName || stroke.authorName || selfProfileRef.current.name,
        });
      }
      if (allowedUpdates.size === 0) return;

      const nextStrokes = boardStateRef.current.strokes.map((s) => allowedUpdates.get(s.id) ?? s);
      boardStateRef.current = { ...boardStateRef.current, strokes: nextStrokes };
      setStrokes(nextStrokes);
      markPrivateDirty();
      for (const updated of allowedUpdates.values()) {
        socketRef.current?.emit('stroke:update', updated);
      }
    },
    [markPrivateDirty]
  );

  const handleUpsertText = useCallback(
    (item: TextItem) => {
      const existing = boardStateRef.current.texts.find((t) => t.id === item.id);
      if (
        existing &&
        !canEditElement(
          existing.authorId,
          selfIdRef.current,
          existing.id,
          editGrantIdRef.current,
          isAdminRef.current
        )
      ) {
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
        emptySince: syncTextEmptyTimestamp(item.text, existing?.emptySince ?? item.emptySince, Date.now()),
      };
      const nextTexts = isNew
        ? [...boardStateRef.current.texts, ownedItem]
        : boardStateRef.current.texts.map((t) => (t.id === ownedItem.id ? ownedItem : t));
      boardStateRef.current = { ...boardStateRef.current, texts: nextTexts };
      setTexts(nextTexts);
      markPrivateDirty();
      socketRef.current?.emit('text:upsert', ownedItem);
    },
    [markPrivateDirty, pushUndoSnapshot, showToast]
  );

  const handleDeleteText = useCallback(
    (id: string) => {
      const target = boardStateRef.current.texts.find((t) => t.id === id);
      if (target && !canUserDeleteElement(target.authorId, selfIdRef.current, isAdminRef.current)) {
        showToast('Bạn chỉ có thể xóa phần tử do chính mình tạo.');
        return;
      }
      pushUndoSnapshot();
      const nextTexts = boardStateRef.current.texts.filter((t) => t.id !== id);
      boardStateRef.current = { ...boardStateRef.current, texts: nextTexts };
      setTexts(nextTexts);
      setSelectedObjectRef((prev) => (prev?.kind === 'text' && prev.id === id ? null : prev));
      socketRef.current?.emit(
        'text:delete',
        isAdminRef.current ? { id, confirmed: true } : id
      );
    },
    [pushUndoSnapshot, showToast]
  );

  // Stage 3: Client-side sweep auto-deleting own empty text boxes after 60s when not actively edited
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      const myId = selfIdRef.current;
      const expiredIds = boardStateRef.current.texts
        .filter(
          (item) =>
            item.authorId === myId &&
            shouldAutoDeleteEmptyText(
              item,
              now,
              editingTextIdRef.current,
              ANVA_CONFIG.roomTools.emptyTextAutoDeleteMs
            )
        )
        .map((item) => item.id);
      if (expiredIds.length === 0) return;

      const expiredSet = new Set(expiredIds);
      const nextTexts = boardStateRef.current.texts.filter((t) => !expiredSet.has(t.id));
      boardStateRef.current = { ...boardStateRef.current, texts: nextTexts };
      setTexts(nextTexts);
      setSelectedObjectRef((prev) =>
        prev?.kind === 'text' && expiredSet.has(prev.id) ? null : prev
      );
      for (const id of expiredIds) {
        socketRef.current?.emit('text:delete', id);
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, []);

  const handleUpsertImage = useCallback(
    (item: BoardImageItem) => {
      const existing = boardStateRef.current.images.find((im) => im.id === item.id);
      if (
        existing &&
        !canEditElement(
          existing.authorId,
          selfIdRef.current,
          existing.id,
          editGrantIdRef.current,
          isAdminRef.current
        )
      ) {
        showToast('Hình ảnh này đã được khóa bởi người tạo.');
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
      markPrivateDirty();
      socketRef.current?.emit('image:upsert', ownedItem);
    },
    [markPrivateDirty, pushUndoSnapshot, showToast]
  );

  const handleDeleteImage = useCallback(
    (id: string) => {
      const target = boardStateRef.current.images.find((im) => im.id === id);
      if (target && !canUserDeleteElement(target.authorId, selfIdRef.current, isAdminRef.current)) {
        showToast('Bạn chỉ có thể xóa hình ảnh do chính mình thêm.');
        return;
      }
      pushUndoSnapshot();
      const nextImages = boardStateRef.current.images.filter((im) => im.id !== id);
      boardStateRef.current = { ...boardStateRef.current, images: nextImages };
      setImages(nextImages);
      setSelectedObjectRef((prev) => (prev?.kind === 'image' && prev.id === id ? null : prev));
      setImageInteractions((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
      socketRef.current?.emit(
        'image:delete',
        isAdminRef.current ? { id, confirmed: true } : id
      );
    },
    [pushUndoSnapshot, showToast]
  );

  const handleToggleImageHeart = useCallback(
    (imageId: string) => {
      const sock = socketRef.current;
      if (!sock?.connected) {
        showToast('Đang kết nối lại máy chủ, vui lòng thử lại sau giây lát.');
        return;
      }
      sock.emit(
        'image:heart',
        { imageId },
        (res?: { ok: boolean; state?: ImageInteractionState; error?: string }) => {
          if (res?.state) {
            setImageInteractions((prev) => ({
              ...prev,
              [res.state!.imageId]: res.state!,
            }));
          } else if (res && !res.ok && res.error) {
            showToast(res.error);
          }
        }
      );
    },
    [showToast]
  );

  const handleToggleImageDeleteVote = useCallback(
    (imageId: string) => {
      const sock = socketRef.current;
      if (!sock?.connected) {
        showToast('Đang kết nối lại máy chủ, vui lòng thử lại sau giây lát.');
        return;
      }
      sock.emit(
        'image:vote-delete',
        { imageId },
        (res?: {
          ok: boolean;
          reason?: 'min-members' | 'immune' | 'not-found';
          state?: ImageInteractionState;
          error?: string;
        }) => {
          if (res?.state) {
            setImageInteractions((prev) => ({
              ...prev,
              [res.state!.imageId]: res.state!,
            }));
          }
          if (res && !res.ok && res.error) {
            showToast(res.error);
          }
        }
      );
    },
    [showToast]
  );

  const handleToggleStrokeGroupDeleteVote = useCallback(
    (groupId: string) => {
      const sock = socketRef.current;
      if (!sock?.connected) {
        showToast('Đang kết nối lại máy chủ, vui lòng thử lại sau giây lát.');
        return;
      }
      sock.emit(
        'stroke-group:vote-delete',
        { groupId },
        (res?: {
          ok: boolean;
          reason?: 'min-members' | 'not-found';
          state?: StrokeGroupModerationState;
          error?: string;
        }) => {
          if (res?.state) {
            setStrokeGroupModerations((prev) => ({
              ...prev,
              [res.state!.groupId]: res.state!,
            }));
          }
          if (res && !res.ok && res.error) {
            showToast(res.error);
          }
        }
      );
    },
    [showToast]
  );

  const handleOpenImageReport = useCallback((image: BoardImageItem) => {
    setReportingImage(image);
  }, []);

  const handleSubmitImageReport = useCallback(
    (imageId: string, reason: string) => {
      const sock = socketRef.current;
      if (!sock?.connected) {
        showToast('Đang kết nối lại máy chủ, không thể gửi báo cáo lúc này.');
        return;
      }
      setIsSubmittingReport(true);
      sock.emit(
        'image:report',
        { imageId, reason },
        (res?: { ok: boolean; duplicate?: boolean; reportCount?: number; error?: string }) => {
          setIsSubmittingReport(false);
          if (res?.ok) {
            setReportingImage(null);
            showToast('Đã gửi báo cáo hình ảnh đến quản trị viên.');
          } else {
            showToast(res?.error || 'Bạn đã báo cáo hình ảnh này trước đó rồi.');
            if (res?.duplicate) {
              setReportingImage(null);
            }
          }
        }
      );
    },
    [showToast]
  );

  const handleUpsertShape = useCallback(
    (item: ShapeItem) => {
      const existing = boardStateRef.current.shapes.find((sh) => sh.id === item.id);
      if (
        existing &&
        !canEditElement(
          existing.authorId,
          selfIdRef.current,
          existing.id,
          editGrantIdRef.current,
          isAdminRef.current
        )
      ) {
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
      markPrivateDirty();
      socketRef.current?.emit('shape:upsert', ownedItem);
    },
    [markPrivateDirty, pushUndoSnapshot, showToast]
  );

  const handleConvertTextToShape = useCallback(
    (item: TextItem) => {
      const existing = boardStateRef.current.texts.find((text) => text.id === item.id);
      if (!existing) return;
      if (!canEditElement(existing.authorId, selfIdRef.current, existing.id, editGrantIdRef.current, isAdminRef.current)) {
        showToast('Khung chữ này đã được khóa bởi người tạo.');
        return;
      }
      const shapeId = `textshape_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const shape: ShapeItem = {
        id: shapeId,
        authorId: existing.authorId,
        authorName: existing.authorName,
        kind: 'custom',
        x: existing.x,
        y: existing.y,
        width: existing.width,
        height: Math.max(48, existing.height ?? existing.fontSize * 2.1),
        color: existing.color,
        fillMode: 'none',
        strokeWidth: 0,
        customPoints: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }],
        text: existing.text,
        textStyle: {
          fontSize: existing.fontSize,
          fontFamily: existing.fontFamily,
          fontWeight: existing.fontWeight,
          fontStyle: existing.fontStyle,
          align: existing.align,
          color: existing.color,
          background: existing.background,
          backgroundColor: existing.backgroundColor,
          borderEnabled: existing.borderEnabled,
          borderColor: existing.borderColor,
          borderWidth: existing.borderWidth,
          shadowEnabled: existing.shadowEnabled,
          borderRadius: existing.borderRadius,
        },
        opacity: existing.opacity,
        zIndex: existing.zIndex,
        layerBand: existing.layerBand,
      };
      pushUndoSnapshot();
      const nextTexts = boardStateRef.current.texts.filter((text) => text.id !== existing.id);
      const nextShapes = [...boardStateRef.current.shapes, shape];
      boardStateRef.current = { ...boardStateRef.current, texts: nextTexts, shapes: nextShapes };
      setTexts(nextTexts);
      setShapes(nextShapes);
      setSelectedObjectRef({ kind: 'shape', id: shapeId });
      markPrivateDirty();
      socketRef.current?.emit('text:delete', isAdminRef.current ? { id: existing.id, confirmed: true } : existing.id);
      socketRef.current?.emit('shape:upsert', shape);
    },
    [markPrivateDirty, pushUndoSnapshot, showToast]
  );

  const handleDeleteShape = useCallback(
    (id: string) => {
      const target = boardStateRef.current.shapes.find((sh) => sh.id === id);
      if (target && !canUserDeleteElement(target.authorId, selfIdRef.current, isAdminRef.current)) {
        showToast('Bạn chỉ có thể xóa hình dạng do chính mình vẽ.');
        return;
      }
      pushUndoSnapshot();
      const nextShapes = boardStateRef.current.shapes.filter((sh) => sh.id !== id);
      boardStateRef.current = { ...boardStateRef.current, shapes: nextShapes };
      setShapes(nextShapes);
      setSelectedObjectRef((prev) => (prev?.kind === 'shape' && prev.id === id ? null : prev));
      socketRef.current?.emit(
        'shape:delete',
        isAdminRef.current ? { id, confirmed: true } : id
      );
    },
    [pushUndoSnapshot, showToast]
  );

  const handleUpsertBarrier = useCallback(
    (item: BarrierZoneItem) => {
      const curBarriers = boardStateRef.current.barriers ?? [];
      const existing = curBarriers.find((b) => b.id === item.id);
      if (!existing) {
        showToast(BARRIER_LOCKED_NOTICE);
        return;
      }
      if (
        !canEditElement(
          existing.authorId,
          selfIdRef.current,
          existing.id,
          editGrantIdRef.current,
          isAdminRef.current
        )
      ) {
        showToast('Vùng kết giới này đã được khóa bởi người tạo.');
        return;
      }
      const clamped = clampRectToWorld(item.x, item.y, item.width, item.height, WORLD_WIDTH, WORLD_HEIGHT, 80);
      const ownedItem: BarrierZoneItem = {
        ...item,
        ...clamped,
        authorId: existing.authorId ?? selfIdRef.current,
        authorName: existing.authorName || item.authorName || selfProfileRef.current.name,
      };
      const nextBarriers = curBarriers.map((b) => (b.id === ownedItem.id ? ownedItem : b));
      boardStateRef.current = { ...boardStateRef.current, barriers: nextBarriers };
      setBarriers(nextBarriers);
      socketRef.current?.emit('barrier:upsert', ownedItem);
    },
    [showToast]
  );

  const handleDeleteBarrier = useCallback(
    (id: string) => {
      const curBarriers = boardStateRef.current.barriers ?? [];
      const target = curBarriers.find((b) => b.id === id);
      if (target && !canUserDeleteElement(target.authorId, selfIdRef.current, isAdminRef.current)) {
        showToast('Bạn chỉ có thể xóa kết giới do chính mình tạo.');
        return;
      }
      pushUndoSnapshot();
      const nextBarriers = curBarriers.filter((b) => b.id !== id);
      boardStateRef.current = { ...boardStateRef.current, barriers: nextBarriers };
      setBarriers(nextBarriers);
      setSelectedObjectRef((prev) => (prev?.kind === 'barrier' && prev.id === id ? null : prev));
      socketRef.current?.emit(
        'barrier:delete',
        isAdminRef.current ? { id, confirmed: true } : id
      );
    },
    [pushUndoSnapshot, showToast]
  );

  const isPrivateHostSelf = isPrivateRoom && Boolean(roomHostId && roomHostId === selfId);
  const canModerate = Boolean(isAdminSelf || isPrivateHostSelf);
  const canEditInfoCenter = Boolean(
    isAdminSelf || (isPrivateRoom && (roomHostId === selfId || (!roomHostId && users.length <= 1)))
  );

  useEffect(() => {
    if (!canEditInfoCenter) {
      setShowInfoCenterEditor(false);
    }
  }, [canEditInfoCenter]);

  const handleSaveInfoCenter = useCallback(
    (draft: InfoCenterNotice | null) => {
      if (!canEditInfoCenter) {
        showToast(
          t(
            'Chỉ Admin hoặc Chủ phòng mới có quyền chỉnh sửa bảng INFO CENTER.',
            'Only Admin or Room Host can edit the INFO CENTER billboard.'
          )
        );
        return;
      }
      const editorName =
        selfProfileRef.current.name || accountUserRef.current?.displayName || 'Admin';
      const clean = sanitizeInfoCenterNotice(draft, {
        updatedByName: editorName,
        updatedAt: Date.now(),
      });
      infoCenterNoticeRef.current = clean;
      setInfoCenterNotice(clean);
      if (isPrivateRoomRef.current) {
        setPrivateRoomDirty(true);
      }
      socketRef.current?.emit('info-center:update', clean);
      showToast(
        clean
          ? t(
              'Đã cập nhật thông báo trên bảng INFO CENTER cho cả phòng.',
              'Updated the INFO CENTER billboard for everyone in the room.'
            )
          : t(
              'Đã khôi phục bảng INFO CENTER về nội dung mặc định.',
              'Restored the INFO CENTER billboard to its default content.'
            )
      );
    },
    [canEditInfoCenter, showToast, t]
  );

  const findAuthorIdForRef = useCallback((ref: NonNullable<SelectedObjectRef>): string | undefined => {
    const b = boardStateRef.current;
    if (ref.kind === 'stroke') return b.strokes.find((s) => s.id === ref.id)?.authorId;
    if (ref.kind === 'text') return b.texts.find((item) => item.id === ref.id)?.authorId;
    if (ref.kind === 'image') return b.images.find((im) => im.id === ref.id)?.authorId;
    if (ref.kind === 'shape') return b.shapes.find((sh) => sh.id === ref.id)?.authorId;
    if (ref.kind === 'barrier') return (b.barriers ?? []).find((bar) => bar.id === ref.id)?.authorId;
    return undefined;
  }, []);

  const handleDoubleSelect = useCallback(
    (ref: NonNullable<SelectedObjectRef>) => {
      const authorId = findAuthorIdForRef(ref);
      if (canEditElement(authorId, selfIdRef.current, ref.id, editGrantIdRef.current, isAdminRef.current)) {
        setSelectedObjectRef(ref);
        return;
      }
      if (!canModerate) return;
      setPendingModeration({ mode: 'edit', ref });
    },
    [canModerate, findAuthorIdForRef]
  );

  const handleRequestDelete = useCallback(
    (ref: NonNullable<SelectedObjectRef>) => {
      const authorId = findAuthorIdForRef(ref);
      if (canUserDeleteElement(authorId, selfIdRef.current, isAdminRef.current)) {
        if (ref.kind === 'stroke') handleDeleteStroke(ref.id);
        else if (ref.kind === 'text') handleDeleteText(ref.id);
        else if (ref.kind === 'image') handleDeleteImage(ref.id);
        else if (ref.kind === 'shape') handleDeleteShape(ref.id);
        else if (ref.kind === 'barrier') handleDeleteBarrier(ref.id);
        return;
      }
      if (!canModerate) return;
      setPendingModeration({ mode: 'delete', ref });
    },
    [
      canModerate,
      findAuthorIdForRef,
      handleDeleteBarrier,
      handleDeleteImage,
      handleDeleteShape,
      handleDeleteStroke,
      handleDeleteText,
    ]
  );

  const handleConfirmModeration = useCallback(() => {
    if (!pendingModeration) return;
    const { mode, ref } = pendingModeration;
    setPendingModeration(null);
    if (mode === 'edit') {
      socketRef.current?.emit(
        'board:authorize-edit',
        { kind: ref.kind, id: ref.id, confirmed: true },
        (allowed: boolean) => {
          if (allowed) {
            setEditGrantId(ref.id);
            setSelectedObjectRef(ref);
            showToast(t('Đã mở quyền chỉnh sửa phần tử này.', 'Edit access granted for this element.'));
          } else {
            showToast(t('Không có quyền chỉnh sửa phần tử này.', 'Cannot edit this element.'));
          }
        }
      );
      return;
    }

    // Confirmed moderator delete
    if (ref.kind === 'stroke') {
      const nextStrokes = boardStateRef.current.strokes.filter((s) => s.id !== ref.id);
      boardStateRef.current = { ...boardStateRef.current, strokes: nextStrokes };
      setStrokes(nextStrokes);
      socketRef.current?.emit('stroke:delete', { id: ref.id, confirmed: true });
    } else if (ref.kind === 'text') {
      const nextTexts = boardStateRef.current.texts.filter((item) => item.id !== ref.id);
      boardStateRef.current = { ...boardStateRef.current, texts: nextTexts };
      setTexts(nextTexts);
      socketRef.current?.emit('text:delete', { id: ref.id, confirmed: true });
    } else if (ref.kind === 'image') {
      const nextImages = boardStateRef.current.images.filter((im) => im.id !== ref.id);
      boardStateRef.current = { ...boardStateRef.current, images: nextImages };
      setImages(nextImages);
      socketRef.current?.emit('image:delete', { id: ref.id, confirmed: true });
    } else if (ref.kind === 'shape') {
      const nextShapes = boardStateRef.current.shapes.filter((sh) => sh.id !== ref.id);
      boardStateRef.current = { ...boardStateRef.current, shapes: nextShapes };
      setShapes(nextShapes);
      socketRef.current?.emit('shape:delete', { id: ref.id, confirmed: true });
    } else if (ref.kind === 'barrier') {
      const nextBarriers = (boardStateRef.current.barriers ?? []).filter((b) => b.id !== ref.id);
      boardStateRef.current = { ...boardStateRef.current, barriers: nextBarriers };
      setBarriers(nextBarriers);
      socketRef.current?.emit('barrier:delete', { id: ref.id, confirmed: true });
    }
    setSelectedObjectRef((prev) => (prev?.id === ref.id ? null : prev));
    if (editGrantIdRef.current === ref.id) {
      setEditGrantId(null);
    }
    markPrivateDirty();
  }, [markPrivateDirty, pendingModeration, showToast, t]);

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
        if (!target || !canUserDeleteElement(target.authorId, selfIdRef.current, isAdminRef.current)) return;
        pushUndoSnapshot();
        const nextZ = computeLayerZIndex(allZ, target.zIndex ?? 19, action);
        handleUpsertText({ ...target, zIndex: nextZ });
      } else if (kind === 'image') {
        const target = cur.images.find((im) => im.id === id);
        if (!target || !canUserDeleteElement(target.authorId, selfIdRef.current, isAdminRef.current)) return;
        pushUndoSnapshot();
        const nextZ = computeLayerZIndex(allZ, target.zIndex ?? 13, action);
        handleUpsertImage({ ...target, zIndex: nextZ });
      } else if (kind === 'shape') {
        const target = cur.shapes.find((sh) => sh.id === id);
        if (!target || !canUserDeleteElement(target.authorId, selfIdRef.current, isAdminRef.current)) return;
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

  const handleOpenProArtworkForEdit = useCallback(
    (image: BoardImageItem) => {
      if (image.isProArtwork !== true || image.authorId !== selfIdRef.current) {
        return;
      }
      setSelectedObjectRef(null);
      setSpectatingUserId(null);
      setEditingProArtwork(image);
      setIsProStudioOpen(true);
    },
    []
  );

  const handleInsertImageDataUrl = useCallback(
    (
      dataUrl: string,
      name: string,
      options?: {
        isProArtwork?: boolean;
        targetImageId?: string;
        updateExisting?: boolean;
        worldPos?: { x: number; y: number };
      }
    ) => {
      void (async () => {
        let naturalWidth = 320;
        let naturalHeight = 240;
        let finalSrc = dataUrl;

        const sealed = await sealImageToVault(getApiBaseUrl(), dataUrl, roomId);
        if (sealed?.blocked) {
          showToast(
            sealed.error ||
              t(
                'Ảnh có dấu hiệu nội dung nhạy cảm (NSFW / 18+) và đã bị bộ lọc tự động từ chối.',
                'This image was blocked by the automatic NSFW / 18+ safety filter.'
              )
          );
          return;
        }
        if (sealed) {
          naturalWidth = sealed.width;
          naturalHeight = sealed.height;
          finalSrc = sealed.src;
        } else {
          const dims = await decodeImageDimensionsSafe(dataUrl);
          if (!dims) return;
          naturalWidth = dims.width;
          naturalHeight = dims.height;
        }

        if (options?.updateExisting && options.targetImageId) {
          const existing = boardStateRef.current.images.find(
            (im) => im.id === options.targetImageId
          );
          if (existing && existing.authorId === selfIdRef.current) {
            const aspect = naturalHeight / Math.max(1, naturalWidth);
            const nextWidth = existing.width;
            const nextHeight = Math.max(32, Math.round(nextWidth * aspect));
            const updated: BoardImageItem = {
              ...existing,
              src: finalSrc,
              name: name || existing.name,
              width: nextWidth,
              height: nextHeight,
              isProArtwork: true,
            };
            handleUpsertImage(updated);
            setSelectedObjectRef({ kind: 'image', id: updated.id });
            setTool('select');
            return;
          }
        }

        // Enforce Public room tiered image quotas (Private rooms & Admins are unlimited)
        const currentQuota = dailyImageQuotaRef.current;
        const isCurrentPrivateRoom = !isPublicRoom(roomId);
        const windowExpired = Boolean(
          currentQuota.windowType === '5h' &&
            currentQuota.resetAt &&
            Date.now() >= currentQuota.resetAt
        );
        const effectiveUsed = windowExpired ? 0 : currentQuota.used;
        const effectiveLimit =
          currentQuota.limit > 0 ? currentQuota.limit : REGULAR_DAILY_IMAGE_LIMIT;
        const canUploadUnlimited =
          isAdminRef.current || isCurrentPrivateRoom || currentQuota.unlimited;
        if (!canUploadUnlimited && effectiveUsed >= effectiveLimit) {
          const isProAccount = Boolean(accountUserRef.current?.isNotriPro);
          const remainingLabel =
            currentQuota.windowType === '5h' &&
            currentQuota.resetAt &&
            currentQuota.resetAt > Date.now()
              ? ` (làm mới sau ${formatCooldownVietnamese(currentQuota.resetAt - Date.now())})`
              : '';
          const msg =
            currentQuota.windowType === 'daily'
              ? `Khách chưa đăng nhập chỉ được đăng tối đa ${effectiveLimit} ảnh mỗi ngày ở phòng Public. Đăng nhập để nhận 5 ảnh / 5 giờ hoặc nâng cấp NOTRI!`
              : isProAccount
              ? `Gói NOTRI PRO đã đạt hạn mức ${effectiveLimit} ảnh / 5 giờ ở phòng Public${remainingLabel}. Bạn có thể tạo phòng riêng để đăng ảnh không giới hạn!`
              : `Bạn đã đạt hạn mức ${effectiveLimit} ảnh / 5 giờ ở phòng Public${remainingLabel}. Nâng cấp NOTRI hoặc tạo phòng riêng để đăng thêm ảnh!`;
          showToast(msg);
          if (!isProAccount) {
            setNotriUpgradeReason(msg);
            setShowNotriUpgradeModal(true);
          }
          return;
        }

        const { width: w, height: h } = computeInitialBoardImageSize(naturalWidth, naturalHeight);
        const anchorX = options?.worldPos ? options.worldPos.x : cameraRef.current.x;
        const anchorY = options?.worldPos ? options.worldPos.y : cameraRef.current.y;
        const targetX = Math.round(anchorX - w / 2);
        const targetY = Math.round(anchorY - h / 2);
        const restricted = checkRectRestrictedPlacement(
          targetX,
          targetY,
          w,
          h,
          boardStateRef.current.barriers ?? [],
          usersRef.current,
          { selfId: selfIdRef.current }
        );
        if (restricted.blocked) {
          showToast(
            t(
              'Không thể chèn ảnh ngoài phạm vi 5000×5000.',
              'Cannot place image outside the 5000×5000 world bounds.'
            )
          );
          return;
        }
        const clamped = clampRectToWorld(
          targetX,
          targetY,
          w,
          h,
          WORLD_WIDTH,
          WORLD_HEIGHT,
          48
        );
        const activeAccount = accountUserRef.current;
        const authorHandle = activeAccount
          ? `@${activeAccount.username}`
          : `@${(selfProfileRef.current.name || 'Khách').replace(/^@+/, '')}`;
        const guestExpiresAt = activeAccount ? undefined : Date.now() + 24 * 60 * 60 * 1000;
        const item: BoardImageItem = {
          id:
            options?.targetImageId ||
            `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          authorId: selfIdRef.current,
          authorName: selfProfileRef.current.name,
          authorHandle,
          expiresAt: guestExpiresAt,
          x: clamped.x,
          y: clamped.y,
          width: clamped.width,
          height: clamped.height,
          src: finalSrc,
          name,
          opacity: 1,
          zIndex: 13,
          borderEnabled: false,
          shadowEnabled: false,
          borderRadius: 0,
          isProArtwork: options?.isProArtwork ? true : undefined,
        };
        handleUpsertImage(item);
        setSelectedObjectRef({ kind: 'image', id: item.id });
        setTool('select');
        if (!activeAccount) {
          showToast(
            t(
              'Ảnh đăng khi chưa đăng nhập sẽ tự động xóa sau 24 giờ. Đăng nhập để lưu lâu dài!',
              'Guest images are automatically deleted after 24 hours. Sign in to keep them!'
            )
          );
        }
      })();
    },
    [handleUpsertImage, roomId, showToast, t]
  );

  const handleImportLocalImage = useCallback(
    (file: File, worldPos?: { x: number; y: number }) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          handleInsertImageDataUrl(reader.result, file.name, worldPos ? { worldPos } : undefined);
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
    (data: { avatarId: string; name: string; role: UserRole; roomId: string }) => {
      const profileData: SavedProfile = {
        avatarId: data.avatarId,
        name: data.name,
        role: data.role,
      };
      selfProfileRef.current = profileData;
      setSelfProfile(profileData);
      saveProfileToStorage(profileData);
      femmeSoulStateRef.current = createInitialFemmeSoulState();
      autoDrunkWanderTargetRef.current = null;
      isManualIdleLockRef.current = false;
      setReactions(prev => prev.filter(rx => rx.userId !== selfIdRef.current));
      setSelfIdleVariant('calmBreathe');
      const nextFollow = data.role === 'teacher' ? false : isFollowingRef.current;
      setIsFollowingTeacher(nextFollow);
      const nextIsNotri = hasNotriAccess(data.name, accountUserRef.current ?? undefined);
      isNotriSelfRef.current = nextIsNotri;

      const targetRoom = normalizeRoomCode(data.roomId || DEFAULT_PUBLIC_ROOM_ID);
      const isInitialEntry =
        entryPhaseRef.current === 'opening' || entryPhaseRef.current === 'character-select';

      if (isInitialEntry) {
        previousJoinedRoomRef.current = targetRoom;
        setRoomId(targetRoom);
        const url = new URL(window.location.href);
        url.searchParams.set('room', targetRoom);
        window.history.replaceState({}, '', url.toString());
        handleEntryCharacterDone(targetRoom);
      } else {
        setUsers((prev) =>
          prev.map((u) =>
            u.id === selfIdRef.current
              ? {
                  ...u,
                  avatarId: data.avatarId,
                  name: data.name,
                  role: data.role,
                  isNotri: nextIsNotri,
                  notriStyle: nextIsNotri ? notriStyleRef.current : undefined,
                  customAvatarUrl: nextIsNotri ? notriStyleRef.current.customAvatarUrl ?? null : null,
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
          notriStyle: nextIsNotri ? notriStyleRef.current : undefined,
          isFollowingTeacher: nextFollow,
          idleVariant: 'calmBreathe',
          drunkLevel: 0,
          isAutoIdle: true,
        });
        if (targetRoom !== roomId) {
          switchToRoom(targetRoom);
        }
      }

      if (accountUserRef.current) {
        accountUpdateProfile({
          displayName: data.name,
          avatarId: data.avatarId,
        })
          .then((updated) => setAccountUser(updated))
          .catch(() => {});
      }
    },
    [handleEntryCharacterDone, roomId, switchToRoom]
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

  const handleEnterSpatialRift = useCallback(
    (returnPos: { x: number; y: number }) => {
      if (inSpatialRiftRef.current || riftTransitionRef.current) return;
      const sock = socketRef.current;
      if (!sock?.connected) {
        showToast(t('Chưa kết nối máy chủ phòng Public.', 'Not connected to Public room server.'));
        return;
      }

      riftReturnPosRef.current = {
        x: Math.max(RIFT_RETURN_MIN_X, Math.min(RIFT_RETURN_MAX_X, Math.round(returnPos.x))),
        y: Math.max(RIFT_RETURN_MIN_Y, Math.min(RIFT_RETURN_MAX_Y, Math.round(returnPos.y))),
      };
      walkTargetRef.current = null;
      setWalkTarget(null);
      setRiftTransition({
        direction: 'enter',
        progress: 26,
        ready: false,
        statusText: t('Đang tối ưu kênh truyền & tọa độ Khe nứt...', 'Optimizing Rift low-latency channel...'),
      });

      const safetyTimer = window.setTimeout(() => {
        setRiftTransition((curr) =>
          curr && curr.direction === 'enter' ? { ...curr, progress: 100, ready: true } : curr
        );
      }, 4500);

      const closeRiftFastLane = () => {
        const existing = riftRawWsRef.current;
        riftRawWsRef.current = null;
        riftCloudModeRef.current = false;
        if (riftPendingResultRef.current) {
          const resolveReceipt = riftPendingResultRef.current;
          riftPendingResultRef.current = null;
          resolveReceipt(null);
        }
        if (existing) {
          try {
            existing.close();
          } catch {
            // ignore close race
          }
        }
        for (const pending of riftPendingPingsRef.current.values()) {
          window.clearTimeout(pending.timer);
          pending.resolve(null);
        }
        riftPendingPingsRef.current.clear();
      };

      const openRiftBinarySocket = (
        wsUrl: string,
        isCloudMode: boolean,
        onInitSnapshot?: (snap: RiftStateSnapshot) => void,
        onConnectError?: () => void
      ) => {
        closeRiftFastLane();
        try {
          const ws = new WebSocket(wsUrl);
          ws.binaryType = 'arraybuffer';
          riftRawWsRef.current = ws;
          riftCloudModeRef.current = isCloudMode;
          const netIdToPlayerId = new Map<number, string>();
          let receivedInit = !isCloudMode;

          ws.onmessage = (ev) => {
            if (ev.data instanceof ArrayBuffer && ev.data.byteLength >= 5) {
              const view = new DataView(ev.data);
              const op = view.getUint8(0);
              if (op === RIFT_BIN_OP_DELTA) {
                const delta = decodeRiftDeltaBinary(ev.data, { netIdToPlayerId });
                if (delta && (inSpatialRiftRef.current || riftTransitionRef.current?.direction === 'enter')) {
                  riftStreamListenersRef.current.onDelta?.(delta);
                }
                return;
              }
              if (op === RIFT_BIN_OP_PING) {
                const pingId = view.getUint32(1, true);
                const pending = riftPendingPingsRef.current.get(pingId);
                if (pending) {
                  riftPendingPingsRef.current.delete(pingId);
                  window.clearTimeout(pending.timer);
                  pending.resolve({
                    rttMs: Math.max(1, Math.round(performance.now() - pending.started)),
                    transport: isCloudMode ? 'cloud-ws' : 'direct-ws',
                  });
                }
              }
            } else if (typeof ev.data === 'string') {
              try {
                const parsed = JSON.parse(ev.data) as {
                  type?: string;
                  snapshot?: RiftStateSnapshot;
                  receipt?: string;
                } & RiftDeltaPacket;
                if (parsed?.type === 'init' && parsed.snapshot) {
                  receivedInit = true;
                  onInitSnapshot?.(parsed.snapshot);
                  return;
                }
                if (parsed?.type === 'result') {
                  if (riftPendingResultRef.current) {
                    const resolveReceipt = riftPendingResultRef.current;
                    riftPendingResultRef.current = null;
                    resolveReceipt(typeof parsed.receipt === 'string' ? parsed.receipt : null);
                  }
                  return;
                }
                if (parsed && Array.isArray(parsed.p) && (inSpatialRiftRef.current || riftTransitionRef.current?.direction === 'enter')) {
                  riftStreamListenersRef.current.onDelta?.(parsed);
                }
              } catch {
                // ignore malformed frame
              }
            }
          };

          const onDrop = () => {
            if (riftRawWsRef.current === ws) {
              riftRawWsRef.current = null;
            }
            if (riftPendingResultRef.current) {
              const resolveReceipt = riftPendingResultRef.current;
              riftPendingResultRef.current = null;
              resolveReceipt(null);
            }
            if (!receivedInit) {
              receivedInit = true;
              onConnectError?.();
            }
          };
          ws.onclose = onDrop;
          ws.onerror = onDrop;
        } catch {
          onConnectError?.();
        }
      };

      const finishEnterWithSnapshot = async (snapshot: RiftStateSnapshot) => {
        setRiftInitialSnapshot(snapshot);
        setRiftTransition({
          direction: 'enter',
          progress: 68,
          ready: false,
          statusText: t('Đang nạp bản đồ & ảnh đại diện...', 'Loading arena & circular avatars...'),
        });

        const avatarUrls = Array.from(
          new Set(
            snapshot.players
              .map((p) => {
                if (p.customAvatarUrl) return p.customAvatarUrl;
                if (p.avatarId.startsWith('planet_')) return null;
                const ch = getChibiById(p.avatarId);
                return ch.avatarImage ?? ch.image;
              })
              .filter((u): u is string => Boolean(u))
          )
        );
        await Promise.race([
          Promise.all(
            avatarUrls.map(
              (url) =>
                new Promise<void>((resolve) => {
                  const img = new Image();
                  img.referrerPolicy = 'no-referrer';
                  img.onload = () => resolve();
                  img.onerror = () => resolve();
                  img.src = url;
                })
            )
          ),
          new Promise<void>((resolve) => window.setTimeout(resolve, 1400)),
        ]);

        window.clearTimeout(safetyTimer);
        setInSpatialRift(true);
        setRiftTransition({
          direction: 'enter',
          progress: 100,
          ready: true,
          statusText: t('Đồng bộ không gian hoàn tất', 'Rift sync complete'),
        });
      };

      const resolvedRiftAvatarUrl =
        accountUserRef.current?.customAvatarUrl ||
        (isNotriSelfRef.current ? notriStyleRef.current.customAvatarUrl : null) ||
        user?.photoURL ||
        null;

      sock.emit(
        'rift:join',
        { delta: true, customAvatarUrl: resolvedRiftAvatarUrl },
        async (res: {
          ok?: boolean;
          mode?: 'cloud' | 'local';
          snapshot?: RiftStateSnapshot;
          wsTicket?: string;
          cloudWsUrl?: string;
          cloudTicket?: string;
          error?: string;
        }) => {
          if (!res?.ok) {
            window.clearTimeout(safetyTimer);
            setRiftTransition(null);
            showToast(res?.error || t('Không thể tiến vào Khe nứt lúc này.', 'Could not enter Spatial Rift.'));
            return;
          }

          // CLOUD RUN MODE: connect directly to Google Cloud Run binary WebSocket (zero VPS game traffic!)
          if (res.mode === 'cloud' && res.cloudWsUrl && res.cloudTicket) {
            setRiftTransition({
              direction: 'enter',
              progress: 48,
              ready: false,
              statusText: t('Đang kết nối máy chủ Cloud Run tốc độ cao...', 'Connecting to Google Cloud Run arena...'),
            });
            const cloudUrlObj = new URL(res.cloudWsUrl);
            cloudUrlObj.searchParams.set('ticket', res.cloudTicket);
            let settledCloud = false;
            const cloudInitTimer = window.setTimeout(() => {
              if (settledCloud) return;
              settledCloud = true;
              closeRiftFastLane();
              // Cleanly release inRift state on main VPS if Cloud Run unreachable
              sock.emit('rift:leave', {
                returnX: riftReturnPosRef.current.x,
                returnY: riftReturnPosRef.current.y,
              });
              window.clearTimeout(safetyTimer);
              setRiftTransition(null);
              showToast(t('Không thể kết nối Cloud Run Khe nứt lúc này.', 'Could not reach Cloud Run Rift server.'));
            }, 6500);

            openRiftBinarySocket(
              cloudUrlObj.toString(),
              true,
              (cloudSnap) => {
                if (settledCloud) return;
                settledCloud = true;
                window.clearTimeout(cloudInitTimer);
                void finishEnterWithSnapshot(cloudSnap);
              },
              () => {
                if (settledCloud) return;
                settledCloud = true;
                window.clearTimeout(cloudInitTimer);
                closeRiftFastLane();
                sock.emit('rift:leave', {
                  returnX: riftReturnPosRef.current.x,
                  returnY: riftReturnPosRef.current.y,
                });
                window.clearTimeout(safetyTimer);
                setRiftTransition(null);
                showToast(t('Kết nối Cloud Run bị gián đoạn.', 'Cloud Run Rift connection interrupted.'));
              }
            );
            return;
          }

          // LOCAL VPS MODE
          if (!res.snapshot) {
            window.clearTimeout(safetyTimer);
            setRiftTransition(null);
            showToast(res?.error || t('Không thể tiến vào Khe nứt lúc này.', 'Could not enter Spatial Rift.'));
            return;
          }

          if (res.wsTicket) {
            try {
              const baseHttp = getSocketUrl() || window.location.origin;
              const urlObj = new URL(baseHttp, window.location.origin);
              urlObj.protocol = urlObj.protocol === 'https:' ? 'wss:' : 'ws:';
              urlObj.pathname = '/ws-rift';
              urlObj.search = `?ticket=${encodeURIComponent(res.wsTicket)}`;
              openRiftBinarySocket(urlObj.toString(), false);
            } catch {
              // Seamless fallback to Socket.IO delta channel
            }
          }

          await finishEnterWithSnapshot(res.snapshot);
        }
      );
    },
    [showToast, t]
  );

  const handleExitSpatialRift = useCallback(() => {
    if (!inSpatialRiftRef.current && !riftTransitionRef.current) return;
    if (riftTransitionRef.current?.direction === 'exit') return;

    const returnTarget = riftReturnPosRef.current;
    setRiftTransition({
      direction: 'exit',
      progress: 42,
      ready: false,
      statusText: t('Đang quay lại khu vực gần Khe nứt...', 'Returning near Spatial Rift...'),
    });

    const finalizeReturn = (rx: number, ry: number) => {
      const existingRaw = riftRawWsRef.current;
      riftRawWsRef.current = null;
      riftCloudModeRef.current = false;
      if (riftPendingResultRef.current) {
        const resolveReceipt = riftPendingResultRef.current;
        riftPendingResultRef.current = null;
        resolveReceipt(null);
      }
      if (existingRaw) {
        try {
          existingRaw.close();
        } catch {
          // ignore
        }
      }
      for (const pending of riftPendingPingsRef.current.values()) {
        window.clearTimeout(pending.timer);
        pending.resolve(null);
      }
      riftPendingPingsRef.current.clear();

      walkTargetRef.current = null;
      setWalkTarget(null);
      selfPosRef.current = {
        ...selfPosRef.current,
        x: rx,
        y: ry,
        facing: 'left',
        isMoving: false,
      };
      spatialStore.setSelfTransform(selfIdRef.current, rx, ry, 'left', false);
      setUsers((prev) =>
        prev.map((u) =>
          u.id === selfIdRef.current
            ? { ...u, x: rx, y: ry, facing: 'left', isMoving: false, inRift: false }
            : u
        )
      );
      handleCameraChange({ x: rx, y: ry }, true);
      setInSpatialRift(false);
      setRiftInitialSnapshot(null);
      setRiftTransition({
        direction: 'exit',
        progress: 100,
        ready: true,
        statusText: t('Đã định vị điểm trở về', 'Return coordinates locked'),
      });
      triggerTeleportFx([selfIdRef.current]);
    };

    const runExitHandshake = async () => {
      // In Cloud Run mode: request final HMAC-signed session receipt before closing Cloud Run WS!
      let signedResult: string | undefined;
      const rawWs = riftRawWsRef.current;
      if (riftCloudModeRef.current && rawWs && rawWs.readyState === WebSocket.OPEN) {
        signedResult =
          (await new Promise<string | null>((resolve) => {
            const timer = window.setTimeout(() => {
              if (riftPendingResultRef.current === onDone) {
                riftPendingResultRef.current = null;
              }
              resolve(null);
            }, 700);
            const onDone = (receipt: string | null) => {
              window.clearTimeout(timer);
              resolve(receipt);
            };
            riftPendingResultRef.current = onDone;
            try {
              rawWs.send(new Uint8Array([RIFT_BIN_OP_LEAVE]));
            } catch {
              onDone(null);
            }
          })) ?? undefined;
      }

      const sock = socketRef.current;
      if (!sock?.connected) {
        finalizeReturn(returnTarget.x, returnTarget.y);
        return;
      }

      let settled = false;
      const fallbackTimer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        finalizeReturn(returnTarget.x, returnTarget.y);
      }, 2500);

      sock.emit(
        'rift:leave',
        { returnX: returnTarget.x, returnY: returnTarget.y, signedResult },
        (res?: { ok?: boolean; x?: number; y?: number }) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(fallbackTimer);
          finalizeReturn(
            typeof res?.x === 'number' ? res.x : returnTarget.x,
            typeof res?.y === 'number' ? res.y : returnTarget.y
          );
        }
      );
    };

    void runExitHandshake();
  }, [handleCameraChange, spatialStore, t, triggerTeleportFx]);

  const handleSubscribeRiftStream = useCallback(
    (handlers: {
      onFull: (snap: RiftStateSnapshot) => void;
      onDelta: (delta: RiftDeltaPacket) => void;
    }) => {
      riftStreamListenersRef.current = handlers;
      return () => {
        if (riftStreamListenersRef.current === handlers) {
          riftStreamListenersRef.current = {};
        }
      };
    },
    []
  );

  const encodeRiftCoordsBin = (op: number, worldX: number, worldY: number): ArrayBuffer => {
    const buf = new ArrayBuffer(5);
    const view = new DataView(buf);
    view.setUint8(0, op);
    view.setUint16(1, Math.max(0, Math.min(65535, Math.round(worldX))), true);
    view.setUint16(3, Math.max(0, Math.min(65535, Math.round(worldY))), true);
    return buf;
  };

  const handleRiftInput = useCallback((worldX: number, worldY: number) => {
    const rawWs = riftRawWsRef.current;
    if (rawWs && rawWs.readyState === WebSocket.OPEN) {
      if (rawWs.bufferedAmount <= 1024) {
        rawWs.send(encodeRiftCoordsBin(RIFT_BIN_OP_INPUT, worldX, worldY));
      }
      return;
    }
    socketRef.current?.volatile.emit('rift:input', [Math.round(worldX), Math.round(worldY)]);
  }, []);

  const handleRiftSplit = useCallback((worldX?: number, worldY?: number) => {
    const rawWs = riftRawWsRef.current;
    if (
      rawWs &&
      rawWs.readyState === WebSocket.OPEN &&
      typeof worldX === 'number' &&
      typeof worldY === 'number'
    ) {
      rawWs.send(encodeRiftCoordsBin(RIFT_BIN_OP_SPLIT, worldX, worldY));
      return;
    }
    if (typeof worldX === 'number' && typeof worldY === 'number') {
      socketRef.current?.emit('rift:split', [Math.round(worldX), Math.round(worldY)]);
    } else {
      socketRef.current?.emit('rift:split');
    }
  }, []);

  const handleRiftEject = useCallback((worldX?: number, worldY?: number) => {
    const rawWs = riftRawWsRef.current;
    if (
      rawWs &&
      rawWs.readyState === WebSocket.OPEN &&
      typeof worldX === 'number' &&
      typeof worldY === 'number'
    ) {
      rawWs.send(encodeRiftCoordsBin(RIFT_BIN_OP_EJECT, worldX, worldY));
      return;
    }
    if (typeof worldX === 'number' && typeof worldY === 'number') {
      socketRef.current?.emit('rift:eject', [Math.round(worldX), Math.round(worldY)]);
    } else {
      socketRef.current?.emit('rift:eject');
    }
  }, []);

  const handleRiftRespawn = useCallback(() => {
    const rawWs = riftRawWsRef.current;
    if (rawWs && rawWs.readyState === WebSocket.OPEN) {
      rawWs.send(new Uint8Array([RIFT_BIN_OP_RESPAWN]));
      return;
    }
    socketRef.current?.emit('rift:respawn');
  }, []);

  const handleRiftPing = useCallback(
    (): Promise<{ rttMs: number; transport: string } | null> =>
      new Promise((resolve) => {
        const rawWs = riftRawWsRef.current;
        if (rawWs && rawWs.readyState === WebSocket.OPEN) {
          const pingId = (riftPingSeqRef.current = (riftPingSeqRef.current + 1) >>> 0 || 1);
          const buf = new ArrayBuffer(5);
          const view = new DataView(buf);
          view.setUint8(0, RIFT_BIN_OP_PING);
          view.setUint32(1, pingId, true);
          const started = performance.now();
          const timer = window.setTimeout(() => {
            if (riftPendingPingsRef.current.delete(pingId)) {
              resolve(null);
            }
          }, 2500);
          riftPendingPingsRef.current.set(pingId, { started, timer, resolve });
          rawWs.send(buf);
          return;
        }

        const sock = socketRef.current;
        if (!sock?.connected) {
          resolve(null);
          return;
        }
        const started = performance.now();
        let done = false;
        const timer = window.setTimeout(() => {
          if (!done) {
            done = true;
            resolve(null);
          }
        }, 2500);
        const transport = sock.io?.engine?.transport?.name || 'ws';
        sock.emit('rift:ping', Date.now(), () => {
          if (done) return;
          done = true;
          window.clearTimeout(timer);
          resolve({ rttMs: Math.max(1, Math.round(performance.now() - started)), transport });
        });
      }),
    []
  );

  const handleOpenNotriCenter = useCallback(() => {
    if (isNotriSelfRef.current) {
      setNotriCustomTab('benefits');
      setShowNotriCustomModal(true);
    } else {
      setNotriUpgradeReason(null);
      setShowNotriUpgradeModal(true);
    }
  }, []);

  const handleRequestChangeSelfAvatar = useCallback(() => {
    setUserProfileInitialTab('profile');
    setShowUserProfileModal(true);
  }, []);

  const handleProfileSaved = useCallback(
    (updated: AccountUser) => {
      accountUserRef.current = updated;
      setAccountUser(updated);
      const nextProfile: SavedProfile = {
        ...selfProfileRef.current,
        name: updated.displayName || selfProfileRef.current.name,
        avatarId: updated.avatarId || selfProfileRef.current.avatarId,
      };
      selfProfileRef.current = nextProfile;
      setSelfProfile(nextProfile);
      saveProfileToStorage(nextProfile);
      if (updated.notriStyle) {
        const mergedStyle = normalizeNotriStyle({
          ...updated.notriStyle,
          customAvatarUrl: updated.customAvatarUrl ?? updated.notriStyle.customAvatarUrl ?? null,
        });
        notriStyleRef.current = mergedStyle;
        setNotriStyle(mergedStyle);
        saveNotriStyleToStorage(mergedStyle);
      } else if (updated.customAvatarUrl !== undefined) {
        const mergedStyle = normalizeNotriStyle({
          ...notriStyleRef.current,
          customAvatarUrl: updated.customAvatarUrl ?? null,
        });
        notriStyleRef.current = mergedStyle;
        setNotriStyle(mergedStyle);
        saveNotriStyleToStorage(mergedStyle);
      }
      setUsers((prev) =>
        prev.map((u) =>
          u.id === selfIdRef.current
            ? {
                ...u,
                name: nextProfile.name,
                avatarId: nextProfile.avatarId,
                username: updated.username,
                customAvatarUrl: updated.customAvatarUrl ?? null,
                presenceStatus: updated.presenceStatus ?? 'online',
                bioStatus: updated.bioStatus ?? null,
                profileBannerColor: updated.profileBannerColor ?? null,
                profileBorderId: updated.profileBorderId ?? null,
              }
            : u
        )
      );
      socketRef.current?.emit('avatar:update', {
        name: nextProfile.name,
        avatarId: nextProfile.avatarId,
      });
      showToast(t('Đã cập nhật hồ sơ cá nhân.', 'Profile updated.'));
    },
    [showToast, t]
  );

  const handleGuestNameUpdated = useCallback(
    (nextNameRaw: string) => {
      const cleanName = nextNameRaw.trim().slice(0, 24);
      if (!cleanName) return;
      const nextProfile: SavedProfile = {
        ...selfProfileRef.current,
        name: cleanName,
      };
      selfProfileRef.current = nextProfile;
      setSelfProfile(nextProfile);
      saveProfileToStorage(nextProfile);
      setUsers((prev) =>
        prev.map((u) => (u.id === selfIdRef.current ? { ...u, name: cleanName } : u))
      );
      socketRef.current?.emit('avatar:update', { name: cleanName });
    },
    []
  );

  const handleSaveNotriCustomization = useCallback(
    async (
      nextStyle: NotriStyleConfig,
      newAvatarDataUrl?: string | null
    ): Promise<{ ok: boolean; error?: string }> => {
      const sock = socketRef.current;
      if (!sock?.connected) {
        const merged = normalizeNotriStyle(nextStyle);
        notriStyleRef.current = merged;
        setNotriStyle(merged);
        saveNotriStyleToStorage(merged);
        setUsers((prev) =>
          prev.map((u) =>
            u.id === selfIdRef.current
              ? {
                  ...u,
                  isNotri: true,
                  notriStyle: merged,
                  customAvatarUrl: merged.customAvatarUrl ?? null,
                }
              : u
          )
        );
        showToast('Đã áp dụng tùy biến NOTRI.');
        return { ok: true };
      }

      return new Promise((resolve) => {
        sock.emit(
          'notri:update-style',
          { style: nextStyle, newAvatarDataUrl },
          (res?: {
            ok: boolean;
            error?: string;
            notriStyle?: NotriStyleConfig;
            customAvatarUrl?: string | null;
            avatarUpdatedAt?: number | null;
          }) => {
            if (!res?.ok) {
              resolve({
                ok: false,
                error: res?.error || 'Không thể lưu tùy biến NOTRI.',
              });
              return;
            }
            const applied = normalizeNotriStyle(res.notriStyle ?? nextStyle);
            if (res.avatarUpdatedAt !== undefined) {
              applied.avatarUpdatedAt = res.avatarUpdatedAt;
              setSelfAvatarUpdatedAt(res.avatarUpdatedAt);
            }
            notriStyleRef.current = applied;
            setNotriStyle(applied);
            saveNotriStyleToStorage(applied);
            const appliedAvatar = res.customAvatarUrl ?? applied.customAvatarUrl ?? null;
            setAccountUser((prev) =>
              prev
                ? {
                    ...prev,
                    notriStyle: applied,
                    customAvatarUrl: appliedAvatar,
                  }
                : prev
            );
            setUsers((prev) =>
              prev.map((u) =>
                u.id === selfIdRef.current
                  ? {
                      ...u,
                      isNotri: true,
                      notriStyle: applied,
                      customAvatarUrl: res.customAvatarUrl ?? applied.customAvatarUrl ?? null,
                    }
                  : u
              )
            );
            showToast(
              newAvatarDataUrl !== undefined
                ? 'Đã cập nhật ảnh đại diện & tùy biến NOTRI!'
                : 'Đã cập nhật tùy biến NOTRI!'
            );
            resolve({ ok: true });
          }
        );
      });
    },
    [showToast]
  );

  const handleSendChatMessage = useCallback(
    (rawText: string) => {
      if (Date.now() < spamCooldownUntilRef.current) return;
      const cleaned = rawText.trim().slice(0, 260);
      if (!cleaned) return;
      const msg: ChatMessage = {
        id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId: selfIdRef.current,
        userName: selfProfileRef.current.name,
        avatarId: selfProfileRef.current.avatarId,
        customAvatarUrl: isNotriSelfRef.current ? notriStyleRef.current.customAvatarUrl ?? null : null,
        isAdmin: isAdminRef.current,
        isNotri: isNotriSelfRef.current,
        notriStyle: isNotriSelfRef.current ? notriStyleRef.current : undefined,
        text: cleaned,
        createdAt: Date.now(),
      };
      if (socketRef.current?.connected) {
        socketRef.current.emit('chat:send', { id: msg.id, text: cleaned });
      } else if (/^\/(?:code|ma|mã)(?:\s|$)/i.test(cleaned)) {
        showToast('Cần kết nối máy chủ để nhập mã bí mật /code.');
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
      if (Date.now() < spamCooldownUntilRef.current || !getReactionOptionById(reactionId)) return;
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
    },
    [selfProfile.name]
  );

  const handleCursorMove = useCallback((x: number, y: number) => {
    if (cursorVisibilityRef.current !== 'mutual') return;
    const now = performance.now();
    if (now - lastCursorEmitRef.current > 65) {
      lastCursorEmitRef.current = now;
      socketRef.current?.emit('cursor:move', {
        x: Math.round(x),
        y: Math.round(y),
      });
    }
  }, []);

  const handleToggleCursorVisibility = useCallback(() => {
    const nextMode: CursorVisibilityMode = cursorVisibilityRef.current === 'off' ? 'mutual' : 'off';
    cursorVisibilityRef.current = nextMode;
    setCursorVisibility(nextMode);
    if (nextMode === 'off') {
      spatialStore.hideAllRemoteCursors();
    }
    socketRef.current?.emit('cursor:visibility', { mode: nextMode });
    showToast(
      nextMode === 'mutual'
        ? t('Đã bật hiển thị con trỏ lẫn nhau.', 'Mutual cursor visibility enabled.')
        : t('Đã tắt hiển thị con trỏ.', 'Cursor visibility turned off.')
    );
  }, [showToast, spatialStore, t]);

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
        infoCenter: infoCenterNotice,
      }),
    [barriers, images, infoCenterNotice, lessonTitle, shapes, strokes, texts]
  );

  const handleLoadDocument = useCallback(
    (doc: BoardDocument, driveFileId: string | null) => {
      pushUndoSnapshot();
      const nextBarriers = doc.barriers ?? [];
      const nextInfoCenter = sanitizeInfoCenterNotice(doc.infoCenter);
      setLessonTitle(doc.title);
      setStrokes(doc.strokes);
      setTexts(doc.texts);
      setImages(doc.images);
      setShapes(doc.shapes);
      setBarriers(nextBarriers);
      infoCenterNoticeRef.current = nextInfoCenter;
      setInfoCenterNotice(nextInfoCenter);
      setActiveDriveFileId(driveFileId);
      socketRef.current?.emit('board:replace', {
        title: doc.title,
        strokes: doc.strokes,
        texts: doc.texts,
        images: doc.images,
        shapes: doc.shapes,
        barriers: nextBarriers,
        infoCenter: nextInfoCenter,
      });
    },
    [pushUndoSnapshot]
  );

  // Stage 2: IndexedDB local auto-draft + beforeunload guard for unsaved Private rooms
  useEffect(() => {
    if (!isPrivateRoom || !privateRoomDirty) return;
    if (!hasMeaningfulBoardContent({ strokes, texts, images, shapes, barriers, infoCenter: infoCenterNotice })) {
      setPrivateRoomDirty(false);
      void deletePrivateRoomDraft(roomId);
      return;
    }

    const timer = window.setTimeout(() => {
      const doc = serializeBoardDocument({
        title: lessonTitle,
        strokes,
        texts,
        images,
        shapes,
        barriers,
        infoCenter: infoCenterNotice,
      });
      void savePrivateRoomDraft(roomId, { title: lessonTitle || roomId, document: doc });
    }, ANVA_CONFIG.persistence.privateDraftDebounceMs);

    return () => window.clearTimeout(timer);
  }, [barriers, images, infoCenterNotice, isPrivateRoom, lessonTitle, privateRoomDirty, roomId, shapes, strokes, texts]);

  useEffect(() => {
    if (!isPrivateRoom || !privateRoomDirty) return;

    const persistNow = () => {
      const cur = boardStateRef.current;
      const curInfoCenter = infoCenterNoticeRef.current;
      if (!hasMeaningfulBoardContent({ ...cur, infoCenter: curInfoCenter })) return;
      const doc = serializeBoardDocument({
        title: lessonTitle,
        strokes: cur.strokes,
        texts: cur.texts,
        images: cur.images,
        shapes: cur.shapes,
        barriers: cur.barriers,
        infoCenter: curInfoCenter,
      });
      void savePrivateRoomDraft(roomId, { title: lessonTitle || roomId, document: doc });
    };

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!hasMeaningfulBoardContent(boardStateRef.current)) return;
      persistNow();
      e.preventDefault();
      e.returnValue = '';
    };

    const onVisibilityChange = () => {
      if (document.hidden) persistNow();
    };

    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('pagehide', persistNow);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('pagehide', persistNow);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [isPrivateRoom, lessonTitle, privateRoomDirty, roomId]);

  const handleRestoreLocalDraft = useCallback(() => {
    if (!availableLocalDraft) return;
    handleLoadDocument(availableLocalDraft.document, null);
    setAvailableLocalDraft(null);
    setPrivateRoomDirty(true);
    showToast('Đã khôi phục bản nháp cục bộ của phòng.');
  }, [availableLocalDraft, handleLoadDocument, showToast]);

  const handleDismissLocalDraft = useCallback(() => {
    if (availableLocalDraft) {
      void deletePrivateRoomDraft(availableLocalDraft.roomId);
    }
    setAvailableLocalDraft(null);
  }, [availableLocalDraft]);

  const handleSavePrivateRoomAndLeave = useCallback(
    async (replaceExisting: boolean) => {
      if (!pendingLeaveAction) return;
      setLeaveSaving(true);
      setLeaveError(null);
      try {
        const doc = buildCurrentDocument();
        const res = await accountSavePrivateRoom({
          roomId,
          title: lessonTitle && lessonTitle !== 'Anva World' ? lessonTitle : roomId,
          document: doc,
          replaceExisting,
        });
        if (!res.ok && res.quotaReached) {
          setLeaveOverwritePrompt({
            quota: res.quota,
            existingRooms: res.existingRooms,
          });
          return;
        }
        await deletePrivateRoomDraft(roomId);
        setPrivateRoomDirty(false);
        showToast(`Đã lưu phòng riêng ${roomId} vào tài khoản.`);
        performSwitchRoom(pendingLeaveAction.nextRoom, pendingLeaveAction.options);
      } catch (err) {
        setLeaveError(
          err instanceof Error && err.message
            ? err.message
            : 'Không thể lưu phòng riêng tư. Vui lòng thử lại.'
        );
      } finally {
        setLeaveSaving(false);
      }
    },
    [buildCurrentDocument, lessonTitle, pendingLeaveAction, performSwitchRoom, roomId, showToast]
  );

  const handleDiscardAndLeave = useCallback(() => {
    if (!pendingLeaveAction) return;
    void deletePrivateRoomDraft(roomId);
    setPrivateRoomDirty(false);
    performSwitchRoom(pendingLeaveAction.nextRoom, pendingLeaveAction.options);
  }, [pendingLeaveAction, performSwitchRoom, roomId]);

  const handleExportLocalAndLeave = useCallback(() => {
    if (!pendingLeaveAction) return;
    const doc = buildCurrentDocument();
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${roomId}.anva.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    void deletePrivateRoomDraft(roomId);
    setPrivateRoomDirty(false);
    showToast(`Đã tải bản sao phòng ${roomId} về máy.`);
    performSwitchRoom(pendingLeaveAction.nextRoom, pendingLeaveAction.options);
  }, [buildCurrentDocument, pendingLeaveAction, performSwitchRoom, roomId, showToast]);

  const handleOpenSavedPrivateRoom = useCallback(
    (savedRoomId: string, doc: BoardDocument) => {
      const normalized = normalizeRoomCode(savedRoomId);
      if (normalized === roomId) {
        handleLoadDocument(doc, null);
        setPrivateRoomDirty(false);
        showToast(`Đã nạp phòng riêng ${normalized}.`);
      } else {
        pendingHydrateDocRef.current = { roomId: normalized, doc };
        performSwitchRoom(normalized);
        showToast(`Đang mở phòng riêng ${normalized}...`);
      }
    },
    [handleLoadDocument, performSwitchRoom, roomId, showToast]
  );

  const handleDownloadPrivateRoomFile = useCallback(() => {
    const doc = buildCurrentDocument();
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${roomId}.anva.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(
      t(
        `Đã tải tệp ${roomId}.anva.json — bạn có thể up tệp này lên sau để tạo lại phòng.`,
        `Downloaded ${roomId}.anva.json — re-upload anytime to recreate this room.`
      )
    );
  }, [buildCurrentDocument, roomId, showToast, t]);

  const handleUploadPrivateRoomSessionFile = useCallback(
    async (file: File, preferredRoomId?: string) => {
      try {
        const text = await file.text();
        const parsed = parseBoardDocument(JSON.parse(text));
        const fromFileName = file.name
          .replace(/\.anva\.json$/i, '')
          .replace(/\.json$/i, '')
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9_-]/g, '')
          .slice(0, 24);
        const targetRoomId =
          preferredRoomId && !isPublicRoom(preferredRoomId)
            ? normalizeRoomCode(preferredRoomId)
            : fromFileName && !isPublicRoom(fromFileName)
            ? normalizeRoomCode(fromFileName)
            : !isPublicRoom(roomId)
            ? roomId
            : `ANVA-P${Math.floor(100 + Math.random() * 900)}`;

        handleOpenSavedPrivateRoom(targetRoomId, parsed);
      } catch {
        showToast(
          t(
            'Tệp phiên phòng không hợp lệ. Vui lòng chọn đúng tệp .anva.json đã lưu.',
            'Invalid room session file. Please select a saved .anva.json file.'
          )
        );
      }
    },
    [handleOpenSavedPrivateRoom, roomId, showToast, t]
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
        } else if (sh.kind === 'custom') {
          const pts = getCustomShapePoints(sh.customPoints);
          pts.forEach((p, i) => {
            const px = sh.x + (sh.width * p.x) / 100;
            const py = sh.y + (sh.height * p.y) / 100;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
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

  const isTeacherSelf = isPrivateHostSelf;
  const canSelectHost =
    isPrivateRoom &&
    (!roomFirstUserId || roomFirstUserId === selfId) &&
    (!roomHostId || roomHostId === selfId);
  const canManageRoomPassword =
    isPrivateRoom &&
    (isAdminSelf || roomHostId === selfId || roomFirstUserId === selfId || users.length <= 1);

  const selectedBoardObject = useMemo<SelectedBoardObject | null>(() => {
    if (!selectedObjectRef) return null;
    if (selectedObjectRef.kind === 'stroke') {
      const item = strokes.find((s) => s.id === selectedObjectRef.id);
      if (
        !item ||
        (!canModerate &&
          !canUserDeleteElement(item.authorId, selfId, isAdminSelf) &&
          !canEditElement(item.authorId, selfId, item.id, editGrantId, isAdminSelf))
      ) {
        return null;
      }
      const groupMembers = getStrokeGroupMembers(strokes, item.id);
      return { kind: 'stroke', item, groupIds: groupMembers.map((m) => m.id) };
    }
    if (selectedObjectRef.kind === 'text') {
      const item = texts.find((t) => t.id === selectedObjectRef.id);
      if (!item || (!canModerate && !canEditElement(item.authorId, selfId, item.id, editGrantId, isAdminSelf))) {
        return null;
      }
      return { kind: 'text', item };
    }
    if (selectedObjectRef.kind === 'image') {
      const item = images.find((im) => im.id === selectedObjectRef.id);
      if (!item || (!canModerate && !canEditElement(item.authorId, selfId, item.id, editGrantId, isAdminSelf))) {
        return null;
      }
      return { kind: 'image', item };
    }
    if (selectedObjectRef.kind === 'barrier') {
      const item = barriers.find((b) => b.id === selectedObjectRef.id);
      if (!item || (!canModerate && !canEditElement(item.authorId, selfId, item.id, editGrantId, isAdminSelf))) {
        return null;
      }
      return { kind: 'barrier', item };
    }
    const item = shapes.find((sh) => sh.id === selectedObjectRef.id);
    if (!item || (!canModerate && !canEditElement(item.authorId, selfId, item.id, editGrantId, isAdminSelf))) {
      return null;
    }
    return { kind: 'shape', item };
  }, [barriers, canModerate, editGrantId, images, isAdminSelf, selectedObjectRef, selfId, shapes, strokes, texts]);

  const handleEditingTextIdChange = useCallback((id: string | null) => {
    editingTextIdRef.current = id;
  }, []);

  const handleBlockedZoneNotice = useCallback(
    (ownerName: string) => {
      showToast(
        t(
          `Vùng kết giới của ${ownerName} đã được khóa, không thể can thiệp.`,
          `${ownerName}'s barrier zone is locked and cannot be edited.`
        )
      );
    },
    [showToast, t]
  );

  const handleStylusTelemetry = useCallback(
    (p: number) => {
      if (!showSettingsBarRef.current || !stylusModeEnabledRef.current) return;
      const now = performance.now();
      if (p === 0 || now - lastStylusTelemetryTsRef.current >= 40) {
        lastStylusTelemetryTsRef.current = now;
        stylusPressureChannel.emit(p);
      }
    },
    [stylusPressureChannel]
  );

  const handleStageViewportResize = useCallback((w: number, h: number) => {
    stageSizeRef.current = { width: w, height: h };
  }, []);

  const isTopBarVisible =
    Boolean(selectedBoardObject) ||
    showSettingsBar ||
    tool === 'text' ||
    tool === 'rect' ||
    tool === 'arrow' ||
    tool === 'pen' ||
    tool === 'highlighter' ||
    tool === 'eraser' ||
    tool === 'barrier';

  const isWorldBlurred = entryPhase !== 'ready' && !isWorldRevealing;

  return (
    <div
      data-entry-phase={entryPhase}
      data-world-blurred={isWorldBlurred ? 'true' : 'false'}
      className="h-screen w-screen overflow-hidden flex flex-col bg-[#E5E9F0]"
    >
      {entryPhase === 'splash' && (
        <SplashLoaderScreen
          onLoaded={handleSplashLoaded}
          onStartGesture={startOpeningBgm}
          isBgmMuted={isBgmMuted}
          isBgmPlaying={isBgmPlaying}
          onToggleBgmMute={handleToggleBgmMute}
        />
      )}

      {entryPhase === 'opening' && (
        <CircleIntroTransition
          mode="opener"
          onRevealStart={() => setIsOpenerRevealing(true)}
          onComplete={handleOpenerComplete}
        />
      )}

      {entryPhase === 'world-loading' && (
        <CircleIntroTransition
          key={worldLoadSessionKey}
          mode="world-load"
          playerName={selfProfile.name}
          isRoomSwitch={isRoomSwitching}
          targetRoomId={roomId}
          isReadyToReveal={isMapReady}
          loadProgress={mapLoadProgress}
          statusText={mapLoadStatus}
          onRevealStart={() => setIsWorldRevealing(true)}
          onComplete={handleWorldLoadingComplete}
        />
      )}

      {/* Live Anva World Workspace — mounted only after room & character are confirmed (and unmounted
          while inside full-screen Pro Studio) so initial splash + character selection load fast with
          zero background WhiteboardStage DOM/SVG/Chibi overhead. */}
      {inWorkspace && !isIsolatedCreativeOpen && (
      <div
        data-testid="anva-world-shell"
        className={`flex-1 min-h-0 flex flex-col ${
          isWorldBlurred ? 'pointer-events-none select-none' : ''
        }`}
      >
      {/* Minimalist Endfield × Wuling Workspace Top Bar (Auto-collapsed compact bar on mobile) */}
      <header className="relative shrink-0 z-[35] has-[.notification-panel]:z-[55] bg-white border-b border-slate-200 px-2 sm:px-4 flex items-center justify-between gap-1.5 lg:gap-4 h-13">
        {/* Zone 1: Unified Brand Logo // Mode Switcher (Anva World / Anva Design / Anva Studio) */}
        <div
          data-testid="header-brand-title"
          className="flex items-center min-w-0 select-none"
        >
          <AnvaModeSwitcher
            activeMode="world"
            onSelectMode={(mode: AnvaWorkspaceMode) => {
              if (mode === 'world') return;
              setShowDesignConfirmModal(false);
              setSelectedObjectRef(null);
              setSpectatingUserId(null);
              setEditingProArtwork(null);
              if (mode === 'design') {
                setIsProStudioOpen(false);
                setIsDesignModeOpen(true);
              } else {
                setIsDesignModeOpen(false);
                setIsProStudioOpen(true);
              }
            }}
          />
        </div>

        {/* Zone 2: Center Room Selector, NOTRI Top-Center Icon Button & Role Metadata */}
        <div className="flex items-center gap-2.5 sm:gap-3 text-xs text-slate-500">
          <div ref={roomDropdownRef} className="relative hidden md:block">
            <button
              type="button"
              data-testid="header-room-selector-btn"
              aria-haspopup="listbox"
              aria-expanded={showRoomDropdown}
              onClick={() => setShowRoomDropdown((v) => !v)}
              className="flex items-center gap-1.5 px-2 py-1 text-slate-800 hover:text-[#2563EB] hover:bg-slate-100/80 transition-colors font-mono-tech font-semibold whitespace-nowrap"
              title={t('Chọn hoặc chuyển phòng', 'Select or switch room')}
            >
              <span className="max-w-24 truncate xl:max-w-44">{roomId}</span>
              <svg
                width="10"
                height="10"
                viewBox="0 0 12 12"
                fill="currentColor"
                aria-hidden="true"
                className={`text-slate-500 transition-transform duration-150 ${
                  showRoomDropdown ? 'rotate-180 text-[#2563EB]' : ''
                }`}
              >
                <polygon points="2,3.5 10,3.5 6,8.5" />
              </svg>
            </button>

            {showRoomDropdown && (
              <div
                data-testid="header-room-dropdown"
                role="listbox"
                aria-label={t('Danh sách phòng', 'Room list')}
                className="absolute left-1/2 -translate-x-1/2 top-full mt-2 w-64 bg-white border border-slate-200 shadow-2xl z-50 overflow-hidden"
              >
                <div className="h-1 w-full bg-[#111827] flex">
                  <div className="w-12 bg-[#2563EB]" />
                  <div className="w-6 bg-[#FACC15]" />
                </div>
                <div className="p-2 space-y-1">
                  <div className="px-2 py-1 font-mono-tech text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    {t('Phòng công cộng', 'Public Rooms')}
                  </div>
                  {PRESET_PUBLIC_ROOMS.map((preset) => {
                    const active = roomId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        data-testid={`header-room-option-${preset.id}`}
                        onClick={() => {
                          if (!active) {
                            switchToRoom(preset.id);
                          }
                          setShowRoomDropdown(false);
                        }}
                        className={`w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left transition-colors ${
                          active
                            ? 'bg-blue-50 text-[#2563EB] font-semibold'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-mono-tech text-xs font-bold truncate">
                            {preset.id}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {t(preset.labelVi, preset.labelEn)}
                          </div>
                        </div>
                        {active && <Check className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" />}
                      </button>
                    );
                  })}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const cleaned = headerRoomInput
                      .trim()
                      .toUpperCase()
                      .replace(/[^A-Z0-9_-]/g, '');
                    if (cleaned && cleaned !== roomId) {
                      switchToRoom(cleaned);
                    }
                    setHeaderRoomInput('');
                    setShowRoomDropdown(false);
                  }}
                  className="p-2 border-t border-slate-100 bg-slate-50 flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={headerRoomInput}
                    onChange={(e) => setHeaderRoomInput(e.target.value)}
                    placeholder={t('Nhập mã phòng khác...', 'Enter room code...')}
                    maxLength={24}
                    className="flex-1 min-w-0 h-8 px-2 text-xs font-mono-tech bg-white border border-slate-200 focus:border-[#2563EB] focus:outline-none text-[#111827]"
                  />
                  <button
                    type="submit"
                    className="h-8 px-2.5 bg-[#111827] text-white text-xs font-semibold hover:bg-slate-800 transition-colors shrink-0"
                  >
                    {t('Vào', 'Go')}
                  </button>
                </form>
              </div>
            )}
          </div>
          <span aria-hidden="true" className="hidden md:inline">·</span>
          <div className="relative inline-flex items-center">
            <EndfieldAudioToggle
              muted={isBgmMuted}
              isPlaying={isBgmPlaying || isRoomMusicPlaying}
              onToggle={handleToggleBgmMute}
            />
            <EndfieldMusicAddButton
              hasRoomTrack={Boolean(roomMusicState?.currentTrack)}
              isOpen={showMusicPopover}
              onClick={() => setShowMusicPopover((v) => !v)}
            />
            <RoomMusicPopover
              open={showMusicPopover}
              onClose={() => setShowMusicPopover(false)}
              musicState={roomMusicState}
              selfId={selfId}
              canAddMusic={Boolean(isNotriSelf || isAdminSelf)}
              isMuted={isBgmMuted}
              volume={bgmVolume}
              onToggleMute={handleToggleBgmMute}
              onChangeVolume={handleChangeBgmVolume}
              onAddTrack={(url, playMode) =>
                new Promise((resolve) => {
                  const sock = socketRef.current;
                  if (!sock || !sock.connected) {
                    resolve({ ok: false, error: 'Chưa kết nối tới phòng.' });
                    return;
                  }
                  sock.emit(
                    'music:add',
                    { url, playMode },
                    (res: { ok: boolean; error?: string }) => {
                      resolve(res ?? { ok: false, error: 'Không nhận được phản hồi.' });
                    }
                  );
                })
              }
              onVoteSkip={(trackId, scope) => {
                socketRef.current?.emit('music:vote-skip', { trackId, scope });
              }}
              onOpenNotriUpgrade={() => setShowNotriUpgradeModal(true)}
              activeDefaultTrack={activeDefaultTrack}
              onSkipDefaultTrack={() => advanceDefaultBgmTrack(!isBgmMuted && bgmVolume > 0)}
            />
          </div>
          {isAdminSelf && <AdminBadge size="xs" testId="header-admin-badge" />}
          <span aria-hidden="true" className="hidden sm:inline">·</span>
          <GetNotriButton
            isNotriActive={isNotriSelf}
            onClick={handleOpenNotriCenter}
          />
        </div>

        {/* Zone 3: Quick Undo/Redo Icon Actions & Primary Workspace Controls */}
        <div className="flex items-center shrink-0 gap-1 lg:gap-2">
          <div
            className="hidden md:flex items-center border border-slate-200 bg-white"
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
            className="hidden md:flex h-9 px-2.5 sm:px-3 items-center gap-1.5 text-xs font-semibold text-[#111827] bg-slate-100 hover:bg-slate-200 transition-colors whitespace-nowrap"
          >
            <Users className="h-4 w-4 text-[#2563EB]" />
            <span className="font-numeric font-bold">{users.length}</span>
          </button>

          <NotificationBell key={accountUser?.id ?? 'guest'} inbox={inbox}
            onFriends={() => setSocialSelection({ kind: 'friends' })} />
          {accountUser?.isAdmin && <button type="button" data-testid="header-notri-admin-btn"
            onClick={() => setShowNotriAdminModal(true)} title={t('Quản lý NOTRI', 'NOTRI management')}
            aria-label={t('Quản lý NOTRI', 'NOTRI management')}
            className="hidden md:grid h-9 w-9 shrink-0 place-items-center rounded-full border border-slate-200 bg-white text-slate-600 transition-colors hover:border-[#2563EB] hover:text-[#2563EB]">
            <Settings2 size={17} />
          </button>}

          {/* Self Avatar with Tactical Dropdown Menu (Hồ sơ / Cài đặt / Đăng xuất) */}
          {(() => {
            const selfHeaderAvatar =
              accountUser?.customAvatarUrl ||
              (isNotriSelf && notriStyle.customAvatarUrl) ||
              getChibiById(selfProfile.avatarId).image;
            const isHeaderCustomAva = Boolean(
              accountUser?.customAvatarUrl || (isNotriSelf && notriStyle.customAvatarUrl)
            );
            const presenceMeta =
              PRESENCE_META[accountUser?.presenceStatus ?? 'online'] ?? PRESENCE_META.online;
            const displayLabel = selfProfile.name || accountUser?.displayName || '';
            return (
              <div ref={avatarMenuRef} className="relative flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="header-self-avatar-btn"
                  onClick={() => setShowAvatarMenu((v) => !v)}
                  aria-expanded={showAvatarMenu}
                  aria-haspopup="menu"
                  title={t('Menu tài khoản', 'Account menu')}
                  aria-label={t('Mở menu tài khoản', 'Open account menu')}
                  className={`relative h-9 w-9 rounded-full border bg-white flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                    showAvatarMenu ? 'border-[#2563EB] ring-2 ring-[#2563EB]/25' : 'border-slate-200 hover:border-[#2563EB]'
                  }`}
                >
                  <img
                    src={selfHeaderAvatar}
                    alt={displayLabel || selfProfile.name}
                    referrerPolicy="no-referrer"
                    className={
                      isHeaderCustomAva
                        ? 'h-full w-full rounded-full object-cover'
                        : 'h-full w-full rounded-full object-contain'
                    }
                  />
                  {accountUser && (
                    <span
                      title={presenceMeta.label}
                      className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white ${presenceMeta.dotClass}`}
                    />
                  )}
                </button>

                {accountUser ? (
                  <button
                    type="button"
                    data-testid="header-login-btn"
                    onClick={() => setShowAvatarMenu((v) => !v)}
                    title={displayLabel}
                    className="hidden sm:inline-flex items-center h-9 px-1 bg-transparent text-sm font-bold tracking-tight hover:opacity-80 transition-opacity whitespace-nowrap cursor-pointer max-w-36 truncate"
                  >
                    <span
                      className={`truncate ${isNotriSelf ? '' : 'text-[#111827]'}`}
                      style={
                        isNotriSelf
                          ? {
                              ...buildGradientTextInlineStyle(
                                notriStyle.nameGradientFrom,
                                notriStyle.nameGradientTo
                              ),
                              fontFamily: getNotriNameFontFamily(notriStyle.nameFontFamily),
                            }
                          : undefined
                      }
                    >
                      {displayLabel}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="header-login-btn"
                    onClick={() => setShowAccountAuthModal(true)}
                    title={user ? 'Drive' : t('Đăng nhập', 'Login')}
                    className="h-9 w-9 lg:w-auto lg:px-3 flex items-center justify-center gap-1.5 text-xs font-semibold tracking-wide bg-[#111827] text-white hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <LogIn size={16} className="lg:hidden" />
                    <span className="max-lg:sr-only max-w-28 truncate">
                      {user ? 'Drive' : t('Đăng nhập', 'Login')}
                    </span>
                  </button>
                )}

                {showAvatarMenu && (
                  <div
                    role="menu"
                    data-testid="header-avatar-dropdown"
                    className="absolute right-0 top-[calc(100%+8px)] z-[140] w-48 bg-[#071124] border border-blue-400/25 shadow-[0_18px_48px_rgba(2,6,23,0.75)] text-white overflow-hidden"
                  >
                    <div className="h-[2px] w-full bg-[#020617] flex">
                      <div className="w-16 bg-[#2563EB]" />
                      <div className="w-8 bg-[#38BDF8]" />
                      <div className="w-4 bg-[#FACC15]" />
                    </div>
                    <div className="p-1.5 space-y-0.5">
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="avatar-menu-profile-btn"
                        onClick={() => {
                          setShowAvatarMenu(false);
                          setUserProfileInitialTab('profile');
                          setShowUserProfileModal(true);
                        }}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-[#0A1936] hover:text-white transition-colors cursor-pointer"
                      >
                        <span>{t('Hồ sơ', 'Profile')}</span>
                        <UserRound size={14} className="text-[#38BDF8] shrink-0" />
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        data-testid="avatar-menu-settings-btn"
                        onClick={() => {
                          setShowAvatarMenu(false);
                          setUserProfileInitialTab('account');
                          setShowUserProfileModal(true);
                        }}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-[#0A1936] hover:text-white transition-colors cursor-pointer"
                      >
                        <span>{t('Cài đặt', 'Settings')}</span>
                        <Settings size={14} className="text-[#38BDF8] shrink-0" />
                      </button>

                      <div className="my-1 border-t border-blue-400/15" />

                      {accountUser || user ? (
                        <button
                          type="button"
                          role="menuitem"
                          data-testid="avatar-menu-logout-btn"
                          onClick={() => {
                            setShowAvatarMenu(false);
                            if (accountUser) void handleAccountSignOut();
                            if (user) void handleSignOut();
                          }}
                          className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-semibold text-red-400 hover:bg-red-950/50 hover:text-red-200 transition-colors cursor-pointer"
                        >
                          <span>{t('Đăng xuất', 'Logout')}</span>
                          <LogOut size={14} className="shrink-0" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          role="menuitem"
                          data-testid="avatar-menu-login-btn"
                          onClick={() => {
                            setShowAvatarMenu(false);
                            setShowAccountAuthModal(true);
                          }}
                          className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-semibold text-[#38BDF8] hover:bg-[#0A1936] transition-colors cursor-pointer"
                        >
                          <span>{t('Đăng nhập', 'Login')}</span>
                          <LogIn size={14} className="shrink-0" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          <button
            type="button"
            data-testid="header-pandemonium-btn"
            onClick={() => handleOpenRefluxArena(roomRefluxSummary && !roomRefluxSummary.ended ? 'spectate' : 'lobby')}
            className={`hidden md:flex h-9 px-2.5 items-center gap-1.5 text-xs font-semibold tracking-wide transition-colors whitespace-nowrap cursor-pointer border ${
              roomRefluxSummary && !roomRefluxSummary.ended
                ? 'border-rose-500 bg-gradient-to-r from-[#2E0720] to-[#1F0936] text-rose-100 hover:brightness-110'
                : 'border-fuchsia-200 bg-fuchsia-50 text-fuchsia-800 hover:bg-fuchsia-100'
            }`}
            title={t(
              'Tửu Quán Pandemonium · Đấu Rượu Solo / 2v2 / 3v3 & Xem trực tiếp',
              'Pandemonium Bar · Solo / 2v2 / 3v3 Drinking Duel & Live Spectate'
            )}
          >
            <Wine className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">{t('Tửu Quán', 'Reflux Bar')}</span>
            {roomRefluxSummary && !roomRefluxSummary.ended && (
              <span className="inline-flex items-center gap-1 rounded bg-rose-600 px-1 py-0.5 font-mono-tech text-[9px] font-black text-white leading-none animate-pulse">
                LIVE
              </span>
            )}
          </button>

          <button
            type="button"
            data-testid="header-trend-hub-btn"
            onClick={() => setShowTrendHub(true)}
            className="hidden md:flex h-9 px-2.5 items-center gap-1.5 text-xs font-semibold tracking-wide transition-colors whitespace-nowrap cursor-pointer border border-pink-200 bg-pink-50 text-pink-700 hover:bg-pink-100"
            title="Xuất Thẻ Cư Dân 9:16 & Chụp Polaroid Lưu Bút 2027"
          >
            <Camera className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">Thẻ & Lưu Bút</span>
          </button>

          <button
            type="button"
            data-testid="header-study-chill-btn"
            onClick={() => setShowStudyChill((v) => !v)}
            className={`hidden md:flex h-9 px-2.5 items-center gap-1.5 text-xs font-semibold tracking-wide transition-colors whitespace-nowrap cursor-pointer ${
              showStudyChill || isFollowTrainActive
                ? 'bg-amber-500 text-white'
                : 'border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
            }`}
            title="Study With Me (Pomodoro + Lofi) & Đoàn Tàu Chibi"
          >
            <Coffee className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">{isFollowTrainActive ? 'Train' : 'Study'}</span>
          </button>

          <button
            type="button"
            data-testid="header-gemini-ai-btn"
            onClick={() => setShowGeminiAi((v) => !v)}
            className={`hidden md:flex h-9 px-2.5 items-center gap-1.5 text-xs font-semibold tracking-wide transition-colors whitespace-nowrap cursor-pointer ${
              showGeminiAi
                ? 'bg-[#2563EB] text-white'
                : 'border border-blue-200 bg-blue-50 text-[#2563EB] hover:bg-blue-100'
            }`}
            title={t('Mở trợ lý Gemini AI làm việc cùng bạn', 'Open Gemini AI Co-Worker')}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">Gemini AI</span>
          </button>

          <button
            type="button"
            data-testid="header-network-test-btn"
            onClick={() => setShowNetworkTest(true)}
            aria-label={t('Kiểm tra mạng (Test mạng)', 'Network Test')}
            title={
              livePingMs !== null
                ? t(
                    `Test mạng · Ping hiện tại: ${livePingMs}ms`,
                    `Network Test · Current ping: ${livePingMs}ms`
                  )
                : t(
                    'Kiểm tra tốc độ mạng, Ping, Jitter & Packet Loss',
                    'Check network speed, Ping, Jitter & Packet Loss'
                  )
            }
            className={`hidden md:flex h-9 px-2.5 items-center gap-1.5 text-xs font-semibold tracking-wide transition-colors whitespace-nowrap cursor-pointer border shrink-0 ${
              showNetworkTest
                ? 'bg-[#111827] text-white border-[#111827]'
                : liveNetGrade === 'offline'
                  ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                  : livePingMs === null
                    ? 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-200'
                    : liveNetGrade === 'excellent'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      : liveNetGrade === 'good'
                        ? 'border-blue-200 bg-blue-50 text-[#2563EB] hover:bg-blue-100'
                        : liveNetGrade === 'fair'
                          ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                          : 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
            }`}
          >
            {liveNetGrade === 'offline' || (!isSocketConnected && livePingMs === null) ? (
              <WifiOff className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <Wifi className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="font-numeric">
              {liveNetGrade === 'offline'
                ? t('Mất mạng', 'Offline')
                : livePingMs !== null
                  ? `${livePingMs}ms`
                  : t('Test mạng', 'Net')}
            </span>
          </button>

          <button
            type="button"
            data-testid="header-settings-btn"
            onClick={() => setShowSettings(true)}
            aria-label={t('Mở Cài đặt', 'Open Settings')}
            title={t('Cài đặt giao diện (Sáng/Tối), âm thanh, ngôn ngữ', 'Settings (Light/Dark, Sound, Language)')}
            className="h-9 w-9 flex items-center justify-center border border-slate-200 bg-slate-50 hover:bg-slate-200 text-[#111827] transition-colors cursor-pointer shrink-0"
          >
            <Settings className="h-4 w-4" />
          </button>

          {accountUser && (
            <button
              type="button"
              data-testid="header-friends-btn"
              onClick={() => setSocialSelection({ kind: 'friends' })}
              title={t('Bạn bè', 'Friends')}
              className="hidden md:flex h-9 w-9 xl:w-auto xl:px-3 items-center justify-center gap-1.5 bg-[#20222a] hover:bg-[#2c2f3a] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <UserRoundCheck size={16} className="shrink-0" />
              <span className="max-xl:sr-only">{t('Bạn bè', 'Friends')}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="header-shop-btn"
            onClick={() => setSocialSelection({ kind: 'shop' })}
            aria-label={t('Cửa hàng trang trí (Đang phát triển)', 'Decoration Shop (In Development)')}
            title={t('Cửa hàng trang trí (Đang phát triển)', 'Decoration Shop (In Development)')}
            className="hidden md:grid h-9 w-9 place-items-center bg-[#5865F2] hover:bg-[#4752C4] text-white transition-colors cursor-pointer"
          >
            <Store size={16} />
          </button>

          {accountUser || user ? (
            <button
              type="button"
              data-testid="header-logout-btn"
              onClick={() => {
                if (accountUser) {
                  void handleAccountSignOut();
                }
                if (user) {
                  void handleSignOut();
                }
              }}
              aria-label={t('Đăng xuất tài khoản', 'Sign out')}
              title={t(
                `Đăng xuất (${accountUser ? accountUser.displayName : user?.email ?? 'Google'})`,
                `Sign out (${accountUser ? accountUser.displayName : user?.email ?? 'Google'})`
              )}
              className="hidden md:flex h-9 w-9 items-center justify-center text-slate-500 hover:text-red-600 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          ) : null}

          {/* Mobile Expand Header Controls Button */}
          <button
            type="button"
            data-testid="mobile-header-expand-btn"
            onClick={() => setShowMobileHeaderMenu((v) => !v)}
            aria-expanded={showMobileHeaderMenu}
            aria-label={t('Mở rộng menu trên điện thoại', 'Toggle mobile menu')}
            className={`md:hidden h-9 w-9 flex items-center justify-center border transition-colors ${
              showMobileHeaderMenu
                ? 'bg-[#111827] text-white border-[#111827]'
                : 'bg-slate-50 text-[#111827] border-slate-200 hover:bg-slate-100'
            }`}
          >
            {showMobileHeaderMenu ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>

        {/* Mobile Expanded Header Drawer */}
        {showMobileHeaderMenu && (
          <div
            data-testid="mobile-header-drawer"
            className="md:hidden absolute left-0 right-0 top-full bg-white border-b border-slate-200 shadow-xl px-3 py-2.5 z-50 flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex items-center gap-1.5">
              <div className="flex items-center border border-slate-200 bg-white">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={undoCount === 0}
                  aria-label={t('Hoàn tác', 'Undo')}
                  className="h-8 w-8 flex items-center justify-center text-[#111827] disabled:opacity-35"
                >
                  <Undo2 className="h-4 w-4" />
                </button>
                <div className="h-4 w-px bg-slate-200" />
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={redoCount === 0}
                  aria-label={t('Làm lại', 'Redo')}
                  className="h-8 w-8 flex items-center justify-center text-[#111827] disabled:opacity-35"
                >
                  <Redo2 className="h-4 w-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowMobileHeaderMenu(false);
                  setShowRoomPanel((v) => !v);
                }}
                className="h-8 px-2.5 flex items-center gap-1.5 text-xs font-semibold text-[#111827] bg-slate-100 rounded-md"
              >
                <Users className="h-3.5 w-3.5 text-[#2563EB]" />
                <span>{roomId}</span>
                <span className="font-numeric font-bold text-[#2563EB]">({users.length})</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {accountUser && (
                <button
                  type="button"
                  onClick={() => {
                    setShowMobileHeaderMenu(false);
                    setSocialSelection({ kind: 'friends' });
                  }}
                  className="h-8 px-2.5 flex items-center gap-1.5 bg-[#20222a] text-white text-xs font-semibold rounded-md"
                >
                  <UserRoundCheck size={14} />
                  <span>{t('Bạn bè', 'Friends')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowMobileHeaderMenu(false);
                  setSocialSelection({ kind: 'shop' });
                }}
                className="h-8 w-8 grid place-items-center bg-[#5865F2] text-white rounded-md"
                aria-label={t('Cửa hàng trang trí', 'Shop')}
              >
                <Store size={15} />
              </button>
              {accountUser?.isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setShowMobileHeaderMenu(false);
                    setShowNotriAdminModal(true);
                  }}
                  className="h-8 w-8 grid place-items-center border border-slate-200 bg-white text-slate-700 rounded-md"
                  aria-label={t('Quản lý NOTRI', 'NOTRI admin')}
                >
                  <Settings2 size={15} />
                </button>
              )}
              {(accountUser || user) && (
                <button
                  type="button"
                  onClick={() => {
                    setShowMobileHeaderMenu(false);
                    if (accountUser) void handleAccountSignOut();
                    if (user) void handleSignOut();
                  }}
                  className="h-8 px-2.5 flex items-center gap-1 text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-md"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{t('Thoát', 'Sign out')}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Main Full-Viewport Interactive Stage */}
      <main className="relative flex-1 overflow-hidden">
        <WhiteboardStage
          infoCenter={infoCenterNotice}
          canEditInfoCenter={canEditInfoCenter}
          onOpenEditInfoCenter={() => setShowInfoCenterEditor(true)}
          refluxLiveSummary={roomRefluxSummary}
          onOpenRefluxArena={handleOpenRefluxArena}
          tool={tool}
          activeShapeKind={activeShapeKind}
          activeConnectorKind={activeConnectorKind}
          activeTextFont={activeTextFont}
          textDefaults={textDefaults}
          shapeDefaults={shapeDefaults}
          markerBlendMode={markerBlendMode}
          activeCustomShapePreset={activeCustomShapePreset}
          activeLayerBand={activeLayerBand}
          characterLayerMode={characterLayerMode}
          isTopBarVisible={isTopBarVisible}
          isPublicRoom={!isPrivateRoom}
          onEnterSpatialRift={handleEnterSpatialRift}
          obstacles={INFO_CENTER_OBSTACLES}
          color={color}
          penOpacity={penOpacity}
          strokeWidth={strokeWidth}
          eraserSize={eraserSize}
          onEraserSizeChange={setEraserSize}
          onSpectateProUser={handleSpectateProUser}
          showRemoteCursors={cursorVisibility !== 'off'}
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
          canModerate={canModerate}
          isAdmin={Boolean(accountUser?.isAdmin)}
          editGrantId={editGrantId}
          onDoubleSelect={handleDoubleSelect}
          onRequestDelete={handleRequestDelete}
          spatialStore={spatialStore}
          isTeacherSelf={isTeacherSelf}
          targetedUserId={targetedUserId}
          selectedActorId={selectedActorId}
          selectedObjectRef={selectedObjectRef}
          teleportingIds={teleportingIds}
          castingSummonIds={castingSummonIds}
          easterCelebrations={easterCelebrations}
          activeChatBubbles={activeChatBubbles}
          reactions={reactions}
          walkTarget={walkTarget}
          onCameraChange={handleCameraChange}
          onCommitStroke={handleCommitStroke}
          onDeleteStroke={handleDeleteStroke}
          onBatchDeleteStrokes={handleBatchDeleteStrokes}
          onUpdateStroke={handleUpdateStroke}
          onBatchUpdateStrokes={handleBatchUpdateStrokes}
          onUpsertText={handleUpsertText}
          onDeleteText={handleDeleteText}
          onEditingTextIdChange={handleEditingTextIdChange}
          onUpsertImage={handleUpsertImage}
          onDeleteImage={handleDeleteImage}
          imageInteractions={imageInteractions}
          strokeGroupModerations={strokeGroupModerations}
          onToggleImageHeart={handleToggleImageHeart}
          onToggleImageDeleteVote={handleToggleImageDeleteVote}
          onToggleStrokeGroupDeleteVote={handleToggleStrokeGroupDeleteVote}
          onOpenImageReport={handleOpenImageReport}
          onEditProArtwork={handleOpenProArtworkForEdit}
          onUpsertShape={handleUpsertShape}
          onDeleteShape={handleDeleteShape}
          onUpsertBarrier={handleUpsertBarrier}
          onDeleteBarrier={handleDeleteBarrier}
          onBeginTransformHistory={pushUndoSnapshot}
          onSelectObjectRef={setSelectedObjectRef}
          onBlockedZoneNotice={handleBlockedZoneNotice}
          onSelectTool={(nextTool) => {
            setTool(nextTool);
            if (nextTool !== 'select') setSelectedObjectRef(null);
          }}
          onImportLocalImage={handleImportLocalImage}
          onShowToast={showToast}
          onWalkTo={handleWalkTo}
          onSelectActor={setSelectedActorId}
          onOpenPlayerMenu={(id, x, y) => setSocialSelection({ kind: 'player', id, x, y })}
          onToggleTargetUser={handleToggleTargetUser}
          onCursorMove={handleCursorMove}
          onStylusTelemetry={handleStylusTelemetry}
          onStageViewportResize={handleStageViewportResize}
        />

        {/* Unified Canva-Style Top-Center Options Bar for ALL Tools, Colors/Gradients/Eyedropper, Fonts, Shapes & Layers */}
        <CanvaObjectToolbar
          selected={selectedBoardObject}
          tool={tool}
          onSelectTool={(nextTool) => {
            setTool(nextTool);
            setSelectedObjectRef(null);
          }}
          markerBlendMode={markerBlendMode}
          onChangeMarkerBlendMode={setMarkerBlendMode}
          activeCustomShapePreset={activeCustomShapePreset}
          onSelectCustomShapePreset={setActiveCustomShapePreset}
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
          eraserSize={eraserSize}
          onChangeEraserSize={setEraserSize}
          stylusConfig={stylusConfig}
          onChangeStylusConfig={setStylusConfig}
          livePressureChannel={stylusPressureChannel}
          activeLayerBand={activeLayerBand}
          onChangeActiveLayerBand={setActiveLayerBand}
          characterLayerMode={characterLayerMode}
          onChangeCharacterLayerMode={setCharacterLayerMode}
          onUpdateText={handleUpsertText}
          onDuplicateText={handleDuplicateText}
          onConvertTextToShape={handleConvertTextToShape}
          onDeleteText={(id) => handleRequestDelete({ kind: 'text', id })}
          onUpdateImage={handleUpsertImage}
          onDeleteImage={(id) => handleRequestDelete({ kind: 'image', id })}
          canContinueProArtwork={
            selectedBoardObject?.kind === 'image' &&
            selectedBoardObject.item.isProArtwork === true &&
            selectedBoardObject.item.authorId === selfId
          }
          onContinueProArtwork={handleOpenProArtworkForEdit}
          onUpdateShape={handleUpsertShape}
          onDeleteShape={(id) => handleRequestDelete({ kind: 'shape', id })}
          onUpdateBarrier={handleUpsertBarrier}
          onDeleteBarrier={(id) => handleRequestDelete({ kind: 'barrier', id })}
          onDeleteStrokeGroup={(ids) => {
            if (!ids || ids.length === 0) return;
            const hasOwnedOrAdmin = ids.some((id) => {
              const s = boardStateRef.current.strokes.find((st) => st.id === id);
              return s && canUserDeleteElement(s.authorId, selfIdRef.current, isAdminRef.current);
            });
            if (hasOwnedOrAdmin) {
              handleBatchDeleteStrokes(ids);
            } else {
              handleRequestDelete({ kind: 'stroke', id: ids[0] });
            }
          }}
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
          onOpenProStudio={() => {
            setSelectedObjectRef(null);
            setSpectatingUserId(null);
            setEditingProArtwork(null);
            setIsDesignModeOpen(false);
            setIsProStudioOpen(true);
          }}
          onRequestAnvaDesign={() => {
            setSelectedObjectRef(null);
            setShowDesignConfirmModal(true);
          }}
          onLockedBarrierClick={() => showToast(BARRIER_LOCKED_NOTICE)}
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
          idleVariant={displayedIdle}
          onSelectIdle={handleSelectIdle}
          onCycleIdle={handleCycleIdle}
          camera={camera}
          isCameraFollowSelf={isCameraFollowSelf}
          onToggleCameraFollowSelf={handleToggleCameraFollowSelf}
          onAdjustCamera={(patch) => handleCameraChange(patch, false)}
          onSendReaction={handleSendReaction}
          spamCooldownSeconds={spamCooldownSeconds}
        />

        {/* Synced Room Music Player (YouTube hidden engine / Spotify compact dock) */}
        <RoomMusicPlayer
          currentTrack={roomMusicState?.currentTrack ?? null}
          startedAt={roomMusicState?.startedAt ?? null}
          muted={isBgmMuted || isRefluxArenaOpen}
          volume={bgmVolume}
          onTrackEnded={(trackId, activeSongId) => {
            socketRef.current?.emit('music:track-ended', { trackId, activeSongId });
          }}
          onActiveStateChange={setIsRoomMusicPlaying}
        />

        {/* Bottom-Right Collapsible Room Chat History (hidden when bottom-left Pro Bubble Chat is active) */}
        {!isProStudioOpen && !spectatingUserId && (
          <ChatPanel
            messages={chatMessages}
            selfId={selfId}
            selfIsNotri={isNotriSelf}
            selfNotriStyle={notriStyle}
            spamCooldownSeconds={spamCooldownSeconds}
            onSendMessage={handleSendChatMessage}
            cursorVisibility={cursorVisibility}
            onToggleCursorVisibility={handleToggleCursorVisibility}
            onDiscordClick={() =>
              window.open(DISCORD_INVITE_URL, '_blank', 'noopener,noreferrer')
            }
            onClickSelfAvatar={handleRequestChangeSelfAvatar}
            roomMusicState={roomMusicState}
            onVoteSkipTrack={(trackId, scope) => {
              socketRef.current?.emit('music:vote-skip', { trackId, scope });
            }}
          />
        )}

        {/* 24-Hour Private Room Temporary Retention Warning Banner + Direct Save / Re-Upload */}
        {isPrivateRoom && entryPhase === 'ready' && !privateRoomNoticeDismissed && !availableLocalDraft && (
          <div
            data-testid="private-room-24h-banner"
            role="status"
            className={`fixed left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-24px)] px-3.5 py-2 bg-amber-50 text-amber-950 text-xs shadow-lg border border-amber-300 flex flex-wrap items-center gap-2.5 ${
              isTopBarVisible ? 'top-28 max-md:top-38' : 'top-16 max-md:top-25'
            }`}
          >
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            <span className="font-medium leading-snug">
              {t(
                'Phòng riêng chỉ lưu tạm tối đa 24h khi trống. Hãy lưu tệp (.anva.json) — bạn có thể tự up lại tệp phiên đó để tạo lại phòng bất cứ lúc nào.',
                'Private rooms are kept for 24h when empty. Download (.anva.json) — you can re-upload that session file anytime to recreate the room.'
              )}
            </span>
            <div className="flex items-center gap-1.5 ml-auto">
              <button
                type="button"
                data-testid="private-24h-save-file-btn"
                onClick={handleDownloadPrivateRoomFile}
                className="h-7 px-2.5 bg-[#2563EB] hover:bg-blue-700 text-white font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{t('Lưu tệp (.anva.json)', 'Save File')}</span>
              </button>
              <input
                ref={privateSessionUploadRef}
                type="file"
                accept=".json,.anva.json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) {
                    void handleUploadPrivateRoomSessionFile(file, roomId);
                  }
                }}
              />
              <button
                type="button"
                data-testid="private-24h-upload-file-btn"
                onClick={() => privateSessionUploadRef.current?.click()}
                className="h-7 px-2.5 bg-[#111827] hover:bg-slate-800 text-white font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{t('Up tệp tạo lại', 'Upload Session')}</span>
              </button>
              <button
                type="button"
                onClick={() => setPrivateRoomNoticeDismissed(true)}
                aria-label={t('Ẩn thông báo', 'Dismiss notice')}
                className="p-1 text-amber-700 hover:text-amber-950"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Local IndexedDB Draft Restore Banner for Private Rooms */}
        {availableLocalDraft && isPrivateRoom && (
          <div
            data-testid="private-draft-restore-banner"
            role="status"
            className={`fixed left-1/2 -translate-x-1/2 z-40 px-4 py-2.5 bg-white text-[#111827] text-xs shadow-xl border border-[#2563EB] flex items-center gap-3 ${
              isTopBarVisible ? 'top-28 max-md:top-38' : 'top-16 max-md:top-25'
            }`}
          >
            <span className="font-medium">
              {t(
                `Tìm thấy bản nháp cục bộ của phòng ${availableLocalDraft.roomId}.`,
                `Local draft found for room ${availableLocalDraft.roomId}.`
              )}
            </span>
            <button
              type="button"
              data-testid="restore-local-draft-btn"
              onClick={handleRestoreLocalDraft}
              className="px-2.5 py-1 bg-[#2563EB] hover:bg-blue-700 text-white font-semibold"
            >
              {t('Khôi phục', 'Restore')}
            </button>
            <button
              type="button"
              data-testid="dismiss-local-draft-btn"
              onClick={handleDismissLocalDraft}
              className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 font-medium"
            >
              {t('Bỏ qua', 'Dismiss')}
            </button>
          </div>
        )}

        {/* Live Notice Toast */}
        {toastMsg && (
          <div
            role="status"
            className={`fixed left-1/2 -translate-x-1/2 z-40 max-w-[min(420px,90vw)] w-max [overflow-wrap:anywhere] px-4 py-2 bg-[#111827] text-white text-xs font-medium shadow-xl border border-[#FACC15]/70 ${
              isTopBarVisible ? 'top-28 max-md:top-38' : 'top-16 max-md:top-25'
            }`}
          >
            {toastMsg}
          </div>
        )}
      </main>
      </div>
      )}

      {/* Opaque-frosted entry curtain during character-select so players NEVER see an empty unpopulated map before entering */}
      <div
        aria-hidden="true"
        data-testid="pregame-blur-veil"
        data-active={isWorldBlurred ? 'true' : 'false'}
        className={`pointer-events-none fixed inset-0 z-40 transition-opacity duration-500 ease-out ${
          entryPhase === 'splash'
            ? 'opacity-100 bg-white'
            : entryPhase === 'opening' || entryPhase === 'character-select'
            ? 'opacity-100 bg-[#F1F5F9]/95 backdrop-blur-xl'
            : entryPhase === 'world-loading' && !isWorldRevealing
            ? 'opacity-100 bg-white/40 backdrop-blur-[14px]'
            : 'opacity-0'
        }`}
      />

      {/* Entry Character Selection Layer OR In-Session Character Modal */}
      <ChibiSelectorModal
        open={
          (entryPhase === 'opening' && isOpenerRevealing) ||
          entryPhase === 'character-select' ||
          showAvatarModal
        }
        mode={
          entryPhase === 'opening' || entryPhase === 'character-select' ? 'entry' : 'modal'
        }
        currentAvatarId={selfProfile.avatarId}
        currentName={selfProfile.name}
        currentRole={selfProfile.role}
        currentRoomId={roomId}
        canSelectHost={canSelectHost}
        isPublicRoom={!isPrivateRoom}
        isAdmin={isAdminSelf}
        accountUser={accountUser}
        onOpenLogin={() => setShowAccountAuthModal(true)}
        onApply={handleApplyAvatar}
        onClose={() => {
          if (entryPhaseRef.current === 'opening' || entryPhaseRef.current === 'character-select') {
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
        isRoomPasswordProtected={isRoomPasswordProtected}
        canManageRoomPassword={canManageRoomPassword}
        onUpdateRoomPassword={handleUpdateRoomPassword}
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
        onSwitchRoom={(nextRoom, options) => {
          switchToRoom(nextRoom, options);
          setShowRoomPanel(false);
        }}
        onExportPrivateRoomFile={handleDownloadPrivateRoomFile}
        onUploadPrivateRoomSessionFile={(file, preferredRoomId) => {
          void handleUploadPrivateRoomSessionFile(file, preferredRoomId);
          setShowRoomPanel(false);
        }}
        onClickSelfAvatar={() => {
          setShowRoomPanel(false);
          handleRequestChangeSelfAvatar();
        }}
        canEditInfoCenter={canEditInfoCenter}
        onEditInfoCenter={() => setShowInfoCenterEditor(true)}
        livePingMs={livePingMs}
        onOpenNetworkTest={() => setShowNetworkTest(true)}
        onClose={() => setShowRoomPanel(false)}
      />

      <RoomPasswordModal
        prompt={roomPasswordPrompt}
        onSubmit={handleSubmitRoomPassword}
        onCancel={handleCancelRoomPassword}
      />

      <InfoCenterEditorModal
        open={showInfoCenterEditor && canEditInfoCenter}
        roomId={roomId}
        isAdmin={isAdminSelf}
        isPrivateHost={isPrivateHostSelf}
        initialNotice={infoCenterNotice}
        onSave={handleSaveInfoCenter}
        onClose={() => setShowInfoCenterEditor(false)}
      />

      <NetworkTestModal
        open={showNetworkTest}
        roomId={roomId}
        transport={activeTransport}
        socketConnected={isSocketConnected}
        supabaseUrl={isSupabaseConfigured() ? SUPABASE_PROJECT_URL : undefined}
        emitSocketPing={isSocketConnected ? emitSocketPing : null}
        onMeasuredPing={(avgMs, grade) => {
          setLivePingMs(avgMs);
          setLiveNetGrade(grade);
        }}
        onClose={() => setShowNetworkTest(false)}
      />

      <DiscordCaptchaModal
        open={Boolean(pendingPrivateCaptcha)}
        roomId={pendingPrivateCaptcha?.roomId ?? ''}
        onVerified={handlePrivateCaptchaVerified}
        onCancel={handleCancelPrivateCaptcha}
      />

      <UserProfileModal
        isOpen={showUserProfileModal}
        initialTab={userProfileInitialTab}
        onClose={() => setShowUserProfileModal(false)}
        accountUser={accountUser}
        guestName={selfProfile.name}
        avatarId={selfProfile.avatarId}
        customAvatarUrl={accountUser?.customAvatarUrl ?? notriStyle.customAvatarUrl ?? null}
        isNotri={isNotriSelf}
        isNotriPro={Boolean(accountUser?.isNotriPro)}
        notriStyle={notriStyle}
        decorationId={selfDecorationId}
        onProfileSaved={handleProfileSaved}
        onGuestNameChange={handleGuestNameUpdated}
        onOpenAvatarChibiPicker={() => setShowAvatarModal(true)}
        onOpenNotriModal={handleOpenNotriCenter}
        onOpenAccountModal={() => setShowAccountAuthModal(true)}
        onLogout={() => {
          if (accountUser) void handleAccountSignOut();
          if (user) void handleSignOut();
        }}
      />

      <NotriUpgradeModal
        open={showNotriUpgradeModal}
        accountId={paymentAccountId}
        onPaid={handleNotriPayment}
        onLogin={() => {
          setShowNotriUpgradeModal(false);
          setShowAccountAuthModal(true);
        }}
        reasonMessage={notriUpgradeReason}
        onClose={() => {
          setShowNotriUpgradeModal(false);
          setNotriUpgradeReason(null);
        }}
      />

      <NotriAdminModal open={showNotriAdminModal} onClose={() => setShowNotriAdminModal(false)} />

      <NotriCustomizationModal
        open={showNotriCustomModal}
        validUntil={accountUser?.notriExpiresAt}
        onRenew={accountUser && !accountUser.isNotriPro ? () => {
          setShowNotriCustomModal(false);
          setNotriUpgradeReason(null);
          setShowNotriUpgradeModal(true);
        } : undefined}
        initialTab={notriCustomTab}
        displayName={selfProfile.name}
        chibiAvatarId={selfProfile.avatarId}
        currentStyle={notriStyle}
        isPro={Boolean(accountUser?.isNotriPro)}
        avatarUpdatedAt={selfAvatarUpdatedAt}
        onSave={handleSaveNotriCustomization}
        onClose={() => setShowNotriCustomModal(false)}
      />

      <ImageReportModal
        image={reportingImage}
        alreadyReported={Boolean(
          reportingImage &&
            imageInteractions[reportingImage.id]?.reportedByIds?.includes(selfId)
        )}
        isSubmitting={isSubmittingReport}
        onSubmit={handleSubmitImageReport}
        onClose={() => {
          if (!isSubmittingReport) setReportingImage(null);
        }}
      />

      <LeavePrivateRoomModal
        open={Boolean(pendingLeaveAction)}
        roomId={roomId}
        isLoggedIn={Boolean(accountUser)}
        isSaving={leaveSaving}
        errorMsg={leaveError}
        overwritePrompt={leaveOverwritePrompt}
        onSaveAndLeave={(replaceExisting) => {
          void handleSavePrivateRoomAndLeave(replaceExisting);
        }}
        onDiscardAndLeave={handleDiscardAndLeave}
        onExportLocalAndLeave={handleExportLocalAndLeave}
        onOpenLogin={() => setShowAccountAuthModal(true)}
        onBackFromOverwrite={() => {
          setLeaveOverwritePrompt(null);
          setLeaveError(null);
        }}
        onCancel={() => {
          setPendingLeaveAction(null);
          setLeaveOverwritePrompt(null);
          setLeaveError(null);
        }}
      />

      <SocialPanel selection={socialSelection} players={users} loggedIn={Boolean(accountUser)}
        accountId={accountUser?.id} eligible={Boolean(accountUser?.isNotri || accountUser?.isNotriPro || accountUser?.isAdmin)}
        onClose={() => setSocialSelection(null)} />

      <AccountAuthModal
        open={showAccountAuthModal}
        accountUser={accountUser}
        roomId={roomId}
        lessonTitle={lessonTitle}
        currentAvatarId={selfProfile.avatarId}
        currentDisplayName={selfProfile.name}
        buildCurrentDocument={buildCurrentDocument}
        onAuthSuccess={handleAccountAuthSuccess}
        onSignOut={handleAccountSignOut}
        onLoadDocument={(doc) => handleLoadDocument(doc, null)}
        onOpenSavedPrivateRoom={handleOpenSavedPrivateRoom}
        onOpenLocalDriveDrawer={() => setShowDriveDrawer(true)}
        onClose={() => setShowAccountAuthModal(false)}
      />

      {inWorkspace && !isProStudioOpen && !isDesignModeOpen && !inSpatialRift && !isRefluxArenaOpen && (
        <WorldMinimap
          camera={camera}
          users={users}
          selfId={selfId}
          strokes={strokes}
          texts={texts}
          shapes={shapes}
          images={images}
          onPanToWorld={(wx, wy) => {
            setIsCameraFollowSelf(false);
            handleCameraChange({ x: wx, y: wy }, true);
          }}
          onTeleportHome={() => {
            setIsCameraFollowSelf(true);
            handleCameraChange({ x: selfPosRef.current.x, y: selfPosRef.current.y }, true);
          }}
          onExportJson={() => {
            const doc = buildCurrentDocument();
            const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `ancav-world-${roomId}.json`;
            a.click();
            URL.revokeObjectURL(url);
            showToast('Đã xuất tệp JSON thành công!');
          }}
          onImportJson={(file) => {
            const reader = new FileReader();
            reader.onload = () => {
              try {
                const parsed = parseBoardDocument(JSON.parse(String(reader.result || '{}')));
                handleLoadDocument(parsed, null);
                showToast('Đã nhập tệp JSON thành công!');
              } catch {
                showToast('Tệp JSON không hợp lệ.');
              }
            };
            reader.readAsText(file);
          }}
          onExportPng={handleExportPngSnapshot}
        />
      )}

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

      <TrendHubModal
        open={showTrendHub}
        displayName={selfProfile.name}
        character={getChibiById(selfProfile.avatarId)}
        roomId={roomId}
        posX={selfPosRef.current.x}
        posY={selfPosRef.current.y}
        onPinSignatureNote={(noteText) => {
          const selfActor = users.find((u) => u.id === selfId);
          const targetX = (selfActor?.x ?? selfPosRef.current.x) + 46;
          const targetY = (selfActor?.y ?? selfPosRef.current.y) - 56;
          const clamped = clampRectToWorld(targetX, targetY, 320, 120, WORLD_WIDTH, WORLD_HEIGHT);
          const id = `txt_sig_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          const note: TextItem = {
            id,
            authorId: selfId,
            authorName: selfProfile.name,
            x: clamped.x,
            y: clamped.y,
            width: clamped.width,
            text: noteText,
            fontSize: 16,
            fontFamily: activeTextFont,
            fontWeight: 'bold',
            fontStyle: 'normal',
            align: 'left',
            color: '#0F172A',
            background: 'white',
            borderEnabled: true,
            borderColor: '#EC4899',
            borderWidth: 2,
            borderRadius: 14,
            shadowEnabled: true,
            opacity: 1,
            zIndex: 24,
            layerBand: activeLayerBand,
          };
          handleUpsertText(note);
          setSelectedObjectRef({ kind: 'text', id });
          showToast('✍️ Đã thả Lưu Bút 2027 ngay chỗ bạn đứng!');
        }}
        onJoinSignaturePlaza={() => {
          if (roomId !== 'ky-ten-2027') {
            const url = new URL(window.location.href);
            url.searchParams.set('room', 'ky-ten-2027');
            window.location.href = url.toString();
          } else {
            showToast('🎉 Bạn đang ở ngay Quảng Trường Ký Tên 2027!');
          }
        }}
        onClose={() => setShowTrendHub(false)}
      />

      <StudyChillWidget
        open={showStudyChill}
        suppressAudio={isRefluxArenaOpen}
        isFollowTrainActive={isFollowTrainActive}
        onlineCount={users.length}
        onToggleFollowTrain={() => {
          setIsFollowTrainActive((prev) => {
            const next = !prev;
            if (next) {
              handleSendChatMessage('🚂 Đoàn Tàu Chibi ANCAV khởi hành! Ai lên tàu bấm Study → Train nào!');
              showToast('🚂 Đã bật Đoàn Tàu Chibi (bám đuôi tự động)!');
            } else {
              showToast('🛑 Đã dừng Đoàn Tàu Chibi.');
            }
            return next;
          });
        }}
        onTriggerEmote={(reactionId) => {
          const opt = getReactionOptionById(reactionId);
          if (opt) handleSendReaction(opt.id, opt.label);
        }}
        onCheckInGoal={(goalText) => {
          handleSendChatMessage(`🎯 Hôm nay tui học: ${goalText}`);
          showCharacterChatBubble({
            id: `goal_${Date.now()}`,
            userId: selfId,
            userName: selfProfile.name,
            avatarId: selfProfile.avatarId,
            text: `🎯 ${goalText}`,
            createdAt: Date.now(),
          });
          showToast(`🎯 Đã check-in mục tiêu: ${goalText}`);
        }}
        onClose={() => setShowStudyChill(false)}
      />

      <SettingsModal
        open={showSettings}
        settings={appSettings}
        onUpdateSettings={(next) => {
          setAppSettings(next);
          setIsCameraFollowSelf(next.cameraFollowSelf);
        }}
        onClose={() => setShowSettings(false)}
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

      <ConfirmDialog
        open={Boolean(pendingModeration)}
        title={
          pendingModeration?.mode === 'delete'
            ? t('Xóa phần tử của thành viên khác?', 'Delete another member’s element?')
            : t('Chỉnh sửa phần tử của thành viên khác?', 'Edit another member’s element?')
        }
        description={
          pendingModeration?.mode === 'delete'
            ? t(
                'Thao tác này sẽ xóa phần tử do người khác tạo ra trên bảng chung.',
                'This will remove an element created by another member on the shared board.'
              )
            : t(
                'Xác nhận mở quyền chỉnh sửa phần tử này với tư cách điều hành phòng.',
                'Confirm temporary edit access for this element as room moderator.'
              )
        }
        confirmLabel={
          pendingModeration?.mode === 'delete'
            ? t('Xác nhận xóa', 'Confirm Delete')
            : t('Mở chỉnh sửa', 'Enable Edit')
        }
        cancelLabel={t('Hủy', 'Cancel')}
        variant={pendingModeration?.mode === 'delete' ? 'danger' : 'primary'}
        onConfirm={handleConfirmModeration}
        onCancel={() => setPendingModeration(null)}
      />

      <DrunkenRefluxArena
        open={isRefluxArenaOpen}
        entryIntent={refluxEntryIntent}
        roomId={roomId}
        selfUser={{
          id: selfId,
          name: selfProfile.name || accountUser?.displayName || 'ANCAV Member',
          avatarId: selfProfile.avatarId || 'nian',
        }}
        socket={socketRef.current}
        initialLiveState={cachedRefluxStateRef.current}
        initialLiveSummary={roomRefluxSummary}
        onSummaryChange={(next) => {
          setRoomRefluxSummary(next);
          if (!next) cachedRefluxStateRef.current = null;
        }}
        onClose={() => setIsRefluxArenaOpen(false)}
      />

      {inSpatialRift && (
        <RiftArenaCanvas
          selfId={selfId}
          initialSnapshot={riftInitialSnapshot}
          onSubscribeStream={handleSubscribeRiftStream}
          onSendInput={handleRiftInput}
          onSplit={handleRiftSplit}
          onEject={handleRiftEject}
          onRespawn={handleRiftRespawn}
          onPing={handleRiftPing}
          onExit={handleExitSpatialRift}
        />
      )}

      {riftTransition && (
        <RiftTransitionOverlay
          direction={riftTransition.direction}
          isReadyToReveal={riftTransition.ready}
          loadProgress={riftTransition.progress}
          statusText={riftTransition.statusText}
          onComplete={() => setRiftTransition(null)}
        />
      )}

      <DesignConfirmModal
        open={showDesignConfirmModal}
        onCancel={() => setShowDesignConfirmModal(false)}
        onConfirm={() => {
          setShowDesignConfirmModal(false);
          setSelectedObjectRef(null);
          setSpectatingUserId(null);
          setEditingProArtwork(null);
          setIsProStudioOpen(false);
          setIsDesignModeOpen(true);
        }}
      />

      <AnvaDesignWorkspace
        open={isDesignModeOpen}
        onExit={() => setIsDesignModeOpen(false)}
        onSwitchMode={(mode: AnvaWorkspaceMode) => {
          setShowDesignConfirmModal(false);
          setSelectedObjectRef(null);
          setSpectatingUserId(null);
          setEditingProArtwork(null);
          if (mode === 'world') {
            setIsDesignModeOpen(false);
            setIsProStudioOpen(false);
          } else if (mode === 'studio') {
            setIsDesignModeOpen(false);
            setIsProStudioOpen(true);
          }
        }}
        onPreviewSnapshot={handleProPreviewSnapshot}
        onCursorUpdate={handleProCursorUpdate}
        liveViewers={proViewersByArtist[selfId] ?? []}
        liveMessages={proLiveMessagesByArtist[selfId] ?? []}
        selfId={selfId}
        selfXp={accountUser?.xp ?? 0}
        isLoggedIn={Boolean(accountUser)}
        spamCooldownSeconds={spamCooldownSeconds}
        onSendLiveChat={(text) => handleSendProLiveChat(selfId, text)}
        onInsertDesignToBoard={(dataUrl, fileName) => {
          handleInsertImageDataUrl(dataUrl, fileName);
          setIsDesignModeOpen(false);
          showToast('Đã đưa thiết kế Anva Design lên bảng chung.');
        }}
      />

      <ProStudioWorkspace
        open={isProStudioOpen}
        roomId={roomId}
        isPrivateRoom={isPrivateRoom}
        editingArtwork={editingProArtwork}
        onDetachEditingArtwork={() => setEditingProArtwork(null)}
        onSwitchMode={(mode: AnvaWorkspaceMode) => {
          setShowDesignConfirmModal(false);
          setSelectedObjectRef(null);
          setSpectatingUserId(null);
          setEditingProArtwork(null);
          if (mode === 'world') {
            setIsProStudioOpen(false);
            setIsDesignModeOpen(false);
          } else if (mode === 'design') {
            setIsProStudioOpen(false);
            setIsDesignModeOpen(true);
          }
        }}
        onExit={() => {
          setIsProStudioOpen(false);
          setEditingProArtwork(null);
        }}
        onPreviewSnapshot={handleProPreviewSnapshot}
        onCursorUpdate={handleProCursorUpdate}
        liveViewers={proViewersByArtist[selfId] ?? []}
        liveMessages={proLiveMessagesByArtist[selfId] ?? []}
        selfId={selfId}
        selfXp={accountUser?.xp ?? 0}
        isLoggedIn={Boolean(accountUser)}
        spamCooldownSeconds={spamCooldownSeconds}
        onSendLiveChat={(text) => handleSendProLiveChat(selfId, text)}
        onInsertArtworkToBoard={(dataUrl, fileName, options) => {
          handleInsertImageDataUrl(dataUrl, fileName, {
            isProArtwork: true,
            targetImageId: options?.targetImageId,
            updateExisting: options?.isUpdate,
          });
          setIsProStudioOpen(false);
          setEditingProArtwork(null);
          showToast(
            options?.isUpdate
              ? 'Đã cập nhật tranh Pro lên bảng.'
              : 'Đã xuất tranh Pro lên bảng ở tỷ lệ 30% kích thước gốc.'
          );
        }}
      />

      {/* Live Pro Spectate Floating Overlay with Embedded Ephemeral Live Chat & Real-Time Brush Cursor */}
      <ProSpectateOverlay
        artist={spectatingUserId ? users.find((u) => u.id === spectatingUserId) ?? null : null}
        preview={spectatingUserId ? proPreviewsByUser[spectatingUserId] ?? null : null}
        cursor={spectatingUserId ? proCursorsByUser[spectatingUserId] ?? null : null}
        toolStatus={spectatingUserId ? proToolStatusByUser[spectatingUserId] ?? null : null}
        viewers={spectatingUserId ? proViewersByArtist[spectatingUserId] ?? [] : []}
        messages={spectatingUserId ? proLiveMessagesByArtist[spectatingUserId] ?? [] : []}
        selfId={selfId}
        spamCooldownSeconds={spamCooldownSeconds}
        onSendLiveChat={(text) => {
          if (spectatingUserId) handleSendProLiveChat(spectatingUserId, text);
        }}
        onClose={handleCloseSpectate}
      />

      {/* Server Notice Modal: AFK Kick / Public Room 50-User Limit / Anti-Idle-Bot Cooldown */}
      {serverNoticeModal && (
        <div
          data-testid="server-notice-modal"
          data-notice-kind={serverNoticeModal.kind}
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-[9650] bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="h-1 w-full bg-[#111827] flex">
              <div className="w-16 bg-[#FACC15]" />
              <div className="w-12 bg-[#2563EB]" />
            </div>
            <div className="p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-[#111827]">
                {serverNoticeModal.title}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {serverNoticeModal.message}
              </p>
              {typeof serverNoticeModal.retryAfterSec === 'number' && serverNoticeModal.retryAfterSec > 0 && (
                <p className="font-mono-tech text-[11px] font-semibold text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] px-2.5 py-1.5 tabular-nums">
                  Thời gian chờ khuyến nghị: ~{serverNoticeModal.retryAfterSec} giây
                </p>
              )}
              <div className="flex items-center justify-end gap-2 pt-2">
                {serverNoticeModal.kind === 'room-full' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setServerNoticeModal(null);
                        if (entryPhase === 'ready') {
                          setShowRoomPanel(true);
                        }
                      }}
                      className="h-8 px-3 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold transition-colors"
                    >
                      Chọn phòng khác
                    </button>
                    <button
                      type="button"
                      onClick={() => setServerNoticeModal(null)}
                      className="h-8 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition-colors"
                    >
                      Đóng
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    data-testid="server-notice-reconnect-btn"
                    onClick={() => {
                      setServerNoticeModal(null);
                      setReconnectSeed((s) => s + 1);
                    }}
                    className="h-8 px-3.5 bg-[#111827] hover:bg-slate-800 text-white text-xs font-semibold transition-colors"
                  >
                    {serverNoticeModal.kind === 'session-replaced'
                      ? 'Dùng lại tab này'
                      : 'Kết nối lại phòng'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Spotify-style bottom-left NOW PLAYING notification (slides up & fades down after 10s) */}
      <NowPlayingToast track={nowPlayingToast} durationMs={10_000} />
    </div>
  );
}
