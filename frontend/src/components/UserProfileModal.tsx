import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Cake,
  Check,
  Crown,
  FolderOpen,
  ImagePlus,
  KeyRound,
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
  accountChangePassword,
  accountUpdateProfile,
  type AccountUser,
} from '../services/accountAuth';
import { NOTRI_AVATAR_MAX_BYTES, NOTRI_AVATAR_MAX_DIMENSION } from '../utils/notriLogic';
import { DiscordProfileCard, PRESENCE_META } from './DiscordProfileCard';
import type { DecorationId } from './DecorationFrame';

const BANNER_SWATCHES = [
  '#0A1936', // Rift Deep Navy (Default)
  '#1E3A8A', // Cobalt Sector
  '#2563EB', // Anva Blue
  '#0284C7', // Rift Cyan
  '#047857', // Signal Emerald
  '#D97706', // Endfield Amber
  '#DC2626', // Alert Red
  '#111827', // Tactical Ink
];

const PRESENCE_ORDER: PresenceStatus[] = ['online', 'idle', 'dnd', 'invisible'];

export interface UserProfileModalProps {
  isOpen: boolean;
  initialTab?: 'profile' | 'account';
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

/**
 * Discord-inspired Profile & Personal Settings modal built in Anva World's sharp tactical aesthetic
 * with the Rift Arena deep-space navy backdrop (#020617 / #071124 / #0A1936).
 */
export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  isOpen,
  initialTab = 'profile',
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
  const [activeTab, setActiveTab] = useState<'profile' | 'account'>(initialTab);
  const [displayName, setDisplayName] = useState('');
  const [birthday, setBirthday] = useState('');
  const [presenceStatus, setPresenceStatus] = useState<PresenceStatus>('online');
  const [bioStatus, setBioStatus] = useState('');
  const [bannerColor, setBannerColor] = useState('#0A1936');
  const [pendingAvatar, setPendingAvatar] = useState<string | null>(null);
  const [avatarDirty, setAvatarDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    setDisplayName(accountUser?.displayName || guestName || 'Thành viên');
    setBirthday(accountUser?.birthday || '');
    setPresenceStatus(accountUser?.presenceStatus || 'online');
    setBioStatus(accountUser?.bioStatus || '');
    setBannerColor(accountUser?.profileBannerColor || '#0A1936');
    setPendingAvatar(accountUser?.customAvatarUrl ?? customAvatarUrl ?? null);
    setAvatarDirty(false);
    setErrorMsg(null);
    setSuccessMsg(null);
    setShowChangePassword(false);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setPwError(null);
    setPwSuccess(null);
  }, [isOpen, initialTab, accountUser, guestName, customAvatarUrl]);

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
      setErrorMsg('Chỉ hỗ trợ PNG, JPG, WebP, GIF.');
      return;
    }
    if (file.size > NOTRI_AVATAR_MAX_BYTES) {
      setErrorMsg('Ảnh tối đa 2MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        setErrorMsg('Không thể đọc ảnh.');
        return;
      }
      const img = new Image();
      img.onload = () => {
        if (
          img.naturalWidth > NOTRI_AVATAR_MAX_DIMENSION ||
          img.naturalHeight > NOTRI_AVATAR_MAX_DIMENSION
        ) {
          setErrorMsg(`Tối đa ${NOTRI_AVATAR_MAX_DIMENSION}×${NOTRI_AVATAR_MAX_DIMENSION}px.`);
          return;
        }
        setPendingAvatar(dataUrl);
        setAvatarDirty(true);
      };
      img.onerror = () => {
        setErrorMsg('Ảnh không hợp lệ.');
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
      setErrorMsg('Nhập tên hiển thị.');
      return;
    }

    if (!accountUser) {
      onGuestNameChange?.(trimmedName.slice(0, 24));
      setSuccessMsg('Đã lưu tên.');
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
      setSuccessMsg('Đã lưu.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lưu thất bại.');
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);
    if (newPassword.length < 8) {
      setPwError('Tối thiểu 8 ký tự.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwError('Mật khẩu không khớp.');
      return;
    }
    setPwBusy(true);
    try {
      const res = await accountChangePassword({
        currentPassword: accountUser?.hasLocalPassword === false ? undefined : currentPassword,
        newPassword,
        confirmPassword: confirmNewPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      onProfileSaved(res.user);
      setPwSuccess('Đã đổi mật khẩu.');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Đổi mật khẩu thất bại.');
    } finally {
      setPwBusy(false);
    }
  };

  const expiryText = accountUser?.notriExpiresAt
    ? new Date(accountUser.notriExpiresAt).toLocaleDateString('vi-VN')
    : null;

  return createPortal(
    <div
      className="fixed inset-0 z-[220] flex items-center justify-center bg-[#020617]/80 backdrop-blur-sm p-3 sm:p-4"
      onMouseDown={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Hồ sơ & Cài đặt"
        data-testid="user-profile-modal"
        onMouseDown={(e) => e.stopPropagation()}
        className="relative w-full max-w-4xl max-h-[90vh] overflow-hidden bg-[#071124] text-white shadow-[0_28px_80px_rgba(2,6,23,0.92)] border border-blue-400/25 flex flex-col"
      >
        {/* Rift Arena Cosmic Top Accent Strip */}
        <div className="h-[3px] w-full bg-[#020617] flex shrink-0">
          <div className="w-24 bg-[#2563EB]" />
          <div className="w-14 bg-[#38BDF8]" />
          <div className="w-6 bg-[#FACC15]" />
          <div className="flex-1 bg-blue-950/60" />
        </div>

        {/* Main Discord-Style Split Layout: Left Navigation Rail + Right Workspace */}
        <div className="flex flex-col md:flex-row flex-1 min-h-0">
          {/* Discord-Style Left Sidebar */}
          <aside className="w-full md:w-52 shrink-0 bg-[#040B1A] border-b md:border-b-0 md:border-r border-blue-400/18 flex flex-col justify-between">
            <div>
              <div className="px-4 py-3.5 border-b border-blue-400/15 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono-tech text-[10px] font-bold tracking-[0.2em] text-[#38BDF8] uppercase">
                    ANVA // USER
                  </div>
                  <div className="text-xs font-bold text-white truncate mt-0.5">
                    {accountUser ? `@${accountUser.username}` : guestName || 'Khách'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Đóng"
                  className="md:hidden h-7 w-7 border border-blue-400/20 text-slate-400 hover:text-white hover:border-[#38BDF8] flex items-center justify-center cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>

              <nav className="p-2 flex md:flex-col gap-1">
                <button
                  type="button"
                  data-testid="profile-tab-profile"
                  onClick={() => setActiveTab('profile')}
                  className={`flex-1 md:flex-none flex items-center gap-2.5 px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                    activeTab === 'profile'
                      ? 'bg-[#2563EB]/22 text-white border-l-2 border-[#38BDF8]'
                      : 'text-slate-400 hover:text-white hover:bg-blue-950/50 border-l-2 border-transparent'
                  }`}
                >
                  <UserRound size={15} className={activeTab === 'profile' ? 'text-[#38BDF8]' : ''} />
                  <span>Hồ sơ</span>
                </button>

                <button
                  type="button"
                  data-testid="profile-tab-settings"
                  onClick={() => setActiveTab('account')}
                  className={`flex-1 md:flex-none flex items-center gap-2.5 px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                    activeTab === 'account'
                      ? 'bg-[#2563EB]/22 text-white border-l-2 border-[#38BDF8]'
                      : 'text-slate-400 hover:text-white hover:bg-blue-950/50 border-l-2 border-transparent'
                  }`}
                >
                  <Settings size={15} className={activeTab === 'account' ? 'text-[#38BDF8]' : ''} />
                  <span>Cài đặt</span>
                </button>

                <div className="hidden md:block my-1.5 border-t border-blue-400/15" />

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAvatarChibiPicker();
                  }}
                  className="hidden md:flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white hover:bg-blue-950/50 border-l-2 border-transparent transition-colors cursor-pointer"
                >
                  <Sparkles size={15} className="text-[#FACC15]" />
                  <span>Đổi nhân vật</span>
                </button>

                {accountUser && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenNotriModal();
                    }}
                    className="hidden md:flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white hover:bg-blue-950/50 border-l-2 border-transparent transition-colors cursor-pointer"
                  >
                    <Crown size={15} className="text-[#FACC15]" />
                    <span>{isNotri ? 'NOTRI' : 'Nâng cấp NOTRI'}</span>
                  </button>
                )}
              </nav>
            </div>

            {/* Bottom Logout / Login Action */}
            <div className="hidden md:block p-2 border-t border-blue-400/15">
              {accountUser && onLogout ? (
                <button
                  type="button"
                  data-testid="profile-sidebar-logout-btn"
                  onClick={() => {
                    onClose();
                    onLogout();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold text-red-400 hover:text-red-200 hover:bg-red-950/40 transition-colors cursor-pointer"
                >
                  <LogOut size={15} />
                  <span>Đăng xuất</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAccountModal('login');
                  }}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-bold text-white transition-colors cursor-pointer"
                >
                  <LogIn size={14} />
                  <span>Đăng nhập</span>
                </button>
              )}
            </div>
          </aside>

          {/* Right Pane */}
          <div className="flex-1 flex flex-col min-h-0 bg-[#071124]">
            {/* Pane Header */}
            <div className="px-5 py-3 border-b border-blue-400/15 flex items-center justify-between gap-3 shrink-0 bg-[#050D1E]">
              <h2 className="font-display text-sm sm:text-base font-bold tracking-wide text-white">
                {activeTab === 'profile' ? 'Hồ sơ' : 'Cài đặt'}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng"
                className="hidden md:flex h-8 w-8 border border-blue-400/20 text-slate-400 hover:text-white hover:border-[#38BDF8] hover:bg-[#0A1936] items-center justify-center transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              <div className="grid grid-cols-1 lg:grid-cols-[1.12fr_0.88fr] gap-5 items-start">
                {/* Left Editor Column */}
                {activeTab === 'profile' ? (
                  <div className="space-y-4">
                    {!accountUser && (
                      <div className="bg-[#0A1936] border border-[#2563EB]/45 px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-xs font-semibold text-slate-200">
                          Chế độ Khách
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenAccountModal('login');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-bold text-white cursor-pointer"
                        >
                          <LogIn size={13} />
                          Đăng nhập
                        </button>
                      </div>
                    )}

                    {/* Avatar & Character Actions */}
                    <div className="bg-[#040B1A] border border-blue-400/20 p-3 space-y-2.5">
                      <div className="font-mono-tech text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                        Avatar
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
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-bold text-white transition-colors cursor-pointer"
                          >
                            <ImagePlus size={14} />
                            Đổi avatar
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenAvatarChibiPicker();
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0A1936] hover:bg-blue-950 border border-blue-400/25 text-xs font-semibold text-slate-100 transition-colors cursor-pointer"
                        >
                          <Sparkles size={14} className="text-[#FACC15]" />
                          Đổi nhân vật
                        </button>
                        {accountUser && pendingAvatar && (
                          <button
                            type="button"
                            onClick={() => {
                              setPendingAvatar(null);
                              setAvatarDirty(true);
                              setErrorMsg(null);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-red-950/50 hover:bg-red-900/60 border border-red-400/35 text-xs font-semibold text-red-200 transition-colors cursor-pointer"
                          >
                            <Trash2 size={13} />
                            Gỡ
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Display Name */}
                    <div className="space-y-1.5">
                      <label className="block font-mono-tech text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                        Tên hiển thị
                      </label>
                      <input
                        type="text"
                        maxLength={24}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Tên hiển thị"
                        className="w-full bg-[#040B1A] border border-blue-400/25 px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#38BDF8]"
                      />
                    </div>

                    {/* Presence Status */}
                    {accountUser && (
                      <div className="space-y-1.5">
                        <label className="block font-mono-tech text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                          Trạng thái
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          {PRESENCE_ORDER.map((key) => {
                            const meta = PRESENCE_META[key];
                            const active = presenceStatus === key;
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => setPresenceStatus(key)}
                                className={`flex items-center gap-2 px-3 py-2 border text-xs font-semibold transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-[#2563EB]/25 border-[#38BDF8] text-white'
                                    : 'bg-[#040B1A] border-blue-400/18 text-slate-300 hover:border-blue-400/40'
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

                    {/* Bio Status */}
                    {accountUser && (
                      <div className="space-y-1.5">
                        <label className="block font-mono-tech text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                          Giới thiệu
                        </label>
                        <input
                          type="text"
                          maxLength={120}
                          value={bioStatus}
                          onChange={(e) => setBioStatus(e.target.value)}
                          placeholder="Ghi chú ngắn..."
                          className="w-full bg-[#040B1A] border border-blue-400/25 px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#38BDF8]"
                        />
                      </div>
                    )}

                    {/* Birthday & Banner Color */}
                    {accountUser && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <label className="flex items-center gap-1.5 font-mono-tech text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                            <Cake size={12} className="text-[#38BDF8]" />
                            Sinh nhật
                          </label>
                          <input
                            type="date"
                            value={birthday}
                            onChange={(e) => setBirthday(e.target.value)}
                            className="w-full bg-[#040B1A] border border-blue-400/25 px-3 py-2 text-xs font-mono-tech text-white focus:outline-none focus:border-[#38BDF8] [color-scheme:dark]"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="flex items-center gap-1.5 font-mono-tech text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                            <Palette size={12} className="text-[#38BDF8]" />
                            Màu bìa
                          </label>
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            {BANNER_SWATCHES.map((hex) => (
                              <button
                                key={hex}
                                type="button"
                                onClick={() => setBannerColor(hex)}
                                aria-label={`Màu ${hex}`}
                                className={`h-6 w-6 border transition-transform cursor-pointer ${
                                  bannerColor.toUpperCase() === hex
                                    ? 'border-[#FACC15] scale-110 ring-1 ring-[#FACC15]'
                                    : 'border-blue-400/30 hover:scale-105'
                                }`}
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                            <input
                              type="color"
                              value={bannerColor}
                              onChange={(e) => setBannerColor(e.target.value.toUpperCase())}
                              className="h-6 w-7 border border-blue-400/30 bg-transparent cursor-pointer"
                              title="Màu tùy chọn"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Alert / Status Messages */}
                    {errorMsg && (
                      <div
                        role="alert"
                        className="bg-red-950/60 border border-red-400/45 px-3 py-2 text-xs text-red-200"
                      >
                        {errorMsg}
                      </div>
                    )}
                    {successMsg && (
                      <div className="bg-emerald-950/60 border border-emerald-400/45 px-3 py-2 text-xs text-emerald-200 flex items-center gap-1.5">
                        <Check size={14} />
                        {successMsg}
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={onClose}
                        className="px-3.5 py-2 bg-[#040B1A] hover:bg-[#0A1936] border border-blue-400/20 text-xs font-semibold text-slate-300 cursor-pointer"
                      >
                        Đóng
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleSaveProfile()}
                        data-testid="profile-save-btn"
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-xs font-bold text-white cursor-pointer"
                      >
                        <Save size={14} />
                        {saving ? 'Đang lưu...' : 'Lưu'}
                      </button>
                    </div>
                  </div>
                ) : (
                  /* Tab 2: Personal Settings */
                  <div className="space-y-3.5">
                    {accountUser ? (
                      <>
                        <div className="bg-[#040B1A] border border-blue-400/20 divide-y divide-blue-400/12 text-xs">
                          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                            <span className="text-slate-400">ID</span>
                            <span className="font-mono-tech font-bold text-white">@{accountUser.username}</span>
                          </div>
                          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                            <span className="text-slate-400">Email</span>
                            <span className="font-mono-tech text-slate-100 truncate">{accountUser.email}</span>
                          </div>
                          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                            <span className="text-slate-400">Đăng nhập</span>
                            <span className="font-semibold text-slate-100">
                              {accountUser.authProvider === 'firebase' ? 'Google' : 'Anva'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                            <span className="text-slate-400">Gói</span>
                            <span className="inline-flex items-center gap-1 font-mono-tech font-bold text-[#FACC15]">
                              {isNotri ? (
                                <>
                                  <Crown size={12} />
                                  {isNotriPro ? 'NOTRI PRO' : 'NOTRI'}
                                  {expiryText ? ` · ${expiryText}` : ''}
                                </>
                              ) : (
                                <span className="text-slate-300 font-sans font-semibold">Thường</span>
                              )}
                            </span>
                          </div>
                          {accountUser.isAdmin && (
                            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                              <span className="text-slate-400">Vai trò</span>
                              <span className="inline-flex items-center gap-1 font-mono-tech font-bold text-red-300">
                                <ShieldCheck size={12} />
                                ADMIN
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Change Password */}
                        <div
                          data-testid="profile-change-password-section"
                          className="bg-[#040B1A] border border-blue-400/20 overflow-hidden"
                        >
                          <button
                            type="button"
                            data-testid="profile-toggle-change-password"
                            onClick={() => {
                              setShowChangePassword((v) => !v);
                              setPwError(null);
                              setPwSuccess(null);
                            }}
                            className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-white hover:bg-[#0A1936]/70 transition-colors cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-2">
                              <KeyRound size={14} className="text-[#38BDF8]" />
                              {accountUser.hasLocalPassword === false ? 'Đặt mật khẩu' : 'Đổi mật khẩu'}
                            </span>
                            <span className="font-mono-tech text-[10.5px] text-[#38BDF8]">
                              {showChangePassword ? '−' : '+'}
                            </span>
                          </button>

                          {showChangePassword && (
                            <form
                              onSubmit={(e) => void handleChangePassword(e)}
                              className="px-3.5 pb-3.5 pt-2.5 border-t border-blue-400/15 space-y-2.5"
                            >
                              {accountUser.hasLocalPassword !== false && (
                                <input
                                  type="password"
                                  required
                                  autoComplete="current-password"
                                  placeholder="Mật khẩu hiện tại"
                                  value={currentPassword}
                                  onChange={(e) => setCurrentPassword(e.target.value)}
                                  className="w-full bg-[#020617] border border-blue-400/25 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#38BDF8]"
                                />
                              )}

                              <input
                                type="password"
                                required
                                minLength={8}
                                autoComplete="new-password"
                                placeholder="Mật khẩu mới (≥ 8 ký tự)"
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                className="w-full bg-[#020617] border border-blue-400/25 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#38BDF8]"
                              />

                              <input
                                type="password"
                                required
                                minLength={8}
                                autoComplete="new-password"
                                placeholder="Xác nhận mật khẩu mới"
                                value={confirmNewPassword}
                                onChange={(e) => setConfirmNewPassword(e.target.value)}
                                className={`w-full bg-[#020617] border px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none ${
                                  confirmNewPassword.length > 0 && confirmNewPassword !== newPassword
                                    ? 'border-red-400'
                                    : 'border-blue-400/25 focus:border-[#38BDF8]'
                                }`}
                              />

                              {pwError && (
                                <div
                                  role="alert"
                                  className="bg-red-950/60 border border-red-400/45 px-3 py-1.5 text-[11px] text-red-200"
                                >
                                  {pwError}
                                </div>
                              )}
                              {pwSuccess && (
                                <div className="bg-emerald-950/60 border border-emerald-400/45 px-3 py-1.5 text-[11px] text-emerald-200 flex items-center gap-1.5">
                                  <Check size={12} />
                                  <span>{pwSuccess}</span>
                                </div>
                              )}

                              <button
                                type="submit"
                                disabled={
                                  pwBusy ||
                                  (confirmNewPassword.length > 0 && confirmNewPassword !== newPassword)
                                }
                                data-testid="profile-change-pw-submit"
                                className="w-full py-2 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-xs font-bold text-white transition-colors cursor-pointer"
                              >
                                {pwBusy ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
                              </button>
                            </form>
                          )}
                        </div>

                        {/* Quick Actions */}
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenAccountModal('account');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#040B1A] hover:bg-[#0A1936] border border-blue-400/25 text-xs font-semibold text-white cursor-pointer"
                          >
                            <FolderOpen size={14} className="text-[#38BDF8]" />
                            Bảng đã lưu
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenNotriModal();
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-bold text-white cursor-pointer"
                          >
                            <Crown size={14} className="text-[#FACC15]" />
                            {isNotri ? 'Cài đặt NOTRI' : 'Nâng cấp NOTRI'}
                          </button>
                          {onLogout && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onLogout();
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-2 bg-red-950/50 hover:bg-red-900/60 border border-red-400/35 text-xs font-semibold text-red-200 cursor-pointer ml-auto"
                            >
                              <LogOut size={14} />
                              Đăng xuất
                            </button>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="bg-[#040B1A] border border-blue-400/20 p-5 text-center space-y-3">
                        <p className="text-sm font-bold text-white">Chưa đăng nhập</p>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenAccountModal('login');
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-bold text-white cursor-pointer"
                        >
                          <LogIn size={14} />
                          Đăng nhập
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Right Column: Live Discord-style Profile Card Preview */}
                <div className="space-y-2">
                  <div className="font-mono-tech text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
                    Xem trước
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
                    xp={accountUser?.xp ?? 0}
                    easterEggIds={accountUser?.easterEggIds ?? []}
                    isGuest={!accountUser}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>,
    document.body
  );
};
