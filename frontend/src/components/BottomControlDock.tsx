import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Crosshair,
  Flame,
  Hand,
  Heart,
  HelpCircle,
  Lightbulb,
  Mic,
  MicOff,
  Navigation,
  RefreshCw,
  Sparkles,
  Users,
} from 'lucide-react';
import { getChibiById, REACTION_OPTIONS } from '../data/chibiRoster';
import { useLanguage } from '../i18n/LanguageContext';
import {
  CameraState,
  ChibiUser,
  IdleAnimationKind,
  SummonRequestPayload,
} from '../types/board';
import { MAX_ZOOM, MIN_ZOOM } from '../utils/cameraMath';
import { getIdleMeta, getIdleVariantsForCharacter } from '../utils/chibiIdleMachine';

const EN_IDLE_LABELS: Record<IdleAnimationKind, string> = {
  calmBreathe: 'Gentle Sway',
  handsOnHips: 'Hands on Hips',
  scratchHead: 'Scratch Head',
  stretchYawn: 'Stretch',
  daydream: 'Daydream',
  humMusic: 'Humming',
  inspectBoard: 'Inspect',
  shyFidget: 'Shy Blush',
  dozeOff: 'Doze Off',
  smugNod: 'Confident Nod',
  sipDrink: 'Sip Wine',
  tipsySway: 'Tipsy Sway',
  drunkStagger: 'Dizzy Stagger',
  skullCoin: 'Flip Coin',
  waveHello: 'Wave Hello',
  joyHop: 'Joyful Hop',
  sadPout: 'Teary Pout',
  usagiYaha: 'Yaha! Cheer',
  usagiSquish: 'Mochi Melt',
};

/**
 * Minimalist Lucide-style pose silhouette icons representing each character state cleanly without text clutter.
 */
const PoseGlyphIcon: React.FC<{ kind: IdleAnimationKind; className?: string }> = ({
  kind,
  className = 'h-5 w-5',
}) => {
  const shared = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.85,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    'aria-hidden': true as const,
  };

  switch (kind) {
    case 'calmBreathe':
      return (
        <svg {...shared}>
          <circle cx="12" cy="6.5" r="2.5" />
          <path d="M12 9.5v6.5" />
          <path d="M9 12.5c1-1.2 2-1.5 3-1.5s2 .3 3 1.5" />
          <path d="M10 20.5l2-4.5 2 4.5" />
          <path d="M4.5 9.5c-.8 1.2-.8 2.8 0 4" />
          <path d="M19.5 9.5c.8 1.2.8 2.8 0 4" />
        </svg>
      );
    case 'handsOnHips':
      return (
        <svg {...shared}>
          <circle cx="12" cy="6" r="2.5" />
          <path d="M12 9v6.5" />
          <path d="M12 10.5L7.5 12.5 9.5 15" />
          <path d="M12 10.5l4.5 2-2 2.5" />
          <path d="M10 21l2-5.5 2 5.5" />
        </svg>
      );
    case 'scratchHead':
      return (
        <svg {...shared}>
          <circle cx="11.5" cy="7" r="2.5" />
          <path d="M11.5 9.5v6.5" />
          <path d="M11.5 11.5l3.5-1.5-1.2-3.2" />
          <path d="M11.5 11.5l-3 3" />
          <path d="M9.5 21l2-5 2 5" />
          <path d="M17.5 4.5c1-.3 1.8.3 1.5 1.3-.2.6-.9.9-1 1.4" />
          <circle cx="18" cy="9.4" r="0.4" fill="currentColor" />
        </svg>
      );
    case 'stretchYawn':
      return (
        <svg {...shared}>
          <circle cx="12" cy="7.5" r="2.4" />
          <path d="M12 10v6" />
          <path d="M6.5 4.5L10 10.5" />
          <path d="M17.5 4.5L14 10.5" />
          <path d="M10 21l2-5 2 5" />
        </svg>
      );
    case 'daydream':
      return (
        <svg {...shared}>
          <path d="M13 4.5a3 3 0 0 1 5.6 1.2 2.2 2.2 0 0 1 .4 4.3h-6a2.3 2.3 0 0 1 0-4.6z" />
          <circle cx="11.5" cy="12" r="0.9" />
          <circle cx="8.5" cy="14" r="2.3" />
          <path d="M5.5 21c.8-2.4 2-3.5 3-3.5s2.2 1.1 3 3.5" />
        </svg>
      );
    case 'humMusic':
      return (
        <svg {...shared}>
          <circle cx="8.5" cy="8" r="2.3" />
          <path d="M8.5 10.5v5.5" />
          <path d="M6 13.5c1.5-1 3.5-1 5 0" />
          <path d="M6.8 20.5l1.7-4.5 1.7 4.5" />
          <path d="M15.5 13V5.5l4.5-1v7.5" />
          <circle cx="14.2" cy="13.5" r="1.4" />
          <circle cx="18.7" cy="12.5" r="1.4" />
        </svg>
      );
    case 'inspectBoard':
      return (
        <svg {...shared}>
          <circle cx="9" cy="7.5" r="2.4" />
          <path d="M8.5 10l1.5 6" />
          <path d="M9.5 12l4-1" />
          <path d="M7.5 20.5l2.5-4.5 2 4.5" />
          <circle cx="16.5" cy="10.5" r="2.7" />
          <path d="M18.5 12.5l2 2" />
        </svg>
      );
    case 'shyFidget':
      return (
        <svg {...shared}>
          <circle cx="12" cy="7.5" r="2.6" />
          <path d="M12 10.5v5.5" />
          <path d="M9.2 13.5c1.2-1 2.1-1.2 2.8-.2.7-1 1.6-.8 2.8.2" />
          <path d="M10.5 20.5l1.5-4.5 1.5 4.5" />
          <path d="M6.2 7.2l-.7 1.3" />
          <path d="M17.8 7.2l.7 1.3" />
        </svg>
      );
    case 'dozeOff':
      return (
        <svg {...shared}>
          <circle cx="9.5" cy="12" r="2.6" />
          <path d="M6.2 20c.8-2.8 2-4.2 3.3-4.2s2.5 1.4 3.3 4.2" />
          <path d="M14.5 4.5h4l-4 4h4" />
          <path d="M15.5 11.5h3l-3 3h3" />
        </svg>
      );
    case 'smugNod':
      return (
        <svg {...shared}>
          <circle cx="11.5" cy="6.8" r="2.5" />
          <path d="M11.5 9.5v6.5" />
          <path d="M8.5 12.5h6" />
          <path d="M9.5 20.5l2-4.5 2 4.5" />
          <path d="M17.5 5l1 2 2 1-2 1-1 2-1-2-2-1 2-1z" />
        </svg>
      );
    case 'sipDrink':
      return (
        <svg {...shared}>
          <path d="M7.5 4.5h9l-1 5.5a3.5 3.5 0 0 1-7 0z" />
          <path d="M8.3 8h7.4" />
          <path d="M12 13.5V20" />
          <path d="M9 20h6" />
        </svg>
      );
    case 'tipsySway':
      return (
        <svg {...shared}>
          <circle cx="13.5" cy="6.2" r="2.4" />
          <path d="M13 8.8l-2 6.8" />
          <path d="M8 11.5l7.5.5" />
          <path d="M8.8 20.5l2.2-4.9 2.8 4.4" />
          <path d="M5 6.5c1-.8 2-.8 3 0" />
          <path d="M17.5 14c1-.8 2-.8 3 0" />
        </svg>
      );
    case 'drunkStagger':
      return (
        <svg {...shared}>
          <path d="M12 6.5c0-1.1.9-2 2-2s2 .9 2 2c0 1.4-1.3 2.5-2.8 2.5-1.8 0-3.2-1.4-3.2-3.2 0-1.5 1.1-2.8 2.6-3.1" />
          <circle cx="11" cy="12" r="2.2" />
          <path d="M11 14.3l-1.5 4.2" />
          <path d="M7.5 15.8l6.8-.8" />
          <path d="M7.5 21l2-2.5 3.2 2.5" />
        </svg>
      );
    case 'skullCoin':
      return (
        <svg {...shared}>
          <circle cx="12" cy="8.5" r="4.2" />
          <circle cx="10.6" cy="8" r="0.6" fill="currentColor" />
          <circle cx="13.4" cy="8" r="0.6" fill="currentColor" />
          <path d="M11 10.6h2" />
          <path d="M7.5 18.5c1.5-2 3-2.8 4.5-2.8s3 .8 4.5 2.8" />
          <path d="M12 13v2.5" />
        </svg>
      );
    case 'waveHello':
      return (
        <svg {...shared}>
          <circle cx="11" cy="7" r="2.4" />
          <path d="M11 9.5v6.5" />
          <path d="M11 11.5l5.5-4.5" />
          <path d="M11 12l-3.5 2.8" />
          <path d="M9 20.5l2-4.5 2 4.5" />
          <path d="M17.5 4.8c1 .7 1.4 1.8 1.2 3" />
        </svg>
      );
    case 'joyHop':
      return (
        <svg {...shared}>
          <circle cx="12" cy="5.5" r="2.3" />
          <path d="M12 8v5.5" />
          <path d="M6.8 6.8L12 10l5.2-3.2" />
          <path d="M9 17.5l3-4 3 4" />
          <path d="M8 20.5c1.3.7 2.7 1 4 1s2.7-.3 4-1" />
        </svg>
      );
    case 'sadPout':
      return (
        <svg {...shared}>
          <circle cx="12" cy="8" r="2.6" />
          <path d="M12 10.8v5.2" />
          <path d="M9.5 14.5l2.5-1.3 2.5 1.3" />
          <path d="M10.2 20.5l1.8-4.5 1.8 4.5" />
          <path d="M17.2 7.5c.8 1.3 1.2 2.2 1.2 2.8a1.2 1.2 0 0 1-2.4 0c0-.6.4-1.5 1.2-2.8z" />
        </svg>
      );
    case 'usagiYaha':
      return (
        <svg {...shared}>
          <path d="M9.5 9.2L8.2 4.2a1 1 0 0 1 1.9-.5L11.2 8.5" />
          <path d="M14.5 9.2l1.3-5a1 1 0 0 0-1.9-.5L12.8 8.5" />
          <ellipse cx="12" cy="14.2" rx="5.4" ry="5" />
          <path d="M6.6 13L4.2 11" />
          <path d="M17.4 13l2.4-2" />
          <path d="M10 13.5h.01M14 13.5h.01" />
          <path d="M10.8 15.6c.6.6 1.8.6 2.4 0" />
        </svg>
      );
    case 'usagiSquish':
      return (
        <svg {...shared}>
          <path d="M9.5 11.5L7.5 8.5" />
          <path d="M14.5 11.5l2-3" />
          <path d="M4.5 17.5c0-3.5 3.4-6 7.5-6s7.5 2.5 7.5 6c0 1.4-1.4 2-3.5 2H8c-2.1 0-3.5-.6-3.5-2z" />
          <path d="M9.2 15.8h1.5M13.3 15.8h1.5" />
        </svg>
      );
    default:
      return (
        <svg {...shared}>
          <circle cx="12" cy="7" r="2.5" />
          <path d="M12 9.5v6.5" />
          <path d="M9 12.5h6" />
          <path d="M10 20.5l2-4.5 2 4.5" />
        </svg>
      );
  }
};

/**
 * Minimalist Lucide-style 6-Pointed Star (Hexagram) SVG icon for Summon / Teleport.
 */
const HexagramMagicIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <polygon points="12,3 19.8,16.5 4.2,16.5" />
    <polygon points="12,21 4.2,7.5 19.8,7.5" />
  </svg>
);

interface BottomControlDockProps {
  isPrivateRoom: boolean;
  isMicOn: boolean;
  localAudioLevel: number;
  micError: string | null;
  onToggleMic: () => void;
  onClearMicError: () => void;
  roomUsers: ChibiUser[];
  selfId: string;
  onCastSummonTarget: (targetUserId: string) => void;
  onCastTeleportTo: (targetUserId: string) => void;
  summonCooldownUntil: number;
  teleportCooldownUntil: number;
  isCastingSummon?: boolean;
  pendingSummon?: SummonRequestPayload | null;
  onAcceptSummon?: () => void;
  onDeclineSummon?: () => void;
  onOpenAvatarModal: () => void;
  selfAvatarId: string;
  idleVariant: IdleAnimationKind;
  onSelectIdle: (variant: IdleAnimationKind) => void;
  onCycleIdle: () => void;
  camera: CameraState;
  isCameraFollowSelf: boolean;
  onToggleCameraFollowSelf: () => void;
  onAdjustCamera: (patch: Partial<CameraState>) => void;
  onSendReaction: (reactionId: string, label: string) => void;
}

export function getReactionIcon(reactionId: string, className = 'h-4 w-4') {
  switch (reactionId) {
    case 'heart':
      return <Heart className={className} />;
    case 'idea':
      return <Lightbulb className={className} />;
    case 'question':
      return <HelpCircle className={className} />;
    case 'spark':
      return <Flame className={className} />;
    default:
      return <Hand className={className} />;
  }
}

const DockTooltip: React.FC<{ label: string }> = ({ label }) => (
  <span
    role="tooltip"
    className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-150 absolute -top-9 left-1/2 -translate-x-1/2 z-50 bg-[#111827] text-white text-[10.5px] font-medium px-2 py-1 whitespace-nowrap shadow-lg"
  >
    {label}
  </span>
);

export const BottomControlDock: React.FC<BottomControlDockProps> = ({
  isPrivateRoom,
  isMicOn,
  localAudioLevel,
  micError,
  onToggleMic,
  onClearMicError,
  roomUsers,
  selfId,
  onCastSummonTarget,
  onCastTeleportTo,
  summonCooldownUntil,
  teleportCooldownUntil,
  isCastingSummon = false,
  pendingSummon = null,
  onAcceptSummon,
  onDeclineSummon,
  onOpenAvatarModal,
  selfAvatarId,
  idleVariant,
  onSelectIdle,
  onCycleIdle,
  camera,
  isCameraFollowSelf,
  onToggleCameraFollowSelf,
  onAdjustCamera,
  onSendReaction,
}) => {
  const { t, isEn } = useLanguage();
  const [showIdleMenu, setShowIdleMenu] = useState(false);
  const [showMagicMenu, setShowMagicMenu] = useState(false);
  const [magicMode, setMagicMode] = useState<'none' | 'summon' | 'teleport'>('none');
  const [nowTs, setNowTs] = useState(() => Date.now());
  const magicAnchorRef = useRef<HTMLDivElement | null>(null);

  const zoomPercent = Math.round(camera.zoom * 100);
  const [zoomText, setZoomText] = useState(`${zoomPercent}%`);
  const [isEditingZoom, setIsEditingZoom] = useState(false);

  // Live 1s countdown ticker whenever either cooldown is active
  const hasActiveCooldown = summonCooldownUntil > nowTs || teleportCooldownUntil > nowTs;
  useEffect(() => {
    if (!hasActiveCooldown && !showMagicMenu) return;
    const id = window.setInterval(() => setNowTs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [hasActiveCooldown, showMagicMenu]);

  useEffect(() => {
    setNowTs(Date.now());
  }, [summonCooldownUntil, teleportCooldownUntil]);

  // Close Magic Menu on outside click
  useEffect(() => {
    if (!showMagicMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (magicAnchorRef.current && !magicAnchorRef.current.contains(e.target as Node)) {
        setShowMagicMenu(false);
        setMagicMode('none');
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [showMagicMenu]);

  useEffect(() => {
    if (!isEditingZoom) {
      setZoomText(`${zoomPercent}%`);
    }
  }, [isEditingZoom, zoomPercent]);

  const commitZoomInput = (raw: string) => {
    const parsed = parseFloat(raw.replace(/[^0-9.]/g, ''));
    if (!Number.isNaN(parsed) && Number.isFinite(parsed)) {
      const clampedZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, parsed / 100));
      onAdjustCamera({ zoom: clampedZoom });
      setZoomText(`${Math.round(clampedZoom * 100)}%`);
    } else {
      setZoomText(`${zoomPercent}%`);
    }
    setIsEditingZoom(false);
  };

  const summonSecLeft = Math.max(0, Math.ceil((summonCooldownUntil - nowTs) / 1000));
  const teleportSecLeft = Math.max(0, Math.ceil((teleportCooldownUntil - nowTs) / 1000));
  const otherParticipants = roomUsers.filter((u) => u.id !== selfId);

  const idleMeta = getIdleMeta(idleVariant);
  const activeChar = getChibiById(selfAvatarId);
  const availableIdles = getIdleVariantsForCharacter(selfAvatarId);

  const minZoomPct = Math.round(MIN_ZOOM * 100);
  const maxZoomPct = Math.round(MAX_ZOOM * 100);

  return (
    <div className="fixed bottom-3 inset-x-0 z-30 flex flex-col items-center pointer-events-none px-3">
      {/* Mic Notice Toast (Private Room Only) */}
      {isPrivateRoom && micError && (
        <div
          role="alert"
          className="mb-2 pointer-events-auto flex items-center gap-3 bg-[#111827] text-white px-4 py-2 text-xs shadow-lg border border-slate-700"
        >
          <span>{micError}</span>
          <button
            type="button"
            onClick={onClearMicError}
            className="text-[#FACC15] font-semibold hover:underline"
          >
            {t('Đã hiểu', 'Got it')}
          </button>
        </div>
      )}

      {/* Compact Icon-Only Anime Pose Picker */}
      {showIdleMenu && (
        <div
          role="region"
          data-testid="pose-picker-menu"
          aria-label={t('Chọn trạng thái', 'Select pose')}
          className="mb-2 pointer-events-auto bg-white border border-slate-200 shadow-xl p-2.5"
        >
          <div className="flex items-center justify-between gap-3 mb-2 px-0.5">
            <span className="font-display text-xs font-bold text-[#111827]">
              {activeChar.name}
            </span>
            <button
              type="button"
              data-testid="pose-cycle-btn"
              onClick={onCycleIdle}
              aria-label={t('Chuyển dáng tiếp', 'Next Pose')}
              title={t('Chuyển dáng tiếp', 'Next Pose')}
              className="group relative h-6 w-6 flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <DockTooltip label={t('Chuyển dáng tiếp', 'Next Pose')} />
            </button>
          </div>

          <div className="grid grid-cols-5 gap-1.5">
            {availableIdles.map((variant) => {
              const isActive = idleVariant === variant.id;
              const poseLabel = isEn ? EN_IDLE_LABELS[variant.id] ?? variant.shortLabel : variant.shortLabel;
              return (
                <button
                  key={variant.id}
                  type="button"
                  data-testid={`pose-icon-btn-${variant.id}`}
                  onClick={() => onSelectIdle(variant.id)}
                  aria-label={poseLabel}
                  aria-pressed={isActive}
                  title={poseLabel}
                  className={`group relative h-11 w-11 border transition-colors flex items-center justify-center ${
                    isActive
                      ? 'bg-[#111827] text-[#FACC15] border-[#111827]'
                      : 'bg-slate-50/70 text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-[#111827]'
                  }`}
                >
                  <PoseGlyphIcon kind={variant.id} className="h-5 w-5" />
                  <DockTooltip label={poseLabel} />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Tactical Control Bar */}
      <div className="pointer-events-auto max-w-full bg-white border border-slate-200 shadow-xl px-2 py-1.5 flex items-center gap-1.5">
        {/* Voice Mic Icon Button — Active ONLY in Private Rooms */}
        {isPrivateRoom && (
          <>
            <button
              type="button"
              data-testid="private-mic-btn"
              onClick={onToggleMic}
              aria-pressed={isMicOn}
              aria-label={isMicOn ? t('Tắt Micro', 'Mute Mic') : t('Bật Micro', 'Unmute Mic')}
              title={isMicOn ? t('Tắt Micro', 'Mute Mic') : t('Bật Micro', 'Unmute Mic')}
              className={`group relative h-9 w-9 flex items-center justify-center transition-colors shrink-0 ${
                isMicOn
                  ? 'bg-[#2563EB] text-white hover:bg-blue-700'
                  : 'bg-[#111827] text-white hover:bg-slate-800'
              }`}
            >
              {isMicOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4 text-slate-300" />}
              {isMicOn && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-1 right-1 h-1.5 w-1.5 rounded-full bg-[#FACC15]"
                  style={{
                    transform: `scale(${Math.max(0.7, Math.min(1.5, 0.8 + localAudioLevel * 1.4))})`,
                  }}
                />
              )}
              <DockTooltip label={isMicOn ? t('Tắt Micro', 'Mute Mic') : t('Bật Micro', 'Unmute Mic')} />
            </button>
            <div className="h-5 w-px bg-slate-200 shrink-0" />
          </>
        )}

        {/* Character Selector Button */}
        <button
          type="button"
          data-testid="dock-character-btn"
          onClick={onOpenAvatarModal}
          aria-label={t('Chọn nhân vật', 'Choose Character')}
          title={t('Chọn nhân vật', 'Choose Character')}
          className="group relative h-9 w-9 flex items-center justify-center text-[#2563EB] bg-slate-100 hover:bg-slate-200 transition-colors shrink-0"
        >
          <Users className="h-4 w-4" />
          <DockTooltip label={t('Chọn nhân vật', 'Choose Character')} />
        </button>

        {/* Character State / Idle Button */}
        <button
          type="button"
          data-testid="dock-idle-btn"
          onClick={() => {
            setShowIdleMenu((v) => !v);
            setShowMagicMenu(false);
          }}
          aria-expanded={showIdleMenu}
          aria-label={t(`Trạng thái nhân vật (${idleMeta.label})`, `Character State (${idleMeta.label})`)}
          title={t(`Trạng thái: ${idleMeta.label}`, `State: ${idleMeta.label}`)}
          className={`group relative h-9 w-9 flex items-center justify-center border transition-colors shrink-0 ${
            showIdleMenu
              ? 'bg-[#111827] text-[#FACC15] border-[#111827]'
              : 'text-slate-700 bg-slate-50 border-slate-200 hover:bg-slate-100'
          }`}
        >
          <Activity
            className="h-4 w-4 shrink-0"
            style={{ color: showIdleMenu ? '#FACC15' : activeChar.accentColor }}
          />
          <DockTooltip label={t(`Trạng thái: ${idleMeta.shortLabel}`, `State: ${idleMeta.shortLabel}`)} />
        </button>

        {/* 6-Pointed Star Magic Circle Summon & Teleport Anchor (Replaces "Đi theo") */}
        <div ref={magicAnchorRef} className="relative shrink-0">
          {/* Blinking Targeted Summon Prompt positioned DIRECTLY ABOVE the Summon button */}
          {pendingSummon && (
            <div
              role="alertdialog"
              data-testid="summon-consent-banner"
              aria-label={t('Thông báo triệu hồi', 'Summon notification')}
              className="animate-summon-alert-blink absolute bottom-full left-1/2 -translate-x-1/2 mb-3 z-50 w-max max-w-[300px] sm:max-w-sm bg-white border-2 border-[#2563EB] shadow-2xl px-3.5 py-2.5 text-xs text-[#111827]"
            >
              <div className="flex flex-col items-center gap-2 text-center">
                <span className="font-semibold leading-snug">
                  {isEn ? (
                    <>
                      You are summoned by{' '}
                      <strong className="font-bold text-[#2563EB]">{pendingSummon.summonerName}</strong>.
                    </>
                  ) : (
                    <>
                      Bạn được triệu hồi bởi{' '}
                      <strong className="font-bold text-[#2563EB]">{pendingSummon.summonerName}</strong>.
                    </>
                  )}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="summon-yes-btn"
                    onClick={onAcceptSummon}
                    className="h-7 px-3.5 font-bold bg-[#2563EB] text-white hover:bg-blue-700 transition-colors"
                  >
                    {t('Có', 'Yes')}
                  </button>
                  <button
                    type="button"
                    data-testid="summon-no-btn"
                    onClick={onDeclineSummon}
                    className="h-7 px-3.5 font-bold bg-slate-100 text-[#111827] border border-slate-300 hover:bg-slate-200 transition-colors"
                  >
                    {t('Không', 'No')}
                  </button>
                </div>
              </div>
              <span
                aria-hidden="true"
                className="absolute left-1/2 -bottom-1.5 -translate-x-1/2 h-2.5 w-2.5 rotate-45 bg-white border-r-2 border-b-2 border-[#2563EB]"
              />
            </div>
          )}

          {/* Summon / Teleport Spell Selector + Room Participant List Popover */}
          {showMagicMenu && (
            <div
              role="dialog"
              data-testid="summon-magic-menu"
              aria-label={t('Vòng tròn phép thuật Triệu hồi & Dịch chuyển', 'Summon & Teleport Magic Circle')}
              className="absolute bottom-full left-1/2 -translate-x-1/2 mb-3 z-40 w-68 bg-white border border-slate-200 shadow-2xl p-3 text-[#111827]"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="font-display text-xs font-bold flex items-center gap-1.5">
                  <HexagramMagicIcon className="h-4 w-4 text-[#2563EB]" />
                  <span>{t('Vòng tròn phép thuật', 'Magic Circle')}</span>
                </span>
                <span className="font-mono-tech text-[9.5px] text-slate-400 uppercase">
                  {otherParticipants.length} {t('người', 'online')}
                </span>
              </div>

              {/* 2 Primary Actions: Triệu hồi (30s CD) & Dịch chuyển (10s CD) */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="magic-mode-summon"
                  disabled={summonSecLeft > 0}
                  onClick={() => setMagicMode('summon')}
                  aria-pressed={magicMode === 'summon'}
                  className={`py-2 px-2 border text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 transition-colors disabled:opacity-50 ${
                    magicMode === 'summon'
                      ? 'bg-[#2563EB] text-white border-[#2563EB]'
                      : 'bg-slate-50 text-[#111827] border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{t('Triệu hồi', 'Summon')}</span>
                  </span>
                  <span
                    className={`font-mono-tech text-[9.5px] ${
                      magicMode === 'summon' ? 'text-blue-100' : 'text-slate-400'
                    }`}
                  >
                    {summonSecLeft > 0 ? `${summonSecLeft}s` : 'CD 30s'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="magic-mode-teleport"
                  disabled={teleportSecLeft > 0}
                  onClick={() => setMagicMode('teleport')}
                  aria-pressed={magicMode === 'teleport'}
                  className={`py-2 px-2 border text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 transition-colors disabled:opacity-50 ${
                    magicMode === 'teleport'
                      ? 'bg-[#111827] text-[#FACC15] border-[#111827]'
                      : 'bg-slate-50 text-[#111827] border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-1">
                    <Navigation className="h-3.5 w-3.5" />
                    <span>{t('Dịch chuyển', 'Teleport')}</span>
                  </span>
                  <span
                    className={`font-mono-tech text-[9.5px] ${
                      magicMode === 'teleport' ? 'text-yellow-200' : 'text-slate-400'
                    }`}
                  >
                    {teleportSecLeft > 0 ? `${teleportSecLeft}s` : 'CD 10s'}
                  </span>
                </button>
              </div>

              {/* Participant List shown right after clicking Triệu hồi or Dịch chuyển */}
              {magicMode !== 'none' && (
                <div className="mt-2.5 pt-2.5 border-t border-slate-100">
                  <div className="text-[10.5px] font-semibold text-slate-500 mb-1.5">
                    {magicMode === 'summon'
                      ? t('Chọn người để Triệu hồi tới chỗ bạn:', 'Select participant to Summon:')
                      : t('Chọn người để Dịch chuyển tới:', 'Select participant to Teleport to:')}
                  </div>

                  {otherParticipants.length === 0 ? (
                    <div className="py-3 px-2 bg-slate-50 border border-slate-200 text-center text-[11px] text-slate-500">
                      {t('Chưa có thành viên khác trong phòng.', 'No other participants in this room.')}
                    </div>
                  ) : (
                    <div
                      data-testid="magic-participant-list"
                      className="max-h-44 overflow-y-auto flex flex-col gap-1"
                    >
                      {otherParticipants.map((member) => {
                        const memberChar = getChibiById(member.avatarId);
                        return (
                          <button
                            key={member.id}
                            type="button"
                            data-testid={`magic-target-${member.id}`}
                            onClick={() => {
                              if (magicMode === 'summon') {
                                onCastSummonTarget(member.id);
                              } else {
                                onCastTeleportTo(member.id);
                              }
                              setShowMagicMenu(false);
                              setMagicMode('none');
                            }}
                            className="w-full px-2.5 py-1.5 border border-slate-200 bg-slate-50 hover:bg-[#2563EB] hover:text-white hover:border-[#2563EB] text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors group/row"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span
                                className="h-2.5 w-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: memberChar.accentColor }}
                              />
                              <span className="truncate">{member.name}</span>
                            </span>
                            <span className="font-mono-tech text-[9.5px] uppercase opacity-70 group-hover/row:opacity-100 shrink-0">
                              {magicMode === 'summon' ? t('Gọi', 'Summon') : t('Tới', 'Warp')}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <span
                aria-hidden="true"
                className="absolute left-1/2 -bottom-1.5 -translate-x-1/2 h-2.5 w-2.5 rotate-45 bg-white border-r border-b border-slate-200"
              />
            </div>
          )}

          {/* Minimalist 6-Pointed Star Summon / Teleport Icon Button */}
          <button
            type="button"
            data-testid="summon-magic-btn"
            onClick={() => {
              setShowIdleMenu(false);
              setShowMagicMenu((v) => {
                if (v) setMagicMode('none');
                return !v;
              });
            }}
            aria-expanded={showMagicMenu}
            aria-label="Summon / Teleport"
            title="Summon / Teleport"
            className={`group relative h-9 w-9 flex items-center justify-center border transition-colors ${
              showMagicMenu || isCastingSummon
                ? 'bg-[#2563EB] text-white border-[#2563EB]'
                : pendingSummon
                ? 'bg-blue-50 text-[#2563EB] border-[#2563EB] animate-pulse'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-[#2563EB]'
            }`}
          >
            <HexagramMagicIcon className={`h-4 w-4 ${isCastingSummon ? 'animate-spin' : ''}`} />
            {(summonSecLeft > 0 || teleportSecLeft > 0) && !showMagicMenu && (
              <span
                data-testid="magic-cooldown-badge"
                className="absolute -top-1.5 -right-1.5 px-1 bg-[#2563EB] text-white font-mono-tech text-[8.5px] font-bold leading-tight border border-white"
              >
                {summonSecLeft > 0 ? summonSecLeft : teleportSecLeft}
              </span>
            )}
            <DockTooltip label="Summon / Teleport" />
          </button>
        </div>

        <div className="h-5 w-px bg-slate-200 shrink-0" />

        {/* Fixed 2D Camera: Target Camera Follow Toggle + Zoom Control */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="camera-follow-target-btn"
            onClick={onToggleCameraFollowSelf}
            aria-pressed={isCameraFollowSelf}
            aria-label={
              isCameraFollowSelf
                ? t('Khóa camera theo nhân vật (Đang bật)', 'Camera follow character (ON)')
                : t('Camera tự do (Bấm để camera theo nhân vật)', 'Free camera (Click to follow character)')
            }
            title={
              isCameraFollowSelf
                ? t(
                    'Camera đang theo nhân vật ở trung tâm (Bấm để chuyển camera tự do)',
                    'Camera locked on character (Click for free camera)'
                  )
                : t(
                    'Camera tự do (Bấm để khóa camera theo nhân vật)',
                    'Free camera (Click to follow character)'
                  )
            }
            className={`group relative h-9 w-9 flex items-center justify-center border transition-colors shrink-0 ${
              isCameraFollowSelf
                ? 'bg-[#2563EB] text-white border-[#2563EB] hover:bg-blue-700'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-[#111827]'
            }`}
          >
            <Crosshair className="h-4 w-4" />
            <DockTooltip
              label={
                isCameraFollowSelf
                  ? t('Camera theo nhân vật: BẬT', 'Follow Camera: ON')
                  : t('Camera tự do: Bấm để theo nhân vật', 'Free Camera: Click to lock')
              }
            />
          </button>

          <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 px-1 h-9">
            <button
              type="button"
              onClick={() => onAdjustCamera({ zoom: Math.max(MIN_ZOOM, camera.zoom - 0.15) })}
              aria-label={t('Thu nhỏ bảng', 'Zoom out')}
              title={t('Thu nhỏ', 'Zoom out')}
              className="h-7 w-7 flex items-center justify-center font-mono-tech text-base font-semibold text-slate-700 hover:bg-slate-200/80 transition-colors"
            >
              −
            </button>
            <input
              type="range"
              data-testid="zoom-slider"
              aria-label={t('Kéo điều chỉnh mức thu phóng', 'Zoom level slider')}
              min={minZoomPct}
              max={maxZoomPct}
              step={1}
              value={zoomPercent}
              onChange={(e) => onAdjustCamera({ zoom: Number(e.target.value) / 100 })}
              className="w-16 sm:w-20 h-1 accent-[#2563EB] cursor-pointer"
            />
            <input
              type="text"
              data-testid="zoom-text-input"
              aria-label={t('Nhập phần trăm thu phóng', 'Zoom percentage input')}
              value={zoomText}
              onFocus={(e) => {
                setIsEditingZoom(true);
                setZoomText(String(zoomPercent));
                e.currentTarget.select();
              }}
              onChange={(e) => setZoomText(e.target.value)}
              onBlur={() => commitZoomInput(zoomText)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitZoomInput(zoomText);
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  setIsEditingZoom(false);
                  setZoomText(`${zoomPercent}%`);
                  e.currentTarget.blur();
                }
              }}
              className="w-11 h-7 text-center font-numeric text-xs font-bold text-[#111827] bg-white border border-slate-200 focus:border-[#2563EB] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => onAdjustCamera({ zoom: Math.min(MAX_ZOOM, camera.zoom + 0.15) })}
              aria-label={t('Phóng to bảng', 'Zoom in')}
              title={t('Phóng to', 'Zoom in')}
              className="h-7 w-7 flex items-center justify-center font-mono-tech text-base font-semibold text-slate-700 hover:bg-slate-200/80 transition-colors"
            >
              +
            </button>
          </div>
        </div>

        <div className="h-5 w-px bg-slate-200 shrink-0" />

        {/* Reaction Buttons */}
        <div className="flex items-center gap-0.5 shrink-0" role="group" aria-label={t('Nút nhấn cảm xúc', 'Reaction buttons')}>
          {REACTION_OPTIONS.map((rx) => {
            const enReactionMap: Record<string, string> = {
              heart: 'Like',
              idea: 'Got it',
              question: 'Question',
              spark: 'Awesome',
              wave: 'Hello',
            };
            const rxLabel = isEn ? enReactionMap[rx.id] ?? rx.shortLabel : rx.shortLabel;
            return (
              <button
                key={rx.id}
                type="button"
                data-testid={`reaction-btn-${rx.id}`}
                onClick={() => onSendReaction(rx.id, rxLabel)}
                aria-label={t(`Gửi cảm xúc ${rxLabel}`, `Send reaction ${rxLabel}`)}
                title={rxLabel}
                className="group relative h-9 w-9 flex items-center justify-center text-slate-700 hover:bg-slate-100 active:scale-95 transition-all"
              >
                <span style={{ color: rx.color }}>{getReactionIcon(rx.id, 'h-4 w-4')}</span>
                <DockTooltip label={rxLabel} />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
