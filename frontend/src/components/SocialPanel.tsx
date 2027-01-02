import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Store, UserPlus, UserRound, Users, X } from 'lucide-react';
import type { NotriStyleConfig, PresenceStatus } from '../types/board';
import { getChibiById } from '../data/chibiRoster';
import { buildGradientTextInlineStyle, DEFAULT_NOTRI_STYLE, normalizeNotriStyle } from '../utils/notriLogic';
import { DecorationFrame } from './DecorationFrame';
import { DiscordProfileCard, PRESENCE_META } from './DiscordProfileCard';
import {
  accountChangeFriend,
  accountGetSocialProfile,
  accountListFriends,
  type SocialProfile,
  type FriendRelation,
} from '../services/accountAuth';

export type SocialSelection =
  | { kind: 'player'; id: string; x: number; y: number }
  | { kind: 'friends' }
  | { kind: 'shop' };

type Player = {
  id: string;
  username?: string;
  xp?: number;
  name: string;
  avatarId: string;
  customAvatarUrl?: string | null;
  isNotri?: boolean;
  isNotriPro?: boolean;
  isAdmin?: boolean;
  notriStyle?: NotriStyleConfig;
  presenceStatus?: PresenceStatus;
  bioStatus?: string | null;
  profileBannerColor?: string | null;
  profileBorderId?: string | null;
};

export function SocialPanel({
  selection,
  players,
  loggedIn,
  accountId,
  eligible,
  onClose,
}: {
  selection: SocialSelection | null;
  players: Player[];
  loggedIn: boolean;
  accountId?: string;
  eligible: boolean;
  onClose: () => void;
}) {
  void eligible;
  const [profile, setProfile] = useState<SocialProfile | null>(null);
  const [friends, setFriends] = useState<SocialProfile[]>([]);
  const [view, setView] = useState<'menu' | 'profile' | 'friends'>('menu');
  const [openedFromFriends, setOpenedFromFriends] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const targetId = selection?.kind === 'player' ? selection.id : null;

  useEffect(() => {
    let active = true;
    setProfile(null);
    setError('');
    setBusy(false);
    setFriends([]);
    setOpenedFromFriends(false);
    setView(selection?.kind === 'friends' ? 'friends' : 'menu');
    if (selection?.kind === 'shop' && accountId) {
      accountGetSocialProfile(accountId)
        .then((p) => {
          if (active) setProfile(p);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    }
    if (selection?.kind === 'player' && loggedIn) {
      accountGetSocialProfile(selection.id)
        .then((p) => {
          if (active) setProfile(p);
        })
        .catch(() => {
          /* Guest players do not have account profiles. */
        });
    } else if (selection?.kind === 'friends' && loggedIn) {
      accountListFriends()
        .then((f) => {
          if (active) setFriends(f);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    }
    return () => {
      active = false;
    };
  }, [selection, loggedIn, accountId]);

  useEffect(() => {
    if (!selection) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [selection, onClose]);

  if (!selection) return null;

  if (selection.kind === 'shop') {
    return createPortal(
      <div
        className="fixed inset-0 z-[200] flex items-center justify-center bg-black/55 p-4"
        onMouseDown={onClose}
      >
        <section
          role="dialog"
          aria-modal="true"
          aria-label="Cửa hàng trang trí"
          onMouseDown={(e) => e.stopPropagation()}
          className="relative w-full max-w-md rounded-xl bg-[#272933] p-6 text-white shadow-2xl border border-white/10 text-center"
        >
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="absolute right-3 top-3 p-1 text-slate-400 hover:text-white cursor-pointer"
          >
            <X size={18} />
          </button>
          <div className="mx-auto mb-3 h-12 w-12 rounded-xl bg-[#5865F2]/20 border border-[#5865F2]/40 flex items-center justify-center">
            <Store size={24} className="text-[#8EA1E1]" />
          </div>
          <h2 className="text-lg font-bold">Cửa hàng trang trí</h2>
          <p className="mt-2 text-sm text-slate-300 leading-relaxed">
            Tính năng trang trí hiện đang trong quá trình phát triển và sẽ sớm ra mắt.
          </p>
          <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-400/30 px-3 py-1 text-xs font-semibold text-amber-300">
            Đang phát triển
          </span>
        </section>
      </div>,
      document.body
    );
  }

  const player = players.find((p) => p.id === (profile?.id ?? targetId));
  const displayName = profile?.displayName || player?.name || 'Người chơi';

  const change = async (id: string, action: 'request' | 'accept' | 'remove') => {
    setBusy(true);
    setError('');
    try {
      const relation: FriendRelation = await accountChangeFriend(id, action);
      if (profile?.id === id) setProfile({ ...profile, relation });
      if (view === 'friends' || openedFromFriends) {
        setFriends(await accountListFriends());
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Có lỗi xảy ra.');
    } finally {
      setBusy(false);
    }
  };

  const openFriendProfile = (friend: SocialProfile) => {
    setProfile(friend);
    setOpenedFromFriends(true);
    setView('profile');
    setError('');
    // Refresh latest profile details from server in the background
    accountGetSocialProfile(friend.id)
      .then((fresh) => setProfile(fresh))
      .catch(() => {
        /* keep list snapshot */
      });
  };

  const friendButton = () => {
    if (!loggedIn) return <p className="text-xs text-slate-400">Đăng nhập để kết bạn.</p>;
    if (!profile) {
      return (
        <p className="text-xs text-slate-400">
          Chỉ có thể kết bạn với tài khoản đã đăng nhập.
        </p>
      );
    }
    const r = profile.relation;
    if (r === 'self') return null;
    const label =
      r === 'friends'
        ? 'Hủy kết bạn'
        : r === 'outgoing'
        ? 'Hủy lời mời'
        : r === 'incoming'
        ? 'Chấp nhận lời mời'
        : 'Gửi lời mời kết bạn';
    const btnTone =
      r === 'friends' || r === 'outgoing'
        ? 'bg-white/10 hover:bg-rose-500/25 text-slate-100 hover:text-rose-100 border border-white/10'
        : 'bg-[#5865F2] hover:bg-[#4752C4] text-white';
    return (
      <button
        type="button"
        disabled={busy}
        className={`w-full rounded-xl px-4 py-2 text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer ${btnTone}`}
        onClick={() =>
          change(profile.id, r === 'none' ? 'request' : r === 'incoming' ? 'accept' : 'remove')
        }
      >
        {label}
      </button>
    );
  };

  if (view === 'menu' && selection.kind === 'player') {
    const left = Math.max(8, Math.min(selection.x, window.innerWidth - 220));
    const top = Math.max(8, Math.min(selection.y, window.innerHeight - 125));
    return createPortal(
      <>
        <div
          className="fixed inset-0 z-[200]"
          onClick={onClose}
          onContextMenu={(e) => {
            e.preventDefault();
            onClose();
          }}
        />
        <div
          role="menu"
          className="fixed z-[201] w-52 rounded-xl bg-[#20222a] border border-white/10 p-1.5 text-slate-100 shadow-2xl"
          style={{ left, top }}
        >
          <div className="px-3 py-1.5 text-xs font-semibold text-slate-400 truncate">
            {displayName}
          </div>
          <button
            role="menuitem"
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-[#5865F2] cursor-pointer"
            onClick={() => setView('profile')}
          >
            <UserRound size={16} /> Xem hồ sơ
          </button>
          <button
            role="menuitem"
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-[#5865F2] cursor-pointer"
            onClick={() => {
              if (profile?.relation === 'none' && loggedIn) void change(profile.id, 'request');
              setView('profile');
            }}
          >
            <UserPlus size={16} />{' '}
            {profile?.relation === 'outgoing'
              ? 'Đã gửi lời mời'
              : profile?.relation === 'friends'
              ? 'Đã là bạn bè'
              : profile?.relation === 'incoming'
              ? 'Lời mời kết bạn'
              : 'Kết bạn'}
          </button>
        </div>
      </>,
      document.body
    );
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      onMouseDown={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={view === 'friends' ? 'Bạn bè' : 'Hồ sơ'}
        onMouseDown={(e) => e.stopPropagation()}
        className="relative max-h-[88vh] w-full max-w-sm overflow-auto rounded-2xl bg-[#272933] text-white shadow-2xl border border-white/10"
      >
        <button
          type="button"
          aria-label="Đóng"
          onClick={onClose}
          className="absolute right-3 top-3 z-20 rounded-full bg-black/45 hover:bg-black/65 p-1.5 text-slate-200 cursor-pointer"
        >
          <X size={16} />
        </button>

        {view === 'friends' ? (
          <div className="space-y-3 p-5">
            <h2 className="flex items-center gap-2 text-base font-bold">
              <Users size={19} className="text-[#8EA1E1]" /> Bạn bè và lời mời
            </h2>
            {!loggedIn && (
              <p className="text-sm text-slate-300">Đăng nhập để xem danh sách bạn bè.</p>
            )}
            {loggedIn && friends.length === 0 && (
              <p className="text-sm text-slate-400">Chưa có bạn bè hoặc lời mời kết bạn.</p>
            )}
            <div className="space-y-2">
              {friends.map((f) => {
                const avatarSrc = f.customAvatarUrl || getChibiById(f.avatarId).image;
                const presence = PRESENCE_META[f.presenceStatus ?? 'online'] ?? PRESENCE_META.online;
                const style = f.isNotri
                  ? normalizeNotriStyle(f.notriStyle ?? DEFAULT_NOTRI_STYLE)
                  : null;
                return (
                  <div
                    key={f.id}
                    className="rounded-xl bg-[#1e1f26] border border-white/8 p-3 space-y-2.5 hover:border-white/20 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => openFriendProfile(f)}
                      className="w-full flex items-center gap-3 text-left cursor-pointer group"
                    >
                      <div className="relative h-11 w-11 shrink-0">
                        <img
                          src={avatarSrc}
                          alt={f.displayName}
                          className={`h-11 w-11 rounded-full bg-[#2b2d38] border-2 border-[#272933] ${
                            f.customAvatarUrl ? 'object-cover' : 'object-contain p-0.5'
                          }`}
                        />
                        {f.decorationId && <DecorationFrame id={f.decorationId} size={44} />}
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-[#1e1f26] ${presence.dotClass}`}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="font-bold text-sm truncate group-hover:underline"
                            style={
                              style
                                ? buildGradientTextInlineStyle(
                                    style.nameGradientFrom,
                                    style.nameGradientTo
                                  )
                                : undefined
                            }
                          >
                            {f.displayName}
                          </span>
                          {f.isNotri && (
                            <span className="rounded bg-pink-500/20 border border-pink-400/35 px-1.5 py-0.5 text-[9px] font-bold text-pink-200 uppercase shrink-0">
                              {f.isNotriPro ? 'PRO' : 'NOTRI'}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          @{f.username}
                          {f.bioStatus ? ` • ${f.bioStatus}` : ''}
                        </div>
                      </div>
                    </button>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => openFriendProfile(f)}
                        className="rounded-lg bg-white/8 hover:bg-white/15 px-2.5 py-1 text-xs font-semibold text-slate-200 cursor-pointer"
                      >
                        Xem hồ sơ
                      </button>
                      {f.relation === 'incoming' && (
                        <button
                          type="button"
                          disabled={busy}
                          className="rounded-lg bg-[#5865F2] hover:bg-[#4752C4] px-2.5 py-1 text-xs font-semibold text-white cursor-pointer"
                          onClick={() => change(f.id, 'accept')}
                        >
                          Chấp nhận
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        className="rounded-lg bg-white/8 hover:bg-rose-500/25 px-2.5 py-1 text-xs font-semibold text-slate-300 hover:text-rose-200 cursor-pointer"
                        onClick={() => change(f.id, 'remove')}
                      >
                        {f.relation === 'friends'
                          ? 'Hủy kết bạn'
                          : f.relation === 'incoming'
                          ? 'Từ chối'
                          : 'Hủy lời mời'}
                      </button>
                      {f.relation === 'outgoing' && (
                        <span className="text-[11px] text-slate-400 ml-auto">Đang chờ</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="relative">
            {openedFromFriends && (
              <button
                type="button"
                onClick={() => {
                  setView('friends');
                  setOpenedFromFriends(false);
                }}
                className="absolute left-3 top-3 z-20 inline-flex items-center gap-1 rounded-full bg-black/45 hover:bg-black/65 px-2.5 py-1 text-xs font-semibold text-slate-100 cursor-pointer"
              >
                <ArrowLeft size={13} />
                Bạn bè
              </button>
            )}
            <DiscordProfileCard
              displayName={displayName}
              username={profile?.username ?? player?.username ?? null}
              avatarId={profile?.avatarId || player?.avatarId || 'nian'}
              customAvatarUrl={profile?.customAvatarUrl ?? player?.customAvatarUrl ?? null}
              presenceStatus={profile?.presenceStatus ?? player?.presenceStatus ?? 'online'}
              bioStatus={profile?.bioStatus ?? player?.bioStatus ?? null}
              birthday={profile?.birthday ?? null}
              createdAt={profile?.createdAt ?? null}
              profileBannerColor={
                profile?.profileBannerColor ?? player?.profileBannerColor ?? null
              }
              profileBorderId={profile?.profileBorderId ?? player?.profileBorderId ?? null}
              decorationId={profile?.decorationId ?? null}
              isNotri={Boolean(profile?.isNotri ?? player?.isNotri)}
              isNotriPro={Boolean(profile?.isNotriPro ?? player?.isNotriPro)}
              isAdmin={Boolean(profile?.isAdmin ?? player?.isAdmin)}
              notriStyle={profile?.notriStyle ?? player?.notriStyle ?? null}
              xp={profile?.xp ?? player?.xp ?? 0}
              easterEggIds={profile?.easterEggIds ?? []}
              isGuest={!profile && !player?.username}
              footer={friendButton()}
              className="rounded-none border-0 shadow-none"
            />
          </div>
        )}
        {error && (
          <p role="alert" className="px-5 pb-4 text-xs text-rose-300">
            {error}
          </p>
        )}
      </section>
    </div>,
    document.body
  );
}
