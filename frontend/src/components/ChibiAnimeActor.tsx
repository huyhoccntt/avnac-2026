import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, Mic } from 'lucide-react';
import {
  getCharacterSpriteForIdle,
  getChibiById,
  getReactionOptionById,
  shouldFlipSprite,
} from '../data/chibiRoster';
import { ChatMessage, ChibiUser, IdleAnimationKind, ReactionBurst } from '../types/board';
import { getIdleMeta } from '../utils/chibiIdleMachine';
import { getCachedTransparentSpriteUrl, getTransparentSpriteUrl } from '../utils/spriteCutout';
import { computeDepthZIndex } from '../utils/worldCollision';
import type { WorldSpatialStore } from '../utils/worldSpatialStore';

interface ChibiAnimeActorProps {
  user: ChibiUser;
  isSelf: boolean;
  spatialStore: WorldSpatialStore;
  cutoutSprites: Record<string, string>;
  userReactions: ReactionBurst[];
  billboardTransform?: string;
  characterLayerOffset?: number;
  isTargeted?: boolean;
  isSelectedByTeacher?: boolean;
  canTeacherTarget?: boolean;
  isTeleporting?: boolean;
  isCastingSummon?: boolean;
  activeChatBubble?: ChatMessage | null;
  onSelectActor?: (userId: string) => void;
  onToggleTarget?: (userId: string) => void;
}

/**
 * Hand-drawn thick-ink SVG anime comic emotes inspired by Arknights & Blue Archive dorm chibis.
 * Displayed only when the user explicitly selects an idle pose (suppressed for quiet ambient idles).
 */
const AnimeIdleEmote: React.FC<{
  idleKind: IdleAnimationKind;
  accentColor: string;
  secondaryColor: string;
}> = ({ idleKind, accentColor, secondaryColor }) => {
  switch (idleKind) {
    case 'handsOnHips':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-gentle absolute -top-1 -right-4 pointer-events-none"
        >
          <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
            <path
              d="M13 2L15.6 9.4L23 12L15.6 14.6L13 22L10.4 14.6L3 12L10.4 9.4L13 2Z"
              fill={secondaryColor}
              stroke="#2D2424"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      );

    case 'scratchHead':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-pop absolute -top-2 -right-4 pointer-events-none flex items-center gap-0.5"
        >
          <svg width="16" height="22" viewBox="0 0 16 22" fill="none">
            <path
              d="M8 2C8 2 14 10.2 14 14.2C14 17.5 11.3 20 8 20C4.7 20 2 17.5 2 14.2C2 10.2 8 2 8 2Z"
              fill="#60A5FA"
              stroke="#2D2424"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <circle cx="6.2" cy="14" r="1.4" fill="#FFFFFF" />
          </svg>
          <span className="font-display text-sm font-extrabold text-[#2D2424] bg-white border-2 border-[#2D2424] px-1 leading-tight">
            ?
          </span>
        </div>
      );

    case 'stretchYawn':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-gentle absolute -top-3 left-1/2 -translate-x-1/2 pointer-events-none"
        >
          <svg width="44" height="18" viewBox="0 0 44 18" fill="none">
            <path
              d="M6 14C10 5 18 4 22 4C26 4 34 5 38 14"
              stroke={accentColor}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray="4 4"
            />
          </svg>
        </div>
      );

    case 'daydream':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-gentle absolute -top-3 -right-5 pointer-events-none"
        >
          <svg width="38" height="28" viewBox="0 0 38 28" fill="none">
            <circle cx="5" cy="23" r="2.5" fill="#FFFFFF" stroke="#2D2424" strokeWidth="1.8" />
            <circle cx="11" cy="19" r="3.2" fill="#FFFFFF" stroke="#2D2424" strokeWidth="1.8" />
            <rect
              x="14"
              y="2"
              width="22"
              height="15"
              rx="7.5"
              fill="#FFFFFF"
              stroke="#2D2424"
              strokeWidth="2"
            />
            <circle cx="20.5" cy="9.5" r="1.5" fill={accentColor} />
            <circle cx="25" cy="9.5" r="1.5" fill={accentColor} />
            <circle cx="29.5" cy="9.5" r="1.5" fill={accentColor} />
          </svg>
        </div>
      );

    case 'humMusic':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-pop absolute -top-3 -right-4 pointer-events-none"
        >
          <svg width="28" height="26" viewBox="0 0 28 26" fill="none">
            <path
              d="M11 19V7L23 4V16"
              stroke="#2D2424"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <ellipse cx="8.2" cy="19.5" rx="3.4" ry="2.6" fill={accentColor} stroke="#2D2424" strokeWidth="2" />
            <ellipse cx="20.2" cy="16.5" rx="3.4" ry="2.6" fill={secondaryColor} stroke="#2D2424" strokeWidth="2" />
          </svg>
        </div>
      );

    case 'inspectBoard':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-gentle absolute -top-2 -right-3 pointer-events-none"
        >
          <span
            className="inline-flex h-6 w-6 items-center justify-center font-display text-xs font-extrabold text-[#2D2424] border-2 border-[#2D2424]"
            style={{ backgroundColor: secondaryColor }}
          >
            !
          </span>
        </div>
      );

    case 'shyFidget':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-gentle absolute top-4 -left-4 pointer-events-none"
        >
          <svg width="24" height="16" viewBox="0 0 24 16" fill="none">
            <path d="M5 13L9 3" stroke="#FB7185" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M11 13L15 3" stroke="#FB7185" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M17 13L21 3" stroke="#FB7185" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
        </div>
      );

    case 'dozeOff':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-pop absolute -top-3 -right-5 pointer-events-none"
        >
          <span
            className="inline-block font-mono-tech text-xs font-extrabold bg-white border-2 border-[#2D2424] px-1.5 py-0.5 leading-none"
            style={{ color: accentColor }}
          >
            zZz
          </span>
        </div>
      );

    case 'smugNod':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-gentle absolute -top-2 -left-4 pointer-events-none"
        >
          <svg width="26" height="24" viewBox="0 0 26 24" fill="none">
            <path
              d="M11 3L13.1 8.4L18.5 10.5L13.1 12.6L11 18L8.9 12.6L3.5 10.5L8.9 8.4L11 3Z"
              fill={accentColor}
              stroke="#2D2424"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <circle cx="21" cy="6" r="2.2" fill={secondaryColor} stroke="#2D2424" strokeWidth="1.5" />
          </svg>
        </div>
      );

    case 'sipDrink':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-pop absolute top-0 -right-5 pointer-events-none flex items-center gap-0.5"
        >
          <svg width="26" height="24" viewBox="0 0 26 24" fill="none">
            <circle cx="8" cy="17" r="2.6" fill="#EC4899" stroke="#2D2424" strokeWidth="1.6" />
            <circle cx="15" cy="11" r="3.4" fill="#FBCFE8" stroke="#2D2424" strokeWidth="1.6" />
            <path
              d="M21 3L22.2 6.2L25.4 7.4L22.2 8.6L21 11.8L19.8 8.6L16.6 7.4L19.8 6.2L21 3Z"
              fill="#F472B6"
              stroke="#2D2424"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      );

    case 'tipsySway':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-gentle absolute top-0 -right-6 pointer-events-none"
        >
          <svg width="32" height="24" viewBox="0 0 32 24" fill="none">
            <path
              d="M6 15C8 10 12 10 14 14C16 18 20 18 22 13"
              stroke="#EC4899"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <circle cx="26" cy="7" r="3" fill="#F9A8D4" stroke="#2D2424" strokeWidth="1.6" />
          </svg>
        </div>
      );

    case 'drunkStagger':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-gentle absolute top-0 -right-9 pointer-events-none flex items-center gap-0.5"
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            className="animate-dizzy-spin shrink-0"
          >
            <path
              d="M12 12C12 10.6 13.4 9.8 14.5 10.6C15.9 11.6 15.5 14 13.8 14.9C11.5 16.1 8.6 14.6 8.2 12C7.7 8.6 10.8 5.9 14.2 6.3C18.2 6.8 20.6 10.9 19.6 14.8"
              stroke="#DB2777"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
          <span className="font-mono-tech text-[10px] font-bold text-[#DB2777] bg-white border border-[#DB2777]/50 px-1 py-0.5 leading-none">
            *hic*
          </span>
        </div>
      );

    case 'skullCoin':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-pop absolute top-0 -right-5 pointer-events-none"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="12" r="9.5" fill="#18181B" stroke="#EC4899" strokeWidth="2.2" />
            <circle cx="9.2" cy="11" r="1.6" fill="#FBCFE8" />
            <circle cx="14.8" cy="11" r="1.6" fill="#FBCFE8" />
            <path d="M9.5 15.5H14.5" stroke="#FBCFE8" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </div>
      );

    case 'waveHello':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-pop absolute -top-2 -right-5 pointer-events-none flex items-center gap-0.5"
        >
          <svg width="26" height="24" viewBox="0 0 26 24" fill="none">
            <path
              d="M13 20.5C13 20.5 4 14.5 4 8.5C4 5.5 6.4 3.5 9 3.5C10.8 3.5 12.2 4.5 13 5.8C13.8 4.5 15.2 3.5 17 3.5C19.6 3.5 22 5.5 22 8.5C22 14.5 13 20.5 13 20.5Z"
              fill="#F472B6"
              stroke="#2D2424"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      );

    case 'sadPout':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-gentle absolute -top-2 -right-4 pointer-events-none"
        >
          <svg width="20" height="24" viewBox="0 0 20 24" fill="none">
            <path
              d="M10 2C10 2 16 10.5 16 14.8C16 18.4 13.3 21 10 21C6.7 21 4 18.4 4 14.8C4 10.5 10 2 10 2Z"
              fill="#93C5FD"
              stroke="#2D2424"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <circle cx="8" cy="14.5" r="1.5" fill="#FFFFFF" />
          </svg>
        </div>
      );

    case 'joyHop':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-pop absolute -top-3 -right-5 pointer-events-none"
        >
          <svg width="28" height="24" viewBox="0 0 28 24" fill="none">
            <path
              d="M10 3L12.1 8.4L17.5 10.5L12.1 12.6L10 18L7.9 12.6L2.5 10.5L7.9 8.4L10 3Z"
              fill="#F472B6"
              stroke="#2D2424"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <path
              d="M21 11L22.2 14.2L25.4 15.4L22.2 16.6L21 19.8L19.8 16.6L16.6 15.4L19.8 14.2L21 11Z"
              fill="#FDE68A"
              stroke="#2D2424"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      );

    case 'usagiYaha':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-pop absolute -top-3 -right-9 pointer-events-none flex items-center gap-0.5"
        >
          <span className="font-display text-[10px] font-extrabold text-[#92400E] bg-[#FEF3C7] border-2 border-[#2D2424] px-1.5 py-0.5 leading-none">
            YAHA!
          </span>
        </div>
      );

    case 'usagiSquish':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-gentle absolute -top-2 -right-5 pointer-events-none"
        >
          <span className="inline-block font-mono-tech text-[11px] font-extrabold text-[#92400E] bg-[#FFFBEB] border-2 border-[#2D2424] px-1.5 py-0.5 leading-none">
            ~zZ
          </span>
        </div>
      );

    case 'calmBreathe':
    default:
      return null;
  }
};

export const ChibiAnimeActor: React.FC<ChibiAnimeActorProps> = React.memo(({
  user,
  isSelf,
  spatialStore,
  cutoutSprites,
  userReactions,
  billboardTransform,
  characterLayerOffset = 0,
  isTargeted = false,
  isSelectedByTeacher = false,
  canTeacherTarget = false,
  isTeleporting = false,
  isCastingSummon = false,
  activeChatBubble = null,
  onSelectActor,
  onToggleTarget,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [liveMotion, setLiveMotion] = useState<{ facing: 'left' | 'right'; isMoving: boolean }>(() => ({
    facing: user.facing,
    isMoving: user.isMoving,
  }));

  useEffect(() => {
    const el = rootRef.current;
    spatialStore.registerActorElement(user.id, el, (facing, isMoving) => {
      setLiveMotion((prev) =>
        prev.facing === facing && prev.isMoving === isMoving ? prev : { facing, isMoving }
      );
    });
    return () => {
      spatialStore.registerActorElement(user.id, null);
    };
  }, [spatialStore, user.id]);

  const character = getChibiById(user.avatarId);
  const idleKind: IdleAnimationKind = user.idleVariant ?? 'calmBreathe';
  const idleMeta = getIdleMeta(idleKind);
  const drunkLevel = user.drunkLevel ?? 0;

  const latestReaction = userReactions.length > 0 ? userReactions[userReactions.length - 1] : null;
  const activeReactionOption = latestReaction
    ? getReactionOptionById(latestReaction.reactionId)
    : null;

  const effectivePoseIdle: IdleAnimationKind = activeReactionOption
    ? activeReactionOption.linkedIdle
    : idleKind;

  const isMoving = liveMotion.isMoving;
  const facing = liveMotion.facing;
  const [walkFrameIdx, setWalkFrameIdx] = useState(0);

  useEffect(() => {
    const frames = character.walkSprites;
    const stepCount =
      frames && frames.length > 1
        ? frames.length
        : character.walkAlternateMirror
        ? 2
        : 0;
    if (!isMoving || stepCount <= 1) {
      setWalkFrameIdx(0);
      return;
    }
    const intervalMs = character.walkFrameIntervalMs ?? 175;
    const id = window.setInterval(() => {
      setWalkFrameIdx((prev) => (prev + 1) % stepCount);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [isMoving, character.walkSprites, character.walkFrameIntervalMs, character.walkAlternateMirror]);

  const rawSpriteUrl = getCharacterSpriteForIdle(
    character,
    effectivePoseIdle,
    isMoving,
    drunkLevel,
    walkFrameIdx
  );
  const [onDemandCutout, setOnDemandCutout] = useState<Record<string, string>>({});
  const resolvedCutout =
    cutoutSprites[rawSpriteUrl] ??
    onDemandCutout[rawSpriteUrl] ??
    getCachedTransparentSpriteUrl(rawSpriteUrl);

  useEffect(() => {
    if (resolvedCutout) return;
    let active = true;
    getTransparentSpriteUrl(rawSpriteUrl).then((cutoutUrl) => {
      if (!active || !cutoutUrl) return;
      setOnDemandCutout((prev) =>
        prev[rawSpriteUrl] === cutoutUrl ? prev : { ...prev, [rawSpriteUrl]: cutoutUrl }
      );
    });
    return () => {
      active = false;
    };
  }, [rawSpriteUrl, resolvedCutout]);

  const spriteSrc =
    resolvedCutout ??
    cutoutSprites[character.image] ??
    onDemandCutout[character.image] ??
    getCachedTransparentSpriteUrl(character.image) ??
    rawSpriteUrl;

  const isSpeaking = user.isMicOn && user.audioLevel > 0.08;
  const isDrunkWalking = Boolean(isMoving && drunkLevel >= 3);
  const hasLegWalkRig = Boolean(isMoving && character.legRig && !isDrunkWalking);
  const motionClass = isMoving
    ? isDrunkWalking
      ? 'animate-chibi-drunk-walk'
      : character.walkMotionClass
      ? character.walkMotionClass
      : hasLegWalkRig
      ? 'animate-chibi-walk-body'
      : 'animate-chibi-walk'
    : activeReactionOption
    ? activeReactionOption.animationClass
    : idleMeta.cssClass;
  const flipSprite = shouldFlipSprite(facing, character.defaultFacing);
  const alternateStepMirror = Boolean(
    isMoving && !isDrunkWalking && character.walkAlternateMirror && walkFrameIdx % 2 === 1
  );
  const effectiveFlipSprite = flipSprite !== alternateStepMirror;

  // Show comic anime emote for active reaction, drunk/drinking state, OR explicitly selected manual idle pose
  const isDrinkingOrDrunkPose =
    effectivePoseIdle === 'sipDrink' ||
    effectivePoseIdle === 'tipsySway' ||
    effectivePoseIdle === 'drunkStagger';
  const showIdleEmote =
    isDrunkWalking ||
    (!isMoving && (Boolean(activeReactionOption) || !user.isAutoIdle || isDrinkingOrDrunkPose));

  const emoteToDisplay: IdleAnimationKind = isDrunkWalking ? 'drunkStagger' : effectivePoseIdle;

  const legRig = character.legRig;
  const initialPos = spatialStore.getActorPosition(user.id) ?? { x: user.x, y: user.y };

  return (
    <div
      ref={rootRef}
      data-testid={`chibi-avatar-${isSelf ? 'self' : user.id}`}
      data-is-self={isSelf ? 'true' : 'false'}
      data-is-moving={isMoving ? 'true' : 'false'}
      data-world-x={Math.round(initialPos.x)}
      data-world-y={Math.round(initialPos.y)}
      data-idle-variant={
        isMoving
          ? isDrunkWalking
            ? 'drunk-walk'
            : 'walk'
          : activeReactionOption
          ? `reaction:${activeReactionOption.id}`
          : idleKind
      }
      data-character-id={character.id}
      data-drunk-level={drunkLevel}
      data-drunk-walk={isDrunkWalking ? 'true' : 'false'}
      data-facing={facing}
      data-sprite-flipped={effectiveFlipSprite ? 'true' : 'false'}
      data-walk-step={isMoving ? walkFrameIdx : 0}
      data-targeted={isTargeted ? 'true' : 'false'}
      data-teleporting={isTeleporting ? 'true' : 'false'}
      data-leg-walk={hasLegWalkRig ? 'true' : 'false'}
      className="absolute top-0 left-0 pointer-events-none will-change-transform"
      style={{
        transform: `translate3d(${initialPos.x}px, ${initialPos.y}px, 0) translate(-50%, -100%)`,
        zIndex: Math.max(1, computeDepthZIndex(initialPos.y) + characterLayerOffset),
        contain: 'layout style',
      }}
    >
      {/* Lightweight GPU Footstep Dust Puffs trailing behind heels while walking */}
      {isMoving && (
        <div
          aria-hidden="true"
          data-testid={`chibi-dust-${isSelf ? 'self' : user.id}`}
          className="pointer-events-none absolute left-1/2 bottom-0.5 z-[1]"
          style={{
            transform: facing === 'right' ? 'translateX(-22px)' : 'translateX(14px)',
          }}
        >
          <span
            className="animate-chibi-dust-a absolute block h-2.5 w-2.5 rounded-full bg-slate-400/45"
            style={{
              ['--dust-dir' as string]: facing === 'right' ? '-14px' : '14px',
            }}
          />
          <span
            className="animate-chibi-dust-b absolute block h-2 w-2 rounded-full bg-slate-300/55"
            style={{
              ['--dust-dir' as string]: facing === 'right' ? '-18px' : '18px',
            }}
          />
        </div>
      )}

      {/* Conditional Speaking Pulse / Teacher Target Ring */}
      {(isSpeaking || isTargeted) && (
        <div className="absolute left-1/2 bottom-0 -translate-x-1/2 translate-y-1/2 w-11 h-2.5 flex items-center justify-center z-[1]">
          {isSpeaking && (
            <div
              className="absolute -inset-x-3 -inset-y-2 rounded-full border-2 opacity-75 transition-transform duration-100"
              style={{
                borderColor: '#2563EB',
                transform: `scale(${1 + user.audioLevel * 0.45})`,
              }}
            />
          )}

          {/* Colored ring appears ONLY when Teacher explicitly targets this character */}
          {isTargeted && (
            <div
              data-testid={`target-ring-${isSelf ? 'self' : user.id}`}
              aria-hidden="true"
              className="animate-target-ring absolute -inset-x-2.5 -inset-y-1.5 rounded-full border-[2.5px]"
              style={{
                borderColor: character.accentColor,
                boxShadow: `0 0 0 3px ${character.accentColor}33`,
              }}
            />
          )}
        </div>
      )}

      {/* Arcane Magic Circle Summon Ritual / Arrival Circle */}
      {(isCastingSummon || isTeleporting) && (
        <div
          data-testid={`magic-circle-${isSelf ? 'self' : user.id}`}
          aria-hidden="true"
          className="animate-magic-circle-fade pointer-events-none absolute left-1/2 bottom-1 z-[1] w-44 h-44 flex items-center justify-center"
        >
          <svg
            viewBox="0 0 200 200"
            className="w-full h-full drop-shadow-[0_0_10px_rgba(37,99,235,0.45)]"
            style={{ transform: 'scaleY(0.42)' }}
          >
            <g className="animate-magic-circle-outer">
              <circle
                cx="100"
                cy="100"
                r="92"
                fill="rgba(37,99,235,0.08)"
                stroke="#2563EB"
                strokeWidth="2.5"
              />
              <circle
                cx="100"
                cy="100"
                r="82"
                fill="none"
                stroke="#2563EB"
                strokeWidth="1.5"
                strokeDasharray="8 5"
              />
              <polygon
                points="100,14 174,142 26,142"
                fill="none"
                stroke="#2563EB"
                strokeWidth="2"
              />
              <polygon
                points="100,186 26,58 174,58"
                fill="none"
                stroke="#FACC15"
                strokeWidth="1.8"
              />
            </g>
            <g className="animate-magic-circle-inner">
              <circle
                cx="100"
                cy="100"
                r="52"
                fill="rgba(250,204,21,0.12)"
                stroke="#111827"
                strokeWidth="1.8"
                strokeDasharray="4 4"
              />
              <polygon
                points="100,52 142,100 100,148 58,100"
                fill="none"
                stroke="#2563EB"
                strokeWidth="2"
              />
              <circle cx="100" cy="100" r="14" fill="rgba(37,99,235,0.22)" stroke="#2563EB" strokeWidth="2" />
            </g>
          </svg>
        </div>
      )}

      {/* Instant Teleport Light-Beam Arrival FX */}
      {isTeleporting && (
        <div
          data-testid={`teleport-beam-${isSelf ? 'self' : user.id}`}
          aria-hidden="true"
          className="animate-teleport-beam pointer-events-none absolute left-1/2 bottom-0 z-30 w-16 h-44"
          style={{
            background:
              'linear-gradient(to top, rgba(37,99,235,0.68) 0%, rgba(250,204,21,0.45) 48%, rgba(37,99,235,0) 100%)',
          }}
        >
          <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-2 bg-white/85" />
        </div>
      )}

      {/* Billboarded Upright Anime Chibi Container */}
      <div
        className="relative flex flex-col items-center origin-bottom"
        style={{ transform: billboardTransform }}
      >
        {/* 10-Second ANVA Black-Border Chat Bubble with 4 Animated Black L-Corners */}
        {activeChatBubble && (
          <div
            key={activeChatBubble.id}
            data-testid={`chat-bubble-${isSelf ? 'self' : user.id}`}
            className="animate-chat-bubble-in pointer-events-none absolute bottom-full mb-3 left-1/2 z-40 min-w-[96px] max-w-[230px] bg-white/95 border border-[#111827]/28 px-3 py-2 shadow-md"
          >
            {/* 4 Animated Black L-Corners mirroring ANVA Info Center style */}
            <span
              aria-hidden="true"
              className="animate-plaza-corner absolute -top-[1px] -left-[1px] h-2.5 w-2.5 border-t-2 border-l-2 border-[#111827]"
              style={{ '--corner-dx': '-2px', '--corner-dy': '-2px' } as React.CSSProperties}
            />
            <span
              aria-hidden="true"
              className="animate-plaza-corner absolute -top-[1px] -right-[1px] h-2.5 w-2.5 border-t-2 border-r-2 border-[#111827]"
              style={{ '--corner-dx': '2px', '--corner-dy': '-2px' } as React.CSSProperties}
            />
            <span
              aria-hidden="true"
              className="animate-plaza-corner absolute -bottom-[1px] -left-[1px] h-2.5 w-2.5 border-b-2 border-l-2 border-[#111827]"
              style={{ '--corner-dx': '-2px', '--corner-dy': '2px' } as React.CSSProperties}
            />
            <span
              aria-hidden="true"
              className="animate-plaza-corner absolute -bottom-[1px] -right-[1px] h-2.5 w-2.5 border-b-2 border-r-2 border-[#111827]"
              style={{ '--corner-dx': '2px', '--corner-dy': '2px' } as React.CSSProperties}
            />
            <p className="text-[11.5px] font-medium text-[#111827] leading-snug break-words text-center">
              {activeChatBubble.text}
            </p>
            <span
              aria-hidden="true"
              className="absolute left-1/2 -bottom-1.5 -translate-x-1/2 h-2.5 w-2.5 rotate-45 bg-white border-r border-b border-[#111827]/30"
            />
          </div>
        )}
        {/* Text-Only Floating Reaction Bursts (No Black Box, Crisp Readable Halo) */}
        {userReactions.map((rx) => {
          const rxMeta = getReactionOptionById(rx.reactionId);
          return (
            <div
              key={rx.id}
              data-testid={`reaction-burst-${rx.reactionId}`}
              className="animate-reaction-float absolute -top-9 left-1/2 z-30 whitespace-nowrap font-display text-sm font-extrabold tracking-tight"
              style={{
                color: rxMeta.color,
                textShadow:
                  '0 1px 0 #FFFFFF, 0 -1px 0 #FFFFFF, 1px 0 0 #FFFFFF, -1px 0 0 #FFFFFF, 0 2px 6px rgba(255,255,255,0.92)',
              }}
            >
              {rx.label}
            </div>
          );
        })}

        {/* Floating Teacher Target Action Button when selected on the board */}
        {canTeacherTarget && isSelectedByTeacher && (
          <div
            data-board-interactive="true"
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto absolute -top-9 left-1/2 -translate-x-1/2 z-40"
          >
            <button
              type="button"
              data-testid="teacher-target-btn"
              onClick={(e) => {
                e.stopPropagation();
                onToggleTarget?.(user.id);
              }}
              className={`h-7 px-2.5 flex items-center gap-1 text-[11px] font-bold shadow-lg border whitespace-nowrap transition-colors ${
                isTargeted
                  ? 'bg-[#FACC15] text-[#111827] border-[#111827] hover:bg-yellow-300'
                  : 'bg-[#111827] text-white border-[#FACC15] hover:bg-slate-800'
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" />
              <span>{isTargeted ? 'Bỏ Target' : 'Target'}</span>
            </button>
          </div>
        )}

        {/* Plain Black Nameplate (No Background Box, No Border) */}
        <div className="mb-0.5 flex items-center gap-1 text-xs font-display font-bold text-[#111827] whitespace-nowrap leading-none">
          <span>{user.name}</span>
          {user.isMicOn && <Mic className="h-3 w-3 text-[#2563EB] shrink-0" />}
        </div>

        {/* Character Sprite + Optional Reaction/Manual-Idle Emote */}
        <div
          data-board-interactive={canTeacherTarget ? 'true' : undefined}
          onClick={
            canTeacherTarget
              ? (e) => {
                  e.stopPropagation();
                  onSelectActor?.(user.id);
                }
              : undefined
          }
          title={canTeacherTarget ? `Chọn ${user.name} để Target` : undefined}
          className={`relative ${canTeacherTarget ? 'pointer-events-auto cursor-pointer' : ''} ${
            isTeleporting ? 'animate-teleport-arrive' : ''
          }`}
        >
          {showIdleEmote && (
            <AnimeIdleEmote
              idleKind={emoteToDisplay}
              accentColor={character.accentColor}
              secondaryColor={character.secondaryColor}
            />
          )}

          {/* Shape-Matched Silhouette Cast Shadow + Tight Ground Contact Shadow hugging the character's feet/belly */}
          <div
            data-testid={`chibi-shadow-${isSelf ? 'self' : user.id}`}
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-0 flex items-end justify-center ${
              isMoving ? 'animate-chibi-shadow-walk' : ''
            }`}
            style={{
              bottom: character.shadowConfig.liftPx,
              zIndex: 0,
            }}
          >
            {/* Tight contact occlusion ellipse directly under paws/feet */}
            <div
              className="absolute left-1/2 rounded-full"
              style={{
                bottom: -2,
                width: character.shadowConfig.contactWidth,
                height: character.shadowConfig.contactHeight,
                transform: 'translateX(-50%)',
                background:
                  'radial-gradient(ellipse at 50% 50%, rgba(15, 23, 42, 0.24) 0%, rgba(15, 23, 42, 0.11) 52%, rgba(15, 23, 42, 0) 78%)',
              }}
            />
            {/* Projected silhouette shadow matching this character's exact contour */}
            <img
              src={spriteSrc}
              alt=""
              aria-hidden="true"
              draggable={false}
              className="w-28 h-28 object-contain select-none"
              style={{
                filter: 'brightness(0) blur(1.8px)',
                opacity: character.shadowConfig.castOpacity,
                transformOrigin: 'center bottom',
                transform: `translate3d(${character.shadowConfig.castShiftX}px, 2px, 0) skewX(${character.shadowConfig.castSkewDeg}deg) scaleY(${character.shadowConfig.castScaleY}) scaleX(${effectiveFlipSprite ? -1 : 1})`,
              }}
            />
          </div>

          <div
            className={`relative z-[2] w-28 h-28 flex items-end justify-center will-change-transform ${motionClass}`}
            style={{ backfaceVisibility: 'hidden' }}
          >
            {hasLegWalkRig && legRig ? (
              <div
                className="relative w-full h-full"
                style={{
                  transform: flipSprite ? 'scaleX(-1)' : 'scaleX(1)',
                }}
              >
                {/* Left leg animated stride */}
                <img
                  src={spriteSrc}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  draggable={false}
                  decoding="async"
                  className="animate-chibi-leg-left absolute inset-0 w-full h-full object-contain will-change-transform"
                  style={{
                    clipPath: `polygon(${legRig.leftX}% ${legRig.hipY - 1}%, ${legRig.splitX}% ${legRig.hipY - 1}%, ${legRig.splitX}% 100%, ${legRig.leftX}% 100%)`,
                    transformOrigin: `${(legRig.leftX + legRig.splitX) / 2}% ${legRig.hipY}%`,
                    backfaceVisibility: 'hidden',
                  }}
                />
                {/* Right leg animated opposite-phase stride */}
                <img
                  src={spriteSrc}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  draggable={false}
                  decoding="async"
                  className="animate-chibi-leg-right absolute inset-0 w-full h-full object-contain will-change-transform"
                  style={{
                    clipPath: `polygon(${legRig.splitX}% ${legRig.hipY - 1}%, ${legRig.rightX}% ${legRig.hipY - 1}%, ${legRig.rightX}% 100%, ${legRig.splitX}% 100%)`,
                    transformOrigin: `${(legRig.splitX + legRig.rightX) / 2}% ${legRig.hipY}%`,
                    backfaceVisibility: 'hidden',
                  }}
                />
                {/* Upper torso, coat, head, hair & tail swaying naturally above the stepping legs */}
                <img
                  src={spriteSrc}
                  alt={`Nhân vật ${user.name}`}
                  referrerPolicy="no-referrer"
                  draggable={false}
                  decoding="async"
                  className="animate-chibi-torso-walk absolute inset-0 w-full h-full object-contain will-change-transform"
                  style={{
                    clipPath: `polygon(0% 0%, 100% 0%, 100% 100%, ${legRig.rightX}% 100%, ${legRig.rightX - 1}% ${legRig.hipY}%, ${legRig.leftX + 1}% ${legRig.hipY}%, ${legRig.leftX}% 100%, 0% 100%)`,
                    backfaceVisibility: 'hidden',
                  }}
                />
              </div>
            ) : (
              <img
                src={spriteSrc}
                alt={`Nhân vật ${user.name}`}
                referrerPolicy="no-referrer"
                draggable={false}
                decoding="async"
                className="w-full h-full object-contain"
                style={{
                  transform: effectiveFlipSprite ? 'scaleX(-1)' : 'scaleX(1)',
                  backfaceVisibility: 'hidden',
                }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
});

ChibiAnimeActor.displayName = 'ChibiAnimeActor';
