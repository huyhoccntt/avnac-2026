import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, LayoutTemplate, Mic, Paintbrush } from 'lucide-react';
import {
  getCharacterSpriteForIdle,
  getCharacterDisplayScale,
  getChibiById,
  shouldFlipSprite,
} from '../data/chibiRoster';
import { getReactionOptionById } from '../data/reactions';
import { getEasterEgg } from '../data/easterEggs';
import { ChatMessage, ChibiUser, IdleAnimationKind, ReactionBurst } from '../types/board';
import {
  buildGradientTextInlineStyle,
  DEFAULT_NOTRI_STYLE,
  hasNotriAccess,
  getNotriNameFontFamily,
} from '../utils/notriLogic';
import { AdminBadge } from './RoleBadges';
import { getAngryAnimationForCharacter, getIdleMeta, getReactionIdle, getIdleVariantsForCharacter } from '../utils/chibiIdleMachine';
import { ActiveCoupleEvent, getCoupleInteractionMeta } from '../utils/coupleInteractions';
import { getCachedTransparentSpriteUrl, getTransparentSpriteUrl } from '../utils/spriteCutout';
import {
  OWL_BLACK_CAT_WALK_FRAMES,
  OWL_BLACK_CAT_WALK_FRAME_MS,
  preloadOwlBlackCatWalk,
} from '../utils/owlBlackCatWalk';
import {
  getCachedWalkCycleFrames,
  getOrGenerateWalkCycleFrames,
  getWalkCycleStyleForCharacter,
  getWalkFrameIntervalMs,
} from '../utils/walkCycleSpriteGen';
import { computeDepthZIndex } from '../utils/worldCollision';
import type { WorldSpatialStore } from '../utils/worldSpatialStore';
import { WalkSprite, walkDurationSeconds } from './WalkSprite';
import { getHighestSpriteVisualTopPx, getSpriteVisualTopPx } from '../utils/spriteVisualTop';

const reducedMotionQuery = '(prefers-reduced-motion: reduce)';
const NAMEPLATE_LIFTING_POSES = new Set<IdleAnimationKind>([
  'joyHop', 'usagiYaha', 'mikuExcited', 'herstamFairy', 'v1Robot', 'larvaGasp',
  'rukiaIceDance', 'kick',
]);
function subscribeToReducedMotion(callback: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const media = window.matchMedia(reducedMotionQuery);
  media.addEventListener('change', callback);
  return () => media.removeEventListener('change', callback);
}
function getReducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.(reducedMotionQuery).matches);
}
function getServerReducedMotion(): boolean {
  return false;
}

interface ChibiAnimeActorProps {
  onOpenPlayerMenu?: (userId: string, x: number, y: number) => void;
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
  easterCelebration?: { eggId: string; xpReward: number; at: number } | null;
  activeChatBubble?: ChatMessage | null;
  activeCoupleEvent?: ActiveCoupleEvent | null;
  couplePartnerX?: number | null;
  onSelectActor?: (userId: string) => void;
  onToggleTarget?: (userId: string) => void;
  onSpectateProUser?: (userId: string) => void;
}

/**
 * Hand-drawn thick-ink SVG anime comic emotes inspired by Arknights & Blue Archive dorm chibis.
 * Mark motion-only states without duplicating character artwork.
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

    case 'kick':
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

    case 'rage':
    case 'angry':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-pop absolute -top-3 -right-5 pointer-events-none flex items-center gap-0.5"
        >
          <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
            <path
              d="M9 4C9 8.5 7.5 10 3 10"
              stroke="#DC2626"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <path
              d="M17 4C17 8.5 18.5 10 23 10"
              stroke="#DC2626"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <path
              d="M9 22C9 17.5 7.5 16 3 16"
              stroke="#DC2626"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <path
              d="M17 22C17 17.5 18.5 16 23 16"
              stroke="#DC2626"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
        </div>
      );

    case 'owlFlop':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-gentle absolute -top-2 -left-4 pointer-events-none flex flex-col gap-1"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-sky-400 border border-[#2D2424]" />
          <span className="h-1.5 w-1.5 rounded-full bg-sky-400 border border-[#2D2424]" />
          <span className="h-1.5 w-1.5 rounded-full bg-sky-400 border border-[#2D2424]" />
        </div>
      );

    case 'owlStare':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-gentle absolute -top-2 -right-5 pointer-events-none"
        >
          <span className="inline-block font-mono-tech text-[10px] font-extrabold text-[#111827] bg-[#FEF08A] border-2 border-[#2D2424] px-1 py-0.5 leading-none">
            O_O
          </span>
        </div>
      );

    case 'owlPaperBag':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-gentle absolute -top-2 -right-4 pointer-events-none"
        >
          <span className="inline-block font-display text-[11px] font-extrabold text-[#78350F] bg-[#FEF3C7] border-2 border-[#2D2424] px-1.5 py-0.5 leading-none">
            ?
          </span>
        </div>
      );

    case 'owlFoodBowl':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-pop absolute -top-3 -right-6 pointer-events-none"
        >
          <span className="inline-block font-display text-[10px] font-extrabold text-[#BE123C] bg-[#FFE4E6] border-2 border-[#2D2424] px-1.5 py-0.5 leading-none">
            MEOW!
          </span>
        </div>
      );

    case 'owlBellyUp':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-gentle absolute -top-2 -right-5 pointer-events-none"
        >
          <span className="inline-block font-mono-tech text-[10px] font-extrabold text-[#111827] bg-white border-2 border-[#2D2424] px-1 py-0.5 leading-none">
            ~nya
          </span>
        </div>
      );

    case 'owlLoveHeart':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-pop absolute -top-3 left-1/2 -translate-x-1/2 pointer-events-none"
        >
          <svg width="24" height="22" viewBox="0 0 26 24" fill="none">
            <path
              d="M13 20.5C13 20.5 4 14.5 4 8.5C4 5.5 6.4 3.5 9 3.5C10.8 3.5 12.2 4.5 13 5.8C13.8 4.5 15.2 3.5 17 3.5C19.6 3.5 22 5.5 22 8.5C22 14.5 13 20.5 13 20.5Z"
              fill="#FB7185"
              stroke="#2D2424"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      );

    case 'owlCryFlood':
    case 'v1Cry':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-pop absolute -top-3 -right-5 pointer-events-none flex items-center gap-0.5"
        >
          <svg width="16" height="22" viewBox="0 0 16 22" fill="none">
            <path
              d="M8 2C8 2 14 10.2 14 14.2C14 17.5 11.3 20 8 20C4.7 20 2 17.5 2 14.2C2 10.2 8 2 8 2Z"
              fill="#38BDF8"
              stroke="#2D2424"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <circle cx="6.2" cy="14" r="1.4" fill="#FFFFFF" />
          </svg>
          <span className="font-display text-[10px] font-extrabold text-[#0369A1] bg-[#E0F2FE] border-2 border-[#2D2424] px-1 py-0.5 leading-none">
            T_T
          </span>
        </div>
      );

    case 'v1Robot':
    case 'larvaWiggle':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-pop absolute -top-3 -right-7 pointer-events-none"
        >
          <span className="inline-block font-mono-tech text-[10px] font-extrabold text-[#FACC15] bg-[#1E3A8A] border-2 border-[#111827] px-1.5 py-0.5 leading-none">
            V1·ON
          </span>
        </div>
      );

    case 'larvaGasp':
      return (
        <div
          aria-hidden="true"
          className="animate-anime-emote-pop absolute -top-3 -right-5 pointer-events-none"
        >
          <span className="inline-block font-display text-[11px] font-extrabold text-[#111827] bg-white border-2 border-[#2D2424] px-1.5 py-0.5 leading-none">
            ?!
          </span>
        </div>
      );

    case 'herstamBow':
      return (
        <div aria-hidden="true" className="animate-anime-emote-pop absolute -top-2 -right-5 pointer-events-none">
          <span className="inline-block font-display text-[10px] font-extrabold text-[#EC4899] bg-pink-50 border-2 border-[#2D2424] px-1.5 py-0.5 leading-none">
            blep~
          </span>
        </div>
      );

    case 'herstamSaiyan':
      return (
        <div aria-hidden="true" className="animate-anime-emote-pop absolute -top-2 -right-6 pointer-events-none">
          <span className="inline-block font-display text-[11px] font-black text-[#B45309] bg-[#FEF08A] border-2 border-[#2D2424] px-1.5 py-0.5 leading-none">
            AAAA!!
          </span>
        </div>
      );

    case 'herstamFairy':
      return (
        <div aria-hidden="true" className="animate-anime-emote-gentle absolute -top-3 -right-5 pointer-events-none">
          <svg width="26" height="24" viewBox="0 0 26 24" fill="none">
            <path
              d="M13 2L15.4 8.6L22 11L15.4 13.4L13 20L10.6 13.4L4 11L10.6 8.6L13 2Z"
              fill="#FDE047"
              stroke="#2D2424"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      );

    case 'herstamNerd':
      return (
        <div aria-hidden="true" className="animate-anime-emote-gentle absolute -top-3 -right-7 pointer-events-none">
          <span className="inline-block font-mono-tech text-[10px] font-extrabold text-[#1E293B] bg-white border-2 border-[#2D2424] px-1.5 py-0.5 leading-none">
            ACTUALLY
          </span>
        </div>
      );

    case 'herstamSip':
      return (
        <div aria-hidden="true" className="animate-anime-emote-pop absolute -top-3 -right-5 pointer-events-none">
          <span className="inline-block font-display text-[10px] font-extrabold text-[#0284C7] bg-sky-50 border-2 border-[#2D2424] px-1.5 py-0.5 leading-none">
            slurp~
          </span>
        </div>
      );

    case 'rukiaSeductive':
      return (
        <div aria-hidden="true" className="animate-anime-emote-gentle absolute -top-3 -right-5 pointer-events-none flex items-center gap-1">
          <svg width="24" height="22" viewBox="0 0 24 22" fill="none">
            <path
              d="M12 19S4 13.4 4 8.2C4 5.5 6.1 3.5 8.6 3.5C10.1 3.5 11.4 4.3 12 5.4C12.6 4.3 13.9 3.5 15.4 3.5C17.9 3.5 20 5.5 20 8.2C20 13.4 12 19 12 19Z"
              fill="#F472B6"
              stroke="#2D2424"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      );

    case 'rukiaIceDance':
      return (
        <div aria-hidden="true" className="animate-anime-emote-gentle absolute -top-3 -right-5 pointer-events-none">
          <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
            <path d="M13 3V23M4.5 8L21.5 18M21.5 8L4.5 18" stroke="#38BDF8" strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="13" cy="13" r="3" fill="#E0F2FE" stroke="#0284C7" strokeWidth="1.6" />
          </svg>
        </div>
      );

    case 'rukiaChappy':
      return (
        <div aria-hidden="true" className="animate-anime-emote-pop absolute -top-3 -right-6 pointer-events-none">
          <span className="inline-block font-display text-[10px] font-extrabold text-[#111827] bg-white border-2 border-[#2D2424] px-1.5 py-0.5 leading-none">
            Chappy!
          </span>
        </div>
      );

    case 'tieuDatIris':
      return (
        <div aria-hidden="true" className="animate-anime-emote-gentle absolute -top-3 -right-6 pointer-events-none">
          <svg width="28" height="26" viewBox="0 0 28 26" fill="none">
            <path d="M14 3C16.5 6 16.5 9.8 14 13C11.5 9.8 11.5 6 14 3Z" fill="#6366F1" stroke="#1E1B4B" strokeWidth="1.6" />
            <path d="M14 13C10 11 6.5 12 6 15.2C9 16.5 12 15.4 14 13Z" fill="#818CF8" stroke="#1E1B4B" strokeWidth="1.6" />
            <path d="M14 13C18 11 21.5 12 22 15.2C19 16.5 16 15.4 14 13Z" fill="#818CF8" stroke="#1E1B4B" strokeWidth="1.6" />
            <circle cx="22" cy="6" r="2" fill="#FDE047" />
          </svg>
        </div>
      );

    case 'tieuDatSmirk':
    case 'tieuDatJacket':
      return (
        <div aria-hidden="true" className="animate-anime-emote-gentle absolute -top-2 -right-4 pointer-events-none">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
            <path
              d="M12 2L14.4 9.6L22 12L14.4 14.4L12 22L9.6 14.4L2 12L9.6 9.6L12 2Z"
              fill="#A5B4FC"
              stroke="#1E1B4B"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      );

    case 'mainNuTwirl':
    case 'mainNuBloom':
      return (
        <div aria-hidden="true" className="animate-anime-emote-gentle absolute -top-3 -right-5 pointer-events-none">
          <svg width="26" height="24" viewBox="0 0 26 24" fill="none">
            <path
              d="M12 3L14 8.5L19.5 10.5L14 12.5L12 18L10 12.5L4.5 10.5L10 8.5L12 3Z"
              fill="#FDE68A"
              stroke="#78350F"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <circle cx="21" cy="6" r="2.2" fill="#F9A8D4" stroke="#2D2424" strokeWidth="1.2" />
          </svg>
        </div>
      );

    case 'mainNuHeart':
      return (
        <div aria-hidden="true" className="animate-anime-emote-pop absolute -top-3 -right-5 pointer-events-none">
          <svg width="24" height="22" viewBox="0 0 24 22" fill="none">
            <path
              d="M12 18.5S4.5 13.5 4.5 8.4C4.5 5.8 6.5 4 8.8 4C10.2 4 11.4 4.8 12 5.9C12.6 4.8 13.8 4 15.2 4C17.5 4 19.5 5.8 19.5 8.4C19.5 13.5 12 18.5 12 18.5Z"
              fill="#FB7185"
              stroke="#2D2424"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      );

    case 'mikuHeart':
      return (
        <div aria-hidden="true" className="animate-anime-emote-pop absolute -top-3 -right-5 pointer-events-none flex items-center gap-0.5">
          <svg width="24" height="22" viewBox="0 0 24 22" fill="none">
            <path
              d="M12 18.5S4.5 13.5 4.5 8.4C4.5 5.8 6.5 4 8.8 4C10.2 4 11.4 4.8 12 5.9C12.6 4.8 13.8 4 15.2 4C17.5 4 19.5 5.8 19.5 8.4C19.5 13.5 12 18.5 12 18.5Z"
              fill="#EC4899"
              stroke="#2D2424"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      );

    case 'mikuDonut':
      return (
        <div aria-hidden="true" className="animate-anime-emote-gentle absolute -top-3 -right-5 pointer-events-none">
          <span className="inline-block font-display text-[10px] font-extrabold text-[#EC4899] bg-white border-2 border-[#2D2424] px-1.5 py-0.5 leading-none">
            yum~
          </span>
        </div>
      );

    case 'mikuExcited':
      return (
        <div aria-hidden="true" className="animate-anime-emote-pop absolute -top-3 -right-5 pointer-events-none">
          <span className="inline-block font-display text-[10.5px] font-extrabold text-[#E11D48] bg-pink-50 border-2 border-[#2D2424] px-1.5 py-0.5 leading-none">
            &gt;&lt;!
          </span>
        </div>
      );

    case 'mikuTease':
      return (
        <div aria-hidden="true" className="animate-anime-emote-gentle absolute -top-3 -right-5 pointer-events-none">
          <span className="inline-block font-display text-[10.5px] font-extrabold text-[#2563EB] bg-sky-50 border-2 border-[#2D2424] px-1.5 py-0.5 leading-none">
            :p
          </span>
        </div>
      );

    case 'calmBreathe':
    default:
      return null;
  }
};

/**
 * Dual-gun muzzle flash & bullet tracer sparks when V1 Ultra Kill transforms into Angry Shooting Robot.
 */
const V1GunfireOverlay: React.FC<{ flipSprite: boolean }> = ({ flipSprite }) => (
  <div
    data-testid="v1-gunfire-fx"
    aria-hidden="true"
    className="pointer-events-none absolute inset-0 z-[5]"
    style={{ transform: flipSprite ? 'scaleX(-1)' : 'scaleX(1)' }}
  >
    {/* Left heavy shotgun muzzle flash */}
    <svg
      width="32"
      height="32"
      viewBox="0 0 32 32"
      fill="none"
      className="animate-v1-muzzle-flash absolute -left-5 top-1"
    >
      <path
        d="M16 2L19 11L29 8L22 16L30 22L19 21L16 30L13 21L2 22L10 16L3 8L13 11L16 2Z"
        fill="#FACC15"
        stroke="#DC2626"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="16" cy="16" r="4.5" fill="#FFFFFF" />
    </svg>

    {/* Right revolver muzzle flash + bullet tracer streak */}
    <svg
      width="44"
      height="28"
      viewBox="0 0 44 28"
      fill="none"
      className="animate-v1-muzzle-flash absolute -right-9 top-6"
      style={{ animationDelay: '95ms' }}
    >
      <path
        d="M12 4L14.5 10.5L22 9L16.5 14L22 19L14.5 17.5L12 24L9.5 17.5L2 19L7.5 14L2 9L9.5 10.5L12 4Z"
        fill="#FACC15"
        stroke="#EA580C"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="14" r="3.5" fill="#FFFFFF" />
      <path d="M22 14H42" stroke="#FEF08A" strokeWidth="2.8" strokeLinecap="round" />
      <path d="M24 10H37" stroke="#FB923C" strokeWidth="1.4" strokeLinecap="round" opacity="0.85" />
    </svg>
  </div>
);

export const ChibiAnimeActor: React.FC<ChibiAnimeActorProps> = React.memo(({
  onOpenPlayerMenu,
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
  easterCelebration = null,
  activeChatBubble = null,
  activeCoupleEvent = null,
  couplePartnerX = null,
  onSelectActor,
  onToggleTarget,
  onSpectateProUser,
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
  const idleKind = getIdleVariantsForCharacter(character.id).find(v => v.id === user.idleVariant)?.id ?? 'calmBreathe';
  const drunkLevel = user.drunkLevel ?? 0;

  const latestReaction = userReactions.length > 0 ? userReactions[userReactions.length - 1] : null;
  const activeReactionOption = latestReaction
    ? getReactionOptionById(latestReaction.reactionId)
    : null;

  const effectivePoseIdle: IdleAnimationKind = activeReactionOption
    ? getReactionIdle(character.id, activeReactionOption)
    : idleKind;
  const idleMeta = getIdleMeta(effectivePoseIdle);

  const isMoving = liveMotion.isMoving;
  const facing = liveMotion.facing;
  const [walkFrameIdx, setWalkFrameIdx] = useState(0);
  const reducedMotion = React.useSyncExternalStore(
    subscribeToReducedMotion, getReducedMotion, getServerReducedMotion
  );
  const prevMovingRef = useRef(isMoving);
  const [isWormCrawling, setIsWormCrawling] = useState(false);

  // V1 Ultra Kill has a random chance to crawl like a Larva worm whenever starting a walk
  useEffect(() => {
    if (isMoving && !prevMovingRef.current) {
      if (character.wormCrawlChance && character.wormCrawlChance > 0) {
        setIsWormCrawling(Math.random() < character.wormCrawlChance);
      } else {
        setIsWormCrawling(false);
      }
    } else if (!isMoving) {
      setIsWormCrawling(false);
    }
    prevMovingRef.current = isMoving;
  }, [isMoving, character.id, character.wormCrawlChance]);

  // Owl Black Cat infinite flowing cry puddle: expands continuously up to +100px max extra spread
  const isOwlCryingFlood =
    character.id === 'owl_black_cat' && !isMoving && effectivePoseIdle === 'owlCryFlood';
  const [cryWaterExtraPx, setCryWaterExtraPx] = useState(0);

  useEffect(() => {
    if (!isOwlCryingFlood) {
      setCryWaterExtraPx(0);
      return;
    }
    setCryWaterExtraPx(8);
    const id = window.setInterval(() => {
      setCryWaterExtraPx((prev) => (prev >= 100 ? 100 : Math.min(100, Number((prev + 2.2).toFixed(1)))));
    }, 150);
    return () => window.clearInterval(id);
  }, [isOwlCryingFlood]);

  const isSpeaking = user.isMicOn && user.audioLevel > 0.08;
  const isDrunkWalking = Boolean(isMoving && drunkLevel >= 3);
  const hasQuadrupedRig = Boolean(isMoving && character.quadrupedLegRig && !isDrunkWalking);
  const hasLegWalkRig = Boolean(
    isMoving && character.legRig && !isDrunkWalking && !isWormCrawling && !hasQuadrupedRig
  );
  const angryProfile = getAngryAnimationForCharacter(character.id);
  const isV1BellySleep =
    !isMoving && character.id === 'v1_ultra_kill' && effectivePoseIdle === 'dozeOff';
  const isV1StandHips =
    !isMoving && character.id === 'v1_ultra_kill' && effectivePoseIdle === 'handsOnHips';

  const walkStyle = getWalkCycleStyleForCharacter(character, {
    isDrunkWalking,
    isWormCrawling,
  });
  const useOwlWalk = character.id === 'owl_black_cat' && walkStyle === 'quadruped';
  const authoredWalkFrames =
    !isDrunkWalking && !isWormCrawling && !hasQuadrupedRig && (character.walkSprites?.length ?? 0) > 1
      ? character.walkSprites
      : null;
  const hasDedicatedWalk = Boolean(isMoving && (authoredWalkFrames || character.walkSpriteSheet) &&
    !isDrunkWalking && !isWormCrawling && !hasQuadrupedRig);
  const reduceWalkMotion = reducedMotion && (useOwlWalk || hasDedicatedWalk);
  const sheetUrl = !isDrunkWalking && !isWormCrawling && !hasQuadrupedRig && !reducedMotion
    ? character.walkSpriteSheet : undefined;
  const walkSheet = isMoving ? sheetUrl : undefined;
  const walkDuration = walkDurationSeconds(character);
  useEffect(() => {
    if (useOwlWalk && !reducedMotion) preloadOwlBlackCatWalk();
  }, [useOwlWalk, reducedMotion]);

  useEffect(() => {
    if (reducedMotion || !authoredWalkFrames) return;
    for (const src of authoredWalkFrames) {
      const image = new Image();
      image.src = src;
    }
  }, [authoredWalkFrames, reducedMotion]);

  // Dedicated walk art bypasses the runtime rig so its authored poses stay intact.
  const walkSourceRawUrl =
    authoredWalkFrames
      ? authoredWalkFrames[0]
      : sheetUrl
      ? character.image
      : isMoving && isWormCrawling
      ? character.image
      : getCharacterSpriteForIdle(character, effectivePoseIdle, true, drunkLevel, 0);
  const [onDemandCutout, setOnDemandCutout] = useState<Record<string, string>>({});

  const rawSpriteUrl =
    isMoving && isWormCrawling
      ? character.image
      : reduceWalkMotion && hasDedicatedWalk
      ? getCharacterSpriteForIdle(character, effectivePoseIdle, false, drunkLevel, 0)
      : getCharacterSpriteForIdle(
          character,
          effectivePoseIdle,
          isMoving,
          drunkLevel,
          authoredWalkFrames ? walkFrameIdx % authoredWalkFrames.length : 0
        );
  const resolvedCutout =
    hasDedicatedWalk && !reduceWalkMotion
      ? rawSpriteUrl
      : cutoutSprites[rawSpriteUrl] ??
        onDemandCutout[rawSpriteUrl] ??
        getCachedTransparentSpriteUrl(rawSpriteUrl);
  const resolvedWalkCutout =
    authoredWalkFrames
      ? authoredWalkFrames[0]
      : cutoutSprites[walkSourceRawUrl] ??
        onDemandCutout[walkSourceRawUrl] ??
        getCachedTransparentSpriteUrl(walkSourceRawUrl);

  useEffect(() => {
    if (hasDedicatedWalk) return;
    const targets = rawSpriteUrl === walkSourceRawUrl ? [rawSpriteUrl] : [rawSpriteUrl, walkSourceRawUrl];
    let active = true;
    for (const url of targets) {
      const existing =
        cutoutSprites[url] ?? onDemandCutout[url] ?? getCachedTransparentSpriteUrl(url);
      if (existing) continue;
      getTransparentSpriteUrl(url).then((cutoutUrl) => {
        if (!active || !cutoutUrl) return;
        setOnDemandCutout((prev) => (prev[url] === cutoutUrl ? prev : { ...prev, [url]: cutoutUrl }));
      });
    }
    return () => {
      active = false;
    };
  }, [rawSpriteUrl, walkSourceRawUrl, cutoutSprites, onDemandCutout, hasDedicatedWalk]);

  const spriteSrc =
    resolvedCutout ??
    cutoutSprites[character.image] ??
    onDemandCutout[character.image] ??
    getCachedTransparentSpriteUrl(character.image) ??
    rawSpriteUrl;

  const walkSourceCutout = resolvedWalkCutout ?? spriteSrc;
  const isUncutJpegWalkSource =
    !resolvedWalkCutout && /\.(jpe?g)(?:$|[?#])/i.test(walkSourceCutout);

  // Generate frames only for characters without an authored sheet or frame set.
  const [bakedWalkFrames, setBakedWalkFrames] = useState<string[] | null>(() =>
    authoredWalkFrames || character.walkSpriteSheet || useOwlWalk || isUncutJpegWalkSource
      ? null
      : getCachedWalkCycleFrames(walkSourceCutout, walkStyle, character)
  );

  useEffect(() => {
    if (useOwlWalk || authoredWalkFrames || character.walkSpriteSheet || isUncutJpegWalkSource) return;
    const cached = getCachedWalkCycleFrames(walkSourceCutout, walkStyle, character);
    if (cached) {
      setBakedWalkFrames(cached);
      return;
    }
    let active = true;
    getOrGenerateWalkCycleFrames(walkSourceCutout, walkStyle, character).then((frames) => {
      if (!active) return;
      setBakedWalkFrames(frames);
    });
    return () => {
      active = false;
    };
  }, [walkSourceCutout, walkStyle, character, useOwlWalk, authoredWalkFrames, isUncutJpegWalkSource]);

  const activeWalkFrames =
    useOwlWalk
      ? OWL_BLACK_CAT_WALK_FRAMES
      : authoredWalkFrames
      ? authoredWalkFrames
      : character.walkSpriteSheet
      ? null
      : bakedWalkFrames && bakedWalkFrames.length > 1
      ? bakedWalkFrames
      : null;

  const characterDisplayScale = getCharacterDisplayScale(character);
  const walkRenderScale = character.walkDisplayScale ?? 1;
  const renderedSpriteSources = isMoving && activeWalkFrames && !reduceWalkMotion
    ? activeWalkFrames
    : [spriteSrc];
  const nameplateSpriteKey = renderedSpriteSources.join('|');
  const [spriteVisibleTopPx, setSpriteVisibleTopPx] = useState(0);
  useEffect(() => {
    let active = true;
    setSpriteVisibleTopPx(0);
    const measure = walkSheet
      ? getSpriteVisualTopPx(walkSheet, character.walkFrameCount ?? 8)
      : getHighestSpriteVisualTopPx(renderedSpriteSources);
    measure.then((top) => { if (active) setSpriteVisibleTopPx(top); });
    return () => { active = false; };
  }, [nameplateSpriteKey, walkSheet, character.walkFrameCount]);
  const nameplateScale = characterDisplayScale * (
    isMoving && activeWalkFrames && !reduceWalkMotion ? walkRenderScale : 1
  );
  const spriteTopFromAnchor = 112 - (112 - spriteVisibleTopPx) * nameplateScale;
  const poseLiftClearance = NAMEPLATE_LIFTING_POSES.has(effectivePoseIdle) ? 12 : 0;
  const nameplateClearance = (character.kind === 'humanoid' ? 14 : character.kind === 'chibi' ? 8 : 10) + poseLiftClearance;
  const maxNameplateLift = character.kind === 'humanoid' ? 96 : 36;
  const nameplateLiftPx = Math.max(
    -34,
    Math.min(maxNameplateLift, Math.round(nameplateClearance - spriteTopFromAnchor))
  );

  useEffect(() => {
    if (!isMoving || !activeWalkFrames || reduceWalkMotion || walkSheet) {
      setWalkFrameIdx(0);
      return;
    }
    const intervalMs = useOwlWalk
      ? OWL_BLACK_CAT_WALK_FRAME_MS
      : character.walkFrameIntervalMs ?? getWalkFrameIntervalMs(walkStyle, character.id);
    const id = window.setInterval(() => {
      setWalkFrameIdx((prev) => (prev + 1) % activeWalkFrames.length);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [isMoving, activeWalkFrames, walkStyle, character.id, character.walkFrameIntervalMs, useOwlWalk, reduceWalkMotion, walkSheet]);

  const isCoupleMale = Boolean(
    activeCoupleEvent && activeCoupleEvent.maleUserId === user.id && !isMoving
  );
  const isCoupleFemale = Boolean(
    activeCoupleEvent && activeCoupleEvent.femaleUserId === user.id && !isMoving
  );
  const isInCoupleInteraction = isCoupleMale || isCoupleFemale;
  const activeCoupleMeta =
    isInCoupleInteraction && activeCoupleEvent
      ? getCoupleInteractionMeta(activeCoupleEvent.interactionId)
      : null;

  const motionClass = isMoving
    ? activeWalkFrames || reduceWalkMotion || walkSheet
      ? ''
      : 'animate-chibi-walk'
    : activeCoupleMeta
    ? isCoupleMale
      ? activeCoupleMeta.maleMotionClass
      : activeCoupleMeta.femaleMotionClass
    : effectivePoseIdle === 'angry'
    ? angryProfile.cssClass
    : isV1BellySleep
    ? 'animate-v1-belly-sleep'
    : isV1StandHips
    ? 'animate-v1-stand-hips'
    : activeReactionOption && !character.poseSprites?.[effectivePoseIdle] && activeReactionOption.linkedIdle === effectivePoseIdle
    ? activeReactionOption.animationClass
    : idleMeta.cssClass;

  const initialPos = spatialStore.getActorPosition(user.id) ?? { x: user.x, y: user.y };
  const effectiveFacing: 'left' | 'right' =
    isInCoupleInteraction && couplePartnerX != null
      ? couplePartnerX >= initialPos.x
        ? 'right'
        : 'left'
      : facing;
  const flipSprite = shouldFlipSprite(effectiveFacing, character.defaultFacing);
  const effectiveFlipSprite = flipSprite;
  const castStyle: React.CSSProperties = {
    filter: 'brightness(0) blur(1.8px)',
    opacity: character.shadowConfig.castOpacity,
    transformOrigin: 'center bottom',
    transform: `translate3d(${character.shadowConfig.castShiftX}px, 2px, 0) skewX(${character.shadowConfig.castSkewDeg}deg) scaleY(${character.shadowConfig.castScaleY}) scaleX(${effectiveFlipSprite ? -1 : 1}) scale(${characterDisplayScale})`,
  };

  // Motion-only states need their visual cue even in automatic mode.
  const isDrinkingOrDrunkPose =
    effectivePoseIdle === 'sipDrink' ||
    effectivePoseIdle === 'tipsySway' ||
    effectivePoseIdle === 'drunkStagger';
  const showIdleEmote =
    !isInCoupleInteraction &&
    (isDrunkWalking ||
      (!isMoving && (Boolean(activeReactionOption) || !user.isAutoIdle || !character.poseSprites?.[effectivePoseIdle] || isDrinkingOrDrunkPose)));

  const emoteToDisplay: IdleAnimationKind = isDrunkWalking ? 'drunkStagger' : effectivePoseIdle;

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
            : isWormCrawling
            ? 'worm-crawl'
            : 'walk'
          : activeCoupleMeta
          ? `couple:${activeCoupleMeta.id}`
          : activeReactionOption
          ? `reaction:${activeReactionOption.id}`
          : idleKind
      }
      data-pose={effectivePoseIdle}
      data-character-id={character.id}
      data-character-kind={character.kind}
      data-drunk-level={drunkLevel}
      data-drunk-walk={isDrunkWalking ? 'true' : 'false'}
      data-facing={effectiveFacing}
      data-sprite-flipped={effectiveFlipSprite ? 'true' : 'false'}
      data-walk-step={isMoving ? walkFrameIdx : 0}
      data-targeted={isTargeted ? 'true' : 'false'}
      data-teleporting={isTeleporting ? 'true' : 'false'}
      data-leg-walk={hasLegWalkRig ? 'true' : 'false'}
      data-quadruped-walk={hasQuadrupedRig ? 'true' : 'false'}
      data-v1-worm-crawl={isWormCrawling ? 'true' : 'false'}
      data-couple-interaction={activeCoupleMeta ? activeCoupleMeta.id : ''}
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

      {/* Secret Easter Egg Unlock Celebration Aura & Floating Badge */}
      {easterCelebration && (() => {
        const egg = getEasterEgg(easterCelebration.eggId);
        return (
          <>
            <div
              data-testid={`easter-aura-${isSelf ? 'self' : user.id}`}
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 bottom-0 z-[2] -translate-x-1/2 translate-y-1/3 w-36 h-12 rounded-full border-2 border-[#FACC15] bg-[#FEFCE8]/45 shadow-[0_0_24px_rgba(250,204,21,0.55)] animate-pulse"
            />
            <div
              key={`${easterCelebration.eggId}_${easterCelebration.at}`}
              data-testid={`easter-banner-${isSelf ? 'self' : user.id}`}
              aria-hidden="true"
              className="animate-couple-fx-float pointer-events-none absolute bottom-full mb-4 left-1/2 -translate-x-1/2 z-50 whitespace-nowrap bg-white/95 border border-[#FACC15] px-2.5 py-1 shadow-md flex items-center gap-1.5"
            >
              <span className="text-base leading-none">{egg?.icon ?? '🥚'}</span>
              <span className="text-[11px] font-extrabold text-[#111827]">{egg?.nameVi ?? 'Bí mật mới!'}</span>
              {easterCelebration.xpReward > 0 && (
                <span className="font-mono-tech text-[10px] font-bold text-[#2563EB] bg-[#EFF6FF] border border-[#93C5FD] px-1 py-0.5 tabular-nums">
                  +{easterCelebration.xpReward} XP
                </span>
              )}
            </div>
          </>
        );
      })()}

      {/* Billboarded Upright Anime Chibi Container */}
      <div
        className="relative flex flex-col items-center origin-bottom"
        style={{ transform: billboardTransform }}
      >
        {/* 10-Second ANVA Chat Bubble (Crisp standard black frame, no border animation) */}
        {activeChatBubble && (
          <div
            key={activeChatBubble.id}
            data-testid={`chat-bubble-${isSelf ? 'self' : user.id}`}
            className="animate-chat-bubble-in pointer-events-none absolute bottom-full mb-3 left-1/2 z-40 min-w-[96px] max-w-[230px] bg-white/95 border border-[#111827] px-3 py-2 shadow-md"
          >
            <p className="text-[11.5px] leading-snug break-words text-center font-medium text-[#111827]">
              {activeChatBubble.text}
            </p>
            <span
              aria-hidden="true"
              className="absolute left-1/2 -bottom-1.5 -translate-x-1/2 h-2.5 w-2.5 rotate-45 bg-white border-r border-b border-[#111827]"
            />
          </div>
        )}
        {/* Shared reaction labels. Character art belongs to the actor only. */}
        {userReactions.map((rx) => {
          const rxMeta = getReactionOptionById(rx.reactionId);
          if (!rxMeta) return null;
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

        {/* Live Anva Studio / Anva Design Indicator Badge — Clickable by anyone in the room to spectate */}
        {user.isProDrawing && (
          <div
            data-board-interactive="true"
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto mb-1 z-30"
          >
            <button
              type="button"
              data-testid={`chibi-pro-drawing-badge-${user.id}`}
              onClick={(e) => {
                e.stopPropagation();
                onSpectateProUser?.(user.id);
              }}
              title={
                user.proActivityMode === 'design'
                  ? isSelf
                    ? 'Bạn đang thiết kế bằng Anva Design'
                    : `Bấm để xem ${user.name} đang thiết kế bằng Anva Design`
                  : isSelf
                  ? 'Bạn đang vẽ bằng Anva Studio'
                  : `Bấm để xem ${user.name} đang vẽ bằng Anva Studio`
              }
              className="h-5 px-2 bg-white/95 hover:bg-[#EFF6FF] border border-[#2563EB]/70 shadow-sm flex items-center gap-1 text-[10px] font-semibold text-[#1D4ED8] whitespace-nowrap transition-colors cursor-pointer"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB] animate-pulse shrink-0" />
              {user.proActivityMode === 'design' ? (
                <LayoutTemplate className="h-2.5 w-2.5 shrink-0" />
              ) : (
                <Paintbrush className="h-2.5 w-2.5 shrink-0" />
              )}
              <span>
                {user.proActivityMode === 'design'
                  ? 'Đang thiết kế bằng Anva Design'
                  : 'Đang vẽ bằng Anva Studio'}
              </span>
            </button>
          </div>
        )}

        {/* Overhead Nameplate (Admin badge + NOTRI gradient name only; lifted dynamically above tall/scaled characters) */}
        {(() => {
          const actorIsNotri = Boolean(
            user.isNotri || user.isNotriPro || hasNotriAccess(user.name)
          );
          const nStyle = actorIsNotri ? user.notriStyle ?? DEFAULT_NOTRI_STYLE : null;
          return (
            <div
              className={'relative z-20 flex items-center gap-1 font-display font-bold text-[#111827] whitespace-nowrap leading-none ' + (character.kind === 'humanoid' ? 'text-sm' : 'text-xs')}
              style={{ marginBottom: `${nameplateLiftPx}px` }}
            >
              <span
                className={
                  user.isAdmin
                    ? 'admin-name-gradient'
                    : actorIsNotri
                    ? 'anva-gradient-text-flow'
                    : undefined
                }
                style={
                  !user.isAdmin && actorIsNotri && nStyle
                    ? {
                        ...buildGradientTextInlineStyle(nStyle.nameGradientFrom, nStyle.nameGradientTo),
                        fontFamily: getNotriNameFontFamily(nStyle.nameFontFamily),
                      }
                    : undefined
                }
              >
                {user.name}
              </span>
              {user.isAdmin && <AdminBadge size="xs" />}
              {user.isMicOn && <Mic className="h-3 w-3 text-[#2563EB] shrink-0" />}
            </div>
          );
        })()}

        {/* Character Sprite + Optional Reaction/Manual-Idle Emote */}
        <div
          data-board-interactive={user.isProDrawing || canTeacherTarget ? 'true' : undefined}
          onContextMenu={!isSelf && onOpenPlayerMenu ? (e) => {
            e.preventDefault();
            e.stopPropagation();
            onOpenPlayerMenu(user.id, e.clientX, e.clientY);
          } : undefined}
          onPointerDown={
            user.isProDrawing
              ? (e) => {
                  e.stopPropagation();
                }
              : undefined
          }
          onClick={
            user.isProDrawing
              ? (e) => {
                  e.stopPropagation();
                  onSpectateProUser?.(user.id);
                }
              : canTeacherTarget
              ? (e) => {
                  e.stopPropagation();
                  onSelectActor?.(user.id);
                }
              : undefined
          }
          title={
            user.isProDrawing
              ? `Bấm để xem ${user.name} vẽ Chuyên nghiệp`
              : canTeacherTarget
              ? `Chọn ${user.name} để Target`
              : undefined
          }
          className={`relative ${user.isProDrawing || canTeacherTarget || (!isSelf && onOpenPlayerMenu) ? 'pointer-events-auto cursor-pointer' : ''} ${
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

          {/* Owl Black Cat Infinite Flowing Cry Puddle — grows continuously up to +100px max extra water */}
          {isOwlCryingFlood && (
            <div
              data-testid="owl-cry-puddle"
              data-extra-water-px={Math.round(cryWaterExtraPx)}
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 bottom-1 -translate-x-1/2 z-[1] flex items-center justify-center transition-all duration-150 ease-linear"
              style={{
                width: `${88 + cryWaterExtraPx}px`,
                height: `${24 + Math.round(cryWaterExtraPx * 0.28)}px`,
              }}
            >
              {/* Expanding translucent blue water pool */}
              <div
                className="absolute inset-0 rounded-full border border-sky-400/75"
                style={{
                  background:
                    'radial-gradient(ellipse at 50% 45%, rgba(125, 211, 252, 0.85) 0%, rgba(56, 189, 248, 0.68) 62%, rgba(14, 165, 233, 0.25) 100%)',
                  boxShadow: '0 2px 10px rgba(56, 189, 248, 0.42)',
                }}
              />
              {/* Endless animated ripples flowing outward */}
              <div className="animate-water-ripple absolute inset-1 rounded-full border-2 border-white/75" />
              <div
                className="animate-water-ripple absolute inset-2 rounded-full border border-sky-200/90"
                style={{ animationDelay: '0.65s' }}
              />
              {/* Splashing tear droplets */}
              <span className="animate-water-splash absolute -top-1 left-1/4 h-2 w-2 rounded-full bg-sky-300 border border-sky-500/60" />
              <span
                className="animate-water-splash absolute -top-1 right-1/4 h-2 w-2 rounded-full bg-sky-300 border border-sky-500/60"
                style={{ animationDelay: '0.35s' }}
              />
            </div>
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
                width: character.shadowConfig.contactWidth * characterDisplayScale,
                height: character.shadowConfig.contactHeight * characterDisplayScale,
                transform: 'translateX(-50%)',
                background:
                  'radial-gradient(ellipse at 50% 50%, rgba(15, 23, 42, 0.24) 0%, rgba(15, 23, 42, 0.11) 52%, rgba(15, 23, 42, 0) 78%)',
              }}
            />
            {!walkSheet && (
              <img
                src={spriteSrc}
                alt=""
                aria-hidden="true"
                draggable={false}
                className="w-28 h-28 object-contain select-none"
                style={castStyle}
              />
            )}
          </div>

          <div
            className={`relative z-[2] w-28 h-28 flex items-end justify-center ${hasDedicatedWalk ? '' : 'will-change-transform'} ${motionClass}`}
            style={{ backfaceVisibility: hasDedicatedWalk ? undefined : 'hidden' }}
          >
            <div className="relative w-full h-full flex items-end justify-center">
              {walkSheet ? (
                <WalkSprite
                  src={walkSheet}
                  frameCount={character.walkFrameCount}
                  size="100%"
                  duration={walkDuration}
                  flipX={effectiveFlipSprite}
                  aria-label={`Nhân vật ${user.name}`}
                  data-testid="chibi-walk-sprite-img"
                  data-walk-frame-count={character.walkFrameCount ?? 8}
                  data-walk-style={walkStyle}
                  style={{ scale: characterDisplayScale, transformOrigin: 'center bottom' }}
                />
              ) : <img
                src={
                  isMoving && activeWalkFrames && !reduceWalkMotion
                    ? activeWalkFrames[walkFrameIdx % activeWalkFrames.length]
                    : spriteSrc
                }
                alt={`Nhân vật ${user.name}`}
                data-testid={isMoving ? 'chibi-walk-sprite-img' : 'chibi-idle-sprite-img'}
                data-walk-frame-count={isMoving && activeWalkFrames && !reduceWalkMotion ? activeWalkFrames.length : 1}
                data-walk-style={isMoving ? walkStyle : ''}
                referrerPolicy="no-referrer"
                draggable={false}
                decoding="async"
                className="w-full h-full object-contain"
                style={{
                  transformOrigin: 'center bottom',
                  transform:
                    isMoving && activeWalkFrames && !reduceWalkMotion
                      ? `scaleX(${effectiveFlipSprite ? -1 : 1}) scale(${walkRenderScale * characterDisplayScale})`
                      : effectiveFlipSprite
                      ? `scaleX(-1) scale(${characterDisplayScale})`
                      : `scaleX(1) scale(${characterDisplayScale})`,
                  filter:
                    !isMoving && effectivePoseIdle === 'angry'
                      ? `drop-shadow(0 0 5px ${angryProfile.accentGlow})`
                      : isV1BellySleep
                      ? 'brightness(0.95) saturate(0.9)'
                      : undefined,
                    backfaceVisibility: hasDedicatedWalk ? undefined : 'hidden',
                }}
              />}
              {/* V1 Ultra Kill dual-gun firing muzzle flash & tracers when angry */}
              {!isMoving && effectivePoseIdle === 'angry' && character.id === 'v1_ultra_kill' && (
                <V1GunfireOverlay flipSprite={effectiveFlipSprite} />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

ChibiAnimeActor.displayName = 'ChibiAnimeActor';
