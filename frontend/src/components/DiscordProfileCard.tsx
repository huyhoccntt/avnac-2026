import React from 'react';
import { Cake, CalendarDays, Crown, ShieldCheck, Sparkles } from 'lucide-react';
import type { NotriStyleConfig, PresenceStatus } from '../types/board';
import { getChibiById } from '../data/chibiRoster';
import {
  buildGradientTextInlineStyle,
  DEFAULT_NOTRI_STYLE,
  getNotriNameFontFamily,
  normalizeNotriStyle,
} from '../utils/notriLogic';
import { computeLevelProgress, formatXpNumber } from '../utils/levelSystem';
import { EASTER_EGGS, EASTER_EGG_RARITY_META, EASTER_EGG_TOTAL } from '../data/easterEggs';
import { DecorationFrame, type DecorationId } from './DecorationFrame';

export const PRESENCE_META: Record<
  PresenceStatus,
  { label: string; dotClass: string; ringClass: string }
> = {
  online: {
    label: 'Trực tuyến',
    dotClass: 'bg-emerald-500',
    ringClass: 'ring-emerald-400/30',
  },
  idle: {
    label: 'Vắng mặt',
    dotClass: 'bg-amber-400',
    ringClass: 'ring-amber-400/30',
  },
  dnd: {
    label: 'Không làm phiền',
    dotClass: 'bg-rose-500',
    ringClass: 'ring-rose-400/30',
  },
  invisible: {
    label: 'Ẩn',
    dotClass: 'bg-slate-400',
    ringClass: 'ring-slate-400/30',
  },
};

export function formatBirthdayVi(isoDate?: string | null): string | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

export function formatMemberSinceVi(isoDate?: string | null): string | null {
  if (!isoDate) return null;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export interface DiscordProfileCardProps {
  displayName: string;
  username?: string | null;
  avatarId?: string | null;
  customAvatarUrl?: string | null;
  presenceStatus?: PresenceStatus;
  bioStatus?: string | null;
  birthday?: string | null;
  createdAt?: string | null;
  profileBannerColor?: string | null;
  profileBorderId?: string | null;
  decorationId?: DecorationId | null;
  isNotri?: boolean;
  isNotriPro?: boolean;
  isAdmin?: boolean;
  notriStyle?: Partial<NotriStyleConfig> | null;
  xp?: number | null;
  easterEggIds?: string[] | null;
  isGuest?: boolean;
  footer?: React.ReactNode;
  className?: string;
}

/**
 * Discord-inspired profile card crafted in Anva World's tactical visual language
 * with the Rift Arena deep-space navy backdrop (#020617 / #071124 / #0A1936).
 */
export const DiscordProfileCard: React.FC<DiscordProfileCardProps> = ({
  displayName,
  username,
  avatarId,
  customAvatarUrl,
  presenceStatus = 'online',
  bioStatus,
  birthday,
  createdAt,
  profileBannerColor,
  profileBorderId,
  decorationId,
  isNotri = false,
  isNotriPro = false,
  isAdmin = false,
  notriStyle,
  xp,
  easterEggIds,
  isGuest = false,
  footer,
  className = '',
}) => {
  const chibi = getChibiById(avatarId || 'nian');
  const resolvedAvatar = customAvatarUrl || chibi.image;
  const presence = PRESENCE_META[presenceStatus] ?? PRESENCE_META.online;
  const resolvedStyle = isNotri
    ? normalizeNotriStyle(notriStyle ?? DEFAULT_NOTRI_STYLE)
    : null;
  const birthdayText = formatBirthdayVi(birthday);
  const memberSinceText = formatMemberSinceVi(createdAt);
  const levelInfo = !isGuest ? computeLevelProgress(xp ?? 0) : null;

  const bannerAccent = profileBannerColor || '#0A1936';
  const bannerStyle: React.CSSProperties = {
    background: `linear-gradient(135deg, ${bannerAccent} 0%, #071124 88%, #020617 100%)`,
  };

  const borderSlotClass =
    profileBorderId === 'notri-glow'
      ? 'border border-[#FACC15]/70 shadow-[0_0_24px_rgba(250,204,21,0.18)]'
      : 'border border-blue-400/25';

  return (
    <div
      data-profile-border-slot={profileBorderId || 'default'}
      className={`relative overflow-hidden bg-[#071124] text-white shadow-[0_18px_48px_rgba(2,6,23,0.75)] ${borderSlotClass} ${className}`}
    >
      {/* Tactical Top Hairline */}
      <div className="h-[3px] w-full bg-[#020617] flex">
        <div className="w-16 bg-[#2563EB]" />
        <div className="w-8 bg-[#38BDF8]" />
        <div className="w-4 bg-[#FACC15]" />
      </div>

      {/* Top Banner with Rift Arena Technical Grid Overlay */}
      <div className="h-22 w-full relative overflow-hidden border-b border-blue-400/20" style={bannerStyle}>
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(56,189,248,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.18) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#071124]/85 via-transparent to-transparent" />
      </div>

      {/* Body */}
      <div className="px-4 pb-4">
        {/* Avatar + Frame + Badges */}
        <div className="flex items-end justify-between -mt-10 mb-3">
          <div
            className="relative h-[74px] w-[74px] shrink-0"
            data-avatar-frame-slot={decorationId || 'none'}
          >
            <img
              src={resolvedAvatar}
              alt={displayName}
              referrerPolicy="no-referrer"
              className={`h-[74px] w-[74px] rounded-full border-[3px] border-[#071124] ring-1 ring-blue-400/35 bg-[#0A1936] ${
                customAvatarUrl ? 'object-cover' : 'object-contain p-0.5'
              }`}
            />
            {decorationId && <DecorationFrame id={decorationId} size={74} />}
            <span
              title={presence.label}
              className={`absolute bottom-0 right-0 h-4.5 w-4.5 rounded-full border-[3px] border-[#071124] ${presence.dotClass}`}
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-1.5 pt-11">
            {isAdmin && (
              <span className="inline-flex items-center gap-1 bg-red-950/70 border border-red-400/45 px-2 py-0.5 font-mono-tech text-[10px] font-bold text-red-200 uppercase tracking-wider">
                <ShieldCheck size={11} />
                ADMIN
              </span>
            )}
            {isNotri && (
              <span className="inline-flex items-center gap-1 bg-[#2563EB]/25 border border-[#FACC15]/55 px-2 py-0.5 font-mono-tech text-[10px] font-bold text-[#FACC15] uppercase tracking-wider">
                <Crown size={11} />
                {isNotriPro ? 'NOTRI PRO' : 'NOTRI'}
              </span>
            )}
          </div>
        </div>

        {/* Name & Handle */}
        <div className="space-y-0.5">
          <h3
            className="font-display text-lg font-extrabold leading-tight truncate"
            style={
              resolvedStyle
                ? {
                    ...buildGradientTextInlineStyle(
                      resolvedStyle.nameGradientFrom,
                      resolvedStyle.nameGradientTo
                    ),
                    fontFamily: getNotriNameFontFamily(resolvedStyle.nameFontFamily),
                  }
                : undefined
            }
          >
            {displayName}
          </h3>
          <div className="flex items-center gap-2 font-mono-tech text-[11px] text-slate-400">
            <span>{username ? `@${username}` : isGuest ? 'GUEST' : ''}</span>
            <span className="text-blue-400/40">/</span>
            <span className="inline-flex items-center gap-1.5 text-slate-300">
              <span className={`h-2 w-2 rounded-full ${presence.dotClass}`} />
              {presence.label}
            </span>
          </div>
        </div>

        {/* Custom Bio Status */}
        {bioStatus && (
          <div className="mt-3 bg-[#0A1936]/75 border-l-2 border-[#38BDF8] border-y border-r border-y-blue-400/15 border-r-blue-400/15 px-3 py-2 text-xs text-slate-200 leading-snug">
            {bioStatus}
          </div>
        )}

        {/* Level Bar */}
        {levelInfo && (
          <div
            data-testid="profile-level-bar"
            className="mt-3 bg-[#040B1A] border border-blue-400/20 px-3 py-2 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-mono-tech font-bold text-[#38BDF8] tracking-wider">
                LV.{levelInfo.level}
              </span>
              <span className="font-mono-tech text-[11px] text-slate-400 tabular-nums">
                {formatXpNumber(levelInfo.xpIntoLevel)} / {formatXpNumber(levelInfo.xpNeededForNext)} XP
              </span>
            </div>
            <div className="h-1.5 w-full bg-slate-900 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#2563EB] via-[#38BDF8] to-[#FACC15] transition-all duration-300"
                style={{ width: `${Math.max(2, levelInfo.progressPct)}%` }}
              />
            </div>
          </div>
        )}

        {/* Easter Eggs Compact Grid */}
        {!isGuest && (() => {
          const unlockedSet = new Set(easterEggIds ?? []);
          const unlockedCount = EASTER_EGGS.reduce(
            (acc, egg) => acc + (unlockedSet.has(egg.id) ? 1 : 0),
            0
          );
          return (
            <div
              data-testid="profile-easter-eggs"
              className="mt-3 bg-[#040B1A] border border-blue-400/20 px-3 py-2 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono-tech text-[10.5px] font-bold uppercase tracking-wider text-slate-300">
                  <Sparkles size={11} className="text-[#FACC15]" />
                  Bí mật
                </span>
                <span className="font-mono-tech text-[10.5px] font-bold text-[#FACC15] tabular-nums">
                  {unlockedCount}/{EASTER_EGG_TOTAL}
                </span>
              </div>
              <div className="grid grid-cols-6 gap-1">
                {EASTER_EGGS.map((egg) => {
                  const unlocked = unlockedSet.has(egg.id);
                  const rarity = EASTER_EGG_RARITY_META[egg.rarity];
                  return (
                    <div
                      key={egg.id}
                      data-easter-egg={egg.id}
                      data-unlocked={unlocked ? 'true' : 'false'}
                      title={
                        unlocked
                          ? `${egg.nameVi} (${rarity.labelVi})`
                          : '???'
                      }
                      className={`h-7 border flex items-center justify-center text-xs select-none ${
                        unlocked
                          ? 'bg-[#0A1936] border-[#FACC15]/50 text-white'
                          : 'bg-[#020617] border-blue-400/12 font-mono-tech text-[9.5px] font-bold text-slate-600'
                      }`}
                    >
                      {unlocked ? egg.icon : '??'}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* Compact Key Meta */}
        {(birthdayText || memberSinceText) && (
          <div className="mt-3 bg-[#040B1A] border border-blue-400/15 px-3 py-2 space-y-1.5 text-xs">
            {birthdayText && (
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-slate-400">
                  <Cake size={12} className="text-[#38BDF8]" />
                  Sinh nhật
                </span>
                <span className="font-mono-tech font-semibold text-slate-100 tabular-nums">
                  {birthdayText}
                </span>
              </div>
            )}
            {memberSinceText && (
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-slate-400">
                  <CalendarDays size={12} className="text-[#38BDF8]" />
                  Gia nhập
                </span>
                <span className="font-mono-tech font-semibold text-slate-100 tabular-nums">
                  {memberSinceText}
                </span>
              </div>
            )}
          </div>
        )}

        {footer && <div className="mt-3.5">{footer}</div>}
      </div>
    </div>
  );
};
