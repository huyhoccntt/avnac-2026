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
  isGuest?: boolean;
  footer?: React.ReactNode;
  className?: string;
}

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

  const bannerStyle: React.CSSProperties = profileBannerColor
    ? {
        background: `linear-gradient(135deg, ${profileBannerColor} 0%, #1e1f26 155%)`,
      }
    : {
        background: 'linear-gradient(125deg, #4f46e5 0%, #7c3aed 55%, #ec4899 100%)',
      };

  const borderSlotClass =
    profileBorderId === 'notri-glow'
      ? 'ring-2 ring-pink-400/70 shadow-[0_0_24px_rgba(236,72,153,0.28)]'
      : 'border border-white/10';

  return (
    <div
      data-profile-border-slot={profileBorderId || 'default'}
      className={`relative overflow-hidden rounded-2xl bg-[#1e1f26] text-white shadow-xl ${borderSlotClass} ${className}`}
    >
      {/* Top Banner */}
      <div className="h-24 w-full relative" style={bannerStyle}>
        <div className="absolute inset-0 bg-gradient-to-t from-[#1e1f26]/60 via-transparent to-transparent" />
      </div>

      {/* Body */}
      <div className="px-5 pb-5">
        {/* Avatar + Frame Slot + Presence Dot */}
        <div className="flex items-end justify-between -mt-11 mb-3">
          <div
            className="relative h-20 w-20 shrink-0"
            data-avatar-frame-slot={decorationId || 'none'}
          >
            <img
              src={resolvedAvatar}
              alt={displayName}
              className={`h-20 w-20 rounded-full border-4 border-[#1e1f26] bg-[#2b2d38] ${
                customAvatarUrl ? 'object-cover' : 'object-contain p-0.5'
              }`}
            />
            {decorationId && <DecorationFrame id={decorationId} size={80} />}
            <span
              title={presence.label}
              className={`absolute bottom-0.5 right-0.5 h-5 w-5 rounded-full border-[3px] border-[#1e1f26] ${presence.dotClass}`}
            />
          </div>

          {/* Badges */}
          <div className="flex flex-wrap items-center justify-end gap-1.5 pt-12">
            {isAdmin && (
              <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/20 border border-rose-400/35 px-2 py-0.5 text-[10px] font-bold text-rose-200 uppercase tracking-wide">
                <ShieldCheck size={11} />
                Admin
              </span>
            )}
            {isNotri && (
              <span className="inline-flex items-center gap-1 rounded-md bg-gradient-to-r from-indigo-500/30 via-purple-500/30 to-pink-500/30 border border-pink-400/40 px-2 py-0.5 text-[10px] font-bold text-pink-100 uppercase tracking-wide">
                <Crown size={11} />
                {isNotriPro ? 'NÔTRI PRO' : 'NÔTRI'}
              </span>
            )}
          </div>
        </div>

        {/* Name & Handle */}
        <div className="space-y-0.5">
          <h3
            className="text-xl font-extrabold leading-tight truncate"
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
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span>{username ? `@${username}` : isGuest ? 'Khách' : ''}</span>
            <span className="text-slate-600">•</span>
            <span className="inline-flex items-center gap-1 text-slate-300">
              <span className={`h-2 w-2 rounded-full ${presence.dotClass}`} />
              {presence.label}
            </span>
          </div>
        </div>

        {/* Custom Status Bubble */}
        {bioStatus && (
          <div className="mt-3 rounded-xl bg-[#272933] border border-white/8 px-3 py-2 text-xs text-slate-200 leading-relaxed">
            {bioStatus}
          </div>
        )}

        {/* Info Section */}
        <div className="mt-3.5 rounded-xl bg-[#16171d] border border-white/5 p-3 space-y-2 text-xs">
          {birthdayText && (
            <div className="flex items-center justify-between gap-2 text-slate-300">
              <span className="inline-flex items-center gap-1.5 text-slate-400 font-medium">
                <Cake size={13} className="text-pink-400" />
                Ngày sinh
              </span>
              <span className="font-semibold text-slate-100">{birthdayText}</span>
            </div>
          )}
          {memberSinceText && (
            <div className="flex items-center justify-between gap-2 text-slate-300">
              <span className="inline-flex items-center gap-1.5 text-slate-400 font-medium">
                <CalendarDays size={13} className="text-indigo-400" />
                Gia nhập Anva
              </span>
              <span className="font-semibold text-slate-100">{memberSinceText}</span>
            </div>
          )}
          {!birthdayText && !memberSinceText && (
            <div className="flex items-center gap-1.5 text-slate-400">
              <Sparkles size={13} className="text-indigo-400" />
              <span>{isGuest ? 'Đang tham gia với tư cách Khách' : 'Thành viên Anva World'}</span>
            </div>
          )}
        </div>

        {footer && <div className="mt-4">{footer}</div>}
      </div>
    </div>
  );
};
