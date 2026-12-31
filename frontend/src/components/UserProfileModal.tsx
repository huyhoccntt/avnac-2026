import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Cake,
  Check,
  Crown,
  FolderOpen,
  ImagePlus,
  LogIn,
  LogOut,
  Palette,
  Save,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import type { NotriStyleConfig, PresenceStatus } from '../types/board';
import {
  accountUpdateProfile,
  type AccountUser,
} from '../services/accountAuth';
import { NOTRI_AVATAR_MAX_BYTES, NOTRI_AVATAR_MAX_DIMENSION } from '../utils/notriLogic';
import { DiscordProfileCard, PRESENCE_META } from './DiscordProfileCard';
import type { DecorationId } from './DecorationFrame';

const BANNER_SWATCHES = [
  '#2563EB',
  '#5865F2',
  '#7C3AED',
  '#EC4899',
  '#E11D48',
  '#059669',
  '#D97706',
  '#111827',
];

const PRESENCE_ORDER: PresenceStatus[] = ['online', 'idle', 'dnd', 'invisible'];

export interface UserProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  accountUser: AccountUser | null;
  guestName: string;
  avatarId: string;
  customAvatarUrl: string | null;
  isNotri: boolean;
  isNotriPro: boolean;
  notriStyle: NotriStyleConfig;
  decorationId?: DecorationId | null;
  onProfileSaved: (updated: AccountUser) => void;
  onGuestNameChange?: (name: string) => void;
  onOpenAvatarChibiPicker: () => void;
  onOpenNotriModal: () => void;
  onOpenAccountModal: (mode?: 'login' | 'account') => void;
  onLogout?: () => void;
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  isOpen,
  onClose,
  accountUser,
  guestName,
  avatarId,
  customAvatarUrl,
  isNotri,
  isNotriPro,
  notriStyle,
  decorationId = null,
  onProfileSaved,
  onGuestNameChange,
  onOpenAvatarChibiPicker,
  onOpenNotriModal,
  onOpenAccountModal,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<'profile' | 'account'>('profile');
  const [displayName, setDisplayName] = useState('');
  const [birthday, setBirthday] = useState('');
  const [presenceStatus, setPresenceStatus] = useState<PresenceStatus>('online');
  const [bioStatus, setBioStatus] = useState('');
  const [bannerColor, setBannerColor] = useState('#2563EB');
  const [pendingAvatar, setPendingAvatar] = useState<string | null>(null);
  const [avatarDirty, setAvatarDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab('profile');
    setDisplayName(accountUser?.displayName || guestName || 'Thành viên');
    setBirthday(accountUser?.birthday || '');
    setPresenceStatus(accountUser?.presenceStatus || 'online');
    setBioStatus(accountUser?.bioStatus || '');
    setBannerColor(accountUser?.profileBannerColor || '#2563EB');
    setPendingAvatar(accountUser?.customAvatarUrl ?? customAvatarUrl ?? null);
    setAvatarDirty(false);
    setErrorMsg(null);
    setSuccessMsg(null);
  }, [isOpen, accountUser, guestName, customAvatarUrl]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleAvatarFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      setErrorMsg('Chỉ hỗ trợ ảnh định dạng PNG, JPG, WebP hoặc GIF.');
      return;
    }
    if (file.size > NOTRI_AVATAR_MAX_BYTES) {
      setErrorMsg('Dung lượng ảnh đại diện không được vượt quá 2MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        setErrorMsg('Không thể đọc tệp hình ảnh.');
        return;
      }
      const img = new Image();
      img.onload = () => {
        if (
          img.naturalWidth > NOTRI_AVATAR_MAX_DIMENSION ||
          img.naturalHeight > NOTRI_AVATAR_MAX_DIMENSION
        ) {
          setErrorMsg(
            `Kích thước ảnh tối đa là ${NOTRI_AVATAR_MAX_DIMENSION}×${NOTRI_AVATAR_MAX_DIMENSION}px.`
          );
          return;
        }
        setPendingAvatar(dataUrl);
        setAvatarDirty(true);
      };
      img.onerror = () => {
        setErrorMsg('Tệp hình ảnh bị lỗi hoặc không hợp lệ.');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setErrorMsg('Vui lòng nhập tên hiển thị.');
      return;
    }

    if (!accountUser) {
      onGuestNameChange?.(trimmedName.slice(0, 24));
      setSuccessMsg('Đã cập nhật tên hiển thị cho phiên hiện tại.');
      return;
    }

    setSaving(true);
    try {
      const payload: Parameters<typeof accountUpdateProfile>[0] = {
        displayName: trimmedName.slice(0, 24),
        birthday: birthday ? birthday : null,
        presenceStatus,
        bioStatus: bioStatus.trim() ? bioStatus.trim().slice(0, 120) : null,
        profileBannerColor: bannerColor,
      };
      if (avatarDirty) {
        payload.customAvatarUrl = pendingAvatar;
      }
      const updated = await accountUpdateProfile(payload);
      setAvatarDirty(false);
      setPendingAvatar(updated.customAvatarUrl ?? null);
      onProfileSaved(updated);
      setSuccessMsg('Đã lưu hồ sơ cá nhân.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu hồ sơ. Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  };

  const expiryText = accountUser?.notriExpiresAt
    ? new Date(accountUser.notriExpiresAt).toLocaleDateString('vi-VN')
    : null;

  return createPortal(
    <div
      className="fixed inset-0 z-[220] flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-4"
      onMouseDown={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Hồ sơ & Cài đặt tài khoản"
        data-testid="user-profile-modal"
        onMouseDown={(e) => e.stopPropagation()}
        className="relative w-full max-w-3xl max-h-[92vh] overflow-hidden rounded-2xl bg-[#272933] text-white shadow-2xl border border-white/10 flex flex-col"
      >
        {/* Top Header Bar */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-white/10 bg-[#20222a] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-[#5865F2]/20 border border-[#5865F2]/40 flex items-center justify-center text-[#8EA1E1] shrink-0">
              <UserRound size={17} />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold leading-tight truncate">
                Hồ sơ & Cài đặt cá nhân
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                {accountUser ? `@${accountUser.username}` : 'Đang tham gia với tư cách Khách'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="flex rounded-lg bg-[#16171d] p-0.5 border border-white/8">
              <button
                type="button"
                onClick={() => setActiveTab('profile')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === 'profile'
                    ? 'bg-[#5865F2] text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Hồ sơ
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('account')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === 'account'
                    ? 'bg-[#5865F2] text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Tài khoản
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Main Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          <div className="grid grid-cols-1 md:grid-cols-[1.15fr_0.85fr] gap-5 items-start">
            {/* Left Column: Form or Account Settings */}
            {activeTab === 'profile' ? (
              <div className="space-y-4">
                {!accountUser && (
                  <div className="rounded-xl bg-[#5865F2]/15 border border-[#5865F2]/35 px-3.5 py-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-200 leading-relaxed">
                      Đăng nhập để lưu hồ sơ, ngày sinh, trạng thái và ảnh đại diện vĩnh viễn.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAccountModal('login');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5865F2] hover:bg-[#4752C4] text-xs font-semibold text-white cursor-pointer"
                    >
                      <LogIn size={13} />
                      Đăng nhập
                    </button>
                  </div>
                )}

                {/* Avatar Actions */}
                <div className="rounded-xl bg-[#1e1f26] border border-white/8 p-3.5 space-y-2.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Ảnh đại diện & Nhân vật
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="hidden"
                      onChange={handleAvatarFileSelected}
                    />
                    {accountUser && (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        data-testid="profile-upload-avatar-btn"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5865F2] hover:bg-[#4752C4] text-xs font-semibold text-white transition-colors cursor-pointer"
                      >
                        <ImagePlus size={14} />
                        Tải ảnh đại diện
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAvatarChibiPicker();
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-semibold text-slate-100 transition-colors cursor-pointer"
                    >
                      <Sparkles size={14} />
                      Đổi nhân vật Chibi
                    </button>
                    {accountUser && pendingAvatar && (
                      <button
                        type="button"
                        onClick={() => {
                          setPendingAvatar(null);
                          setAvatarDirty(true);
                          setErrorMsg(null);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-xs font-semibold text-rose-200 transition-colors cursor-pointer"
                      >
                        <Trash2 size={13} />
                        Gỡ ảnh
                      </button>
                    )}
                  </div>
                  {accountUser && (
                    <p className="text-[11px] text-slate-400">
                      Hỗ trợ PNG, JPG, WebP, GIF (tối đa 2MB, 2000×2000px).
                    </p>
                  )}
                </div>

                {/* Display Name */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">
                    Tên hiển thị
                  </label>
                  <input
                    type="text"
                    maxLength={24}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Nhập tên nhân vật..."
                    className="w-full rounded-xl bg-[#16171d] border border-white/10 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#5865F2]"
                  />
                </div>

                {/* Presence Status */}
                {accountUser && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">
                      Trạng thái
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {PRESENCE_ORDER.map((key) => {
                        const meta = PRESENCE_META[key];
                        const active = presenceStatus === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setPresenceStatus(key)}
                            className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#5865F2]/20 border-[#5865F2] text-white'
                                : 'bg-[#16171d] border-white/8 text-slate-300 hover:border-white/20'
                            }`}
                          >
                            <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${meta.dotClass}`} />
                            <span className="truncate">{meta.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Custom Bio Status */}
                {accountUser && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">
                      Trạng thái tùy chỉnh
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={bioStatus}
                      onChange={(e) => setBioStatus(e.target.value)}
                      placeholder="Hôm nay bạn đang vẽ gì?"
                      className="w-full rounded-xl bg-[#16171d] border border-white/10 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#5865F2]"
                    />
                  </div>
                )}

                {/* Birthday & Banner Color */}
                {accountUser && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
                        <Cake size={13} className="text-pink-400" />
                        Ngày sinh
                      </label>
                      <input
                        type="date"
                        value={birthday}
                        onChange={(e) => setBirthday(e.target.value)}
                        className="w-full rounded-xl bg-[#16171d] border border-white/10 px-3 py-2 text-sm text-white focus:outline-none focus:border-[#5865F2] [color-scheme:dark]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
                        <Palette size={13} className="text-indigo-400" />
                        Màu nền hồ sơ
                      </label>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {BANNER_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => setBannerColor(hex)}
                            aria-label={`Chọn màu ${hex}`}
                            className={`h-6 w-6 rounded-full border-2 transition-transform cursor-pointer ${
                              bannerColor.toUpperCase() === hex
                                ? 'border-white scale-110'
                                : 'border-transparent hover:scale-105'
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                        <input
                          type="color"
                          value={bannerColor}
                          onChange={(e) => setBannerColor(e.target.value.toUpperCase())}
                          className="h-6 w-7 rounded border border-white/20 bg-transparent cursor-pointer"
                          title="Chọn màu tùy chỉnh"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Future Cosmetics Slots (Viền hồ sơ & Khung avatar) */}
                <div className="rounded-xl bg-[#1e1f26] border border-white/8 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Viền hồ sơ & Khung avatar
                    </span>
                    <span className="rounded-full bg-amber-500/15 border border-amber-400/30 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                      Đang phát triển
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Khung avatar và viền hồ sơ từ Cửa hàng trang trí sẽ tự động hiển thị tại hồ sơ cá nhân của bạn và khi bạn bè bấm xem hồ sơ.
                  </p>
                  {isNotri && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenNotriModal();
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-pink-500/20 to-indigo-500/20 hover:from-pink-500/30 hover:to-indigo-500/30 border border-pink-400/35 text-xs font-semibold text-pink-100 cursor-pointer"
                    >
                      <Crown size={13} />
                      Tùy chỉnh màu gradient tên & chat NÔTRI
                    </button>
                  )}
                </div>

                {/* Alert / Status Messages */}
                {errorMsg && (
                  <div
                    role="alert"
                    className="rounded-xl bg-rose-500/15 border border-rose-400/35 px-3.5 py-2.5 text-xs text-rose-200 leading-relaxed"
                  >
                    {errorMsg}
                  </div>
                )}
                {successMsg && (
                  <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/35 px-3.5 py-2.5 text-xs text-emerald-200 flex items-center gap-1.5">
                    <Check size={14} />
                    {successMsg}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3.5 py-2 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-semibold text-slate-200 cursor-pointer"
                  >
                    Đóng
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveProfile()}
                    data-testid="profile-save-btn"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] disabled:opacity-50 text-xs font-bold text-white shadow-md cursor-pointer"
                  >
                    <Save size={14} />
                    {saving ? 'Đang lưu...' : 'Lưu hồ sơ'}
                  </button>
                </div>
              </div>
            ) : (
              /* Tab 2: Account Settings */
              <div className="space-y-3.5">
                {accountUser ? (
                  <>
                    <div className="rounded-xl bg-[#1e1f26] border border-white/8 p-4 space-y-3 text-xs">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/8">
                        <span className="text-slate-400 font-medium">ID người dùng</span>
                        <span className="font-mono font-bold text-white">@{accountUser.username}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/8">
                        <span className="text-slate-400 font-medium">Email</span>
                        <span className="font-semibold text-slate-100 truncate">{accountUser.email}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/8">
                        <span className="text-slate-400 font-medium">Phương thức đăng nhập</span>
                        <span className="font-semibold text-slate-100">
                          {accountUser.authProvider === 'firebase' ? 'Google' : 'Tài khoản Anva'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400 font-medium">Gói hội viên</span>
                        <span className="inline-flex items-center gap-1 font-bold text-pink-200">
                          {isNotri ? (
                            <>
                              <Crown size={13} />
                              {isNotriPro ? 'NÔTRI PRO' : 'NÔTRI'}
                              {expiryText ? ` (đến ${expiryText})` : ''}
                            </>
                          ) : (
                            <span className="text-slate-300 font-semibold">Thành viên thường</span>
                          )}
                        </span>
                      </div>
                      {accountUser.isAdmin && (
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/8">
                          <span className="text-slate-400 font-medium">Quyền hạn</span>
                          <span className="inline-flex items-center gap-1 font-bold text-rose-300">
                            <ShieldCheck size={13} />
                            Quản trị viên
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenAccountModal('account');
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white cursor-pointer"
                      >
                        <FolderOpen size={14} />
                        Quản lý bảng & phòng đã lưu
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenNotriModal();
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-pink-600 hover:opacity-95 text-xs font-semibold text-white cursor-pointer"
                      >
                        <Settings size={14} />
                        {isNotri ? 'Cài đặt NÔTRI' : 'Nâng cấp NÔTRI'}
                      </button>
                      {onLogout && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onLogout();
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-xs font-semibold text-rose-200 cursor-pointer ml-auto"
                        >
                          <LogOut size={14} />
                          Đăng xuất
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="rounded-xl bg-[#1e1f26] border border-white/8 p-5 text-center space-y-3">
                    <p className="text-sm font-semibold text-white">Bạn chưa đăng nhập</p>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Tạo tài khoản hoặc đăng nhập bằng Google để lưu tranh vẽ, đồng bộ hồ sơ cá nhân và kết bạn.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAccountModal('login');
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] text-xs font-bold text-white cursor-pointer"
                    >
                      <LogIn size={14} />
                      Đăng nhập / Đăng ký
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Right Column: Live Discord-style Profile Card Preview */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                Xem trước hồ sơ
              </div>
              <DiscordProfileCard
                displayName={displayName.trim() || accountUser?.displayName || guestName || 'Thành viên'}
                username={accountUser?.username ?? null}
                avatarId={avatarId}
                customAvatarUrl={pendingAvatar}
                presenceStatus={presenceStatus}
                bioStatus={bioStatus.trim() || null}
                birthday={birthday || null}
                createdAt={accountUser?.createdAt ?? null}
                profileBannerColor={bannerColor}
                profileBorderId={accountUser?.profileBorderId ?? null}
                decorationId={decorationId}
                isNotri={isNotri}
                isNotriPro={isNotriPro}
                isAdmin={Boolean(accountUser?.isAdmin)}
                notriStyle={isNotri ? notriStyle : null}
                isGuest={!accountUser}
              />
            </div>
          </div>
        </div>
      </section>
    </div>,
    document.body
  );
};
