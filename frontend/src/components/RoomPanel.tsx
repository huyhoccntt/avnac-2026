import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Crosshair,
  Download,
  Globe,
  GraduationCap,
  KeyRound,
  Lock,
  Megaphone,
  Mic,
  MicOff,
  Upload,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { ANVA_CONFIG, isPublicRoom, PUBLIC_ROOMS_META } from '../config/anvaConfig';
import { getChibiById } from '../data/chibiRoster';
import { useLanguage } from '../i18n/LanguageContext';
import { ChibiUser } from '../types/board';
import {
  buildGradientTextInlineStyle,
  DEFAULT_NOTRI_STYLE,
  hasNotriAccess,
} from '../utils/notriLogic';
import { AdminBadge, NotriBadge } from './RoleBadges';

export const PRESET_PUBLIC_ROOMS = PUBLIC_ROOMS_META.map((r) => ({
  id: r.id,
  labelVi: r.id === 'ANVA-PUBLIC' ? 'Phòng chung cộng đồng' : 'Phòng học tập chung',
  labelEn: r.id === 'ANVA-PUBLIC' ? 'Shared Public Room' : 'Shared Study Hall',
}));

export interface SwitchRoomOptions {
  password?: string;
  setPassword?: string;
  captchaToken?: string;
  isCreatePrivate?: boolean;
}

interface RoomPanelProps {
  open: boolean;
  roomId: string;
  selfId: string;
  users: ChibiUser[];
  isConnected: boolean;
  livePingMs?: number | null;
  onOpenNetworkTest?: () => void;
  isTeacherSelf: boolean;
  targetedUserId: string | null;
  isRoomPasswordProtected?: boolean;
  canManageRoomPassword?: boolean;
  canEditInfoCenter?: boolean;
  onEditInfoCenter?: () => void;
  onUpdateRoomPassword?: (nextPassword: string | null) => void;
  onFocusUser: (user: ChibiUser) => void;
  onToggleTargetUser: (userId: string) => void;
  onSwitchRoom: (nextRoomId: string, options?: SwitchRoomOptions) => void;
  onExportPrivateRoomFile?: () => void;
  onUploadPrivateRoomSessionFile?: (file: File, preferredRoomId?: string) => void;
  onClickSelfAvatar?: () => void;
  onClose: () => void;
}

export const RoomPanel: React.FC<RoomPanelProps> = ({
  open,
  roomId,
  selfId,
  users,
  isConnected,
  livePingMs = null,
  onOpenNetworkTest,
  isTeacherSelf,
  targetedUserId,
  isRoomPasswordProtected = false,
  canManageRoomPassword = false,
  canEditInfoCenter = false,
  onEditInfoCenter,
  onUpdateRoomPassword,
  onFocusUser,
  onToggleTargetUser,
  onSwitchRoom,
  onExportPrivateRoomFile,
  onUploadPrivateRoomSessionFile,
  onClickSelfAvatar,
  onClose,
}) => {
  const { t, isEn } = useLanguage();
  const [copied, setCopied] = useState(false);
  const [joinInput, setJoinInput] = useState(roomId);
  const [privateRoomInput, setPrivateRoomInput] = useState('');
  const [privateRoomPassword, setPrivateRoomPassword] = useState('');
  const [managePasswordInput, setManagePasswordInput] = useState('');
  const sessionUploadInputRef = useRef<HTMLInputElement | null>(null);
  const [publicRoomCounts, setPublicRoomCounts] = useState<Record<string, { userCount: number; maxUsers: number }>>({});

  useEffect(() => {
    setJoinInput(roomId);
  }, [roomId]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch('/api/rooms/public-status', { credentials: 'same-origin' });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          maxUsers?: number;
          rooms?: Array<{ roomId: string; userCount: number; maxUsers: number }>;
        };
        if (cancelled || !Array.isArray(data.rooms)) return;
        const next: Record<string, { userCount: number; maxUsers: number }> = {};
        for (const entry of data.rooms) {
          next[entry.roomId] = {
            userCount: Number(entry.userCount) || 0,
            maxUsers: Number(entry.maxUsers) || ANVA_CONFIG.security.publicRoomMaxUsers,
          };
        }
        setPublicRoomCounts(next);
      } catch {
        // ignore transient network errors
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, roomId, users.length]);

  if (!open) return null;

  const isCurrentPublic = isPublicRoom(roomId);

  const handleCopyInvite = async () => {
    const url = new URL(window.location.href);
    url.searchParams.set('room', roomId);
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinInput.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (cleaned && cleaned !== roomId) {
      onSwitchRoom(cleaned);
    }
  };

  return (
    <div
      data-testid="room-panel"
      className="fixed top-16 right-3 z-40 w-80 max-w-[calc(100vw-24px)] bg-white border border-slate-200 shadow-2xl overflow-hidden"
      role="dialog"
      aria-label="Thành viên trong phòng học"
    >
      <div className="h-1 w-full bg-[#111827] flex">
        <div className="w-16 bg-[#FACC15]" />
        <div className="w-10 bg-[#2563EB]" />
      </div>

      <div className="p-4 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[#2563EB]" />
          <h2 className="font-display text-sm font-bold text-[#111827]">
            {t('Phòng học', 'Room')} ({users.length})
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Đóng danh sách phòng', 'Close room panel')}
          className="p-1 text-slate-400 hover:text-slate-900"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-4 border-b border-slate-100 bg-slate-50 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <span className="text-[11px] text-slate-500 block">
              {t('Mã phòng hiện tại', 'Current Room ID')}
            </span>
            <div className="flex items-center gap-1.5">
              <span className="font-mono-tech text-sm font-bold text-[#111827]">{roomId}</span>
              {!isCurrentPublic && isRoomPasswordProtected && (
                <Lock className="h-3.5 w-3.5 text-[#2563EB]" aria-label={t('Có mật khẩu', 'Password protected')} />
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopyInvite}
            className="h-8 px-3 flex items-center gap-1.5 text-xs font-semibold bg-[#111827] text-white hover:bg-slate-800 whitespace-nowrap"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#FACC15]" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? t('Đã chép link', 'Link Copied') : t('Mời bạn học', 'Copy Invite')}</span>
          </button>
        </div>

        {canEditInfoCenter && onEditInfoCenter && (
          <button
            type="button"
            data-testid="room-panel-edit-info-center-btn"
            onClick={() => {
              onClose();
              onEditInfoCenter();
            }}
            className="w-full h-8 px-3 flex items-center justify-center gap-1.5 text-xs font-semibold bg-white border border-[#2563EB]/35 text-[#2563EB] hover:bg-[#2563EB] hover:text-white transition-colors cursor-pointer"
          >
            <Megaphone className="h-3.5 w-3.5" />
            <span>{t('Chỉnh sửa bảng INFO CENTER', 'Edit INFO CENTER Billboard')}</span>
          </button>
        )}

        {/* 2 Official Public Rooms */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-medium text-slate-600 flex items-center gap-1.5">
            <Globe className="h-3.5 w-3.5 text-[#2563EB]" />
            <span>{t('Phòng công khai', 'Public Rooms')}</span>
          </span>
          <div className="grid grid-cols-1 gap-1">
            {PRESET_PUBLIC_ROOMS.map((preset) => {
              const isCurrent = roomId.trim().toUpperCase() === preset.id;
              const stats = publicRoomCounts[preset.id];
              const count = isCurrent ? users.length : stats?.userCount ?? 0;
              const max = stats?.maxUsers ?? ANVA_CONFIG.security.publicRoomMaxUsers;
              const isFull = !isCurrent && count >= max;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`preset-room-${preset.id}`}
                  onClick={() => {
                    if (!isCurrent) {
                      setJoinInput(preset.id);
                      onSwitchRoom(preset.id);
                    }
                  }}
                  className={`w-full px-2.5 py-1.5 border text-left flex items-center justify-between gap-2 transition-colors ${
                    isCurrent
                      ? 'bg-[#111827] text-white border-[#111827]'
                      : isFull
                      ? 'bg-red-50/70 text-red-700 border-red-200 hover:border-red-300'
                      : 'bg-white text-[#111827] border-slate-200 hover:border-[#2563EB] hover:bg-blue-50/40'
                  }`}
                >
                  <div className="min-w-0">
                    <span className="font-mono-tech text-[11px] font-bold block leading-tight">
                      {preset.id}
                    </span>
                    <span
                      className={`text-[10px] truncate block ${
                        isCurrent ? 'text-slate-300' : isFull ? 'text-red-500' : 'text-slate-500'
                      }`}
                    >
                      {isEn ? preset.labelEn : preset.labelVi}
                    </span>
                  </div>
                  <span
                    data-testid={`preset-room-count-${preset.id}`}
                    className={`font-mono-tech text-[10.5px] font-bold tabular-nums shrink-0 ${
                      isCurrent ? 'text-[#FACC15]' : isFull ? 'text-red-600' : 'text-slate-600'
                    }`}
                  >
                    {count}/{max}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleJoinSubmit} className="flex items-center gap-1.5 pt-1 border-t border-slate-200/80">
          <label htmlFor="room-code-input" className="sr-only">
            {t('Đổi mã phòng học', 'Change room ID')}
          </label>
          <input
            id="room-code-input"
            data-testid="room-code-input"
            type="text"
            value={joinInput}
            onChange={(e) => setJoinInput(e.target.value)}
            maxLength={24}
            placeholder={t('Nhập mã phòng...', 'Enter room code...')}
            className="flex-1 h-8 px-2.5 text-xs font-mono-tech uppercase bg-white border border-slate-200 focus:border-[#2563EB] focus:outline-none"
          />
          <button
            type="submit"
            data-testid="join-room-code-btn"
            className="h-8 px-3 text-xs font-semibold bg-[#2563EB] text-white hover:bg-blue-700 whitespace-nowrap"
          >
            {t('Vào phòng', 'Join')}
          </button>
        </form>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const customClean = privateRoomInput
              .trim()
              .toUpperCase()
              .replace(/[^A-Z0-9_-]/g, '');
            const code =
              customClean && !isPublicRoom(customClean)
                ? customClean
                : `ANVA-P${Math.floor(100 + Math.random() * 900)}`;
            const trimmedPw = privateRoomPassword.trim();
            setJoinInput(code);
            setPrivateRoomInput('');
            setPrivateRoomPassword('');
            onSwitchRoom(code, {
              setPassword: trimmedPw || undefined,
              isCreatePrivate: true,
            });
          }}
          className="space-y-1.5 pt-1 border-t border-slate-200/80"
        >
          <div className="flex items-center justify-between">
            <label htmlFor="private-room-id-input" className="text-[11px] font-medium text-slate-600">
              {t('Tạo phòng riêng', 'Create Private Room')}
            </label>
            <span className="text-[10.5px] font-medium text-slate-500 whitespace-nowrap">
              {isCurrentPublic
                ? t('Phòng công khai', 'Public Room')
                : t('Phòng riêng', 'Private Room')}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              id="private-room-id-input"
              data-testid="private-room-id-input"
              type="text"
              value={privateRoomInput}
              onChange={(e) => setPrivateRoomInput(e.target.value)}
              maxLength={24}
              placeholder={t('Mã phòng riêng', 'Private room ID')}
              className="flex-1 h-8 px-2.5 text-xs font-mono-tech uppercase bg-white border border-slate-200 focus:border-[#2563EB] focus:outline-none"
            />
            <button
              type="submit"
              data-testid="create-private-room-btn"
              className="h-8 px-3 text-xs font-semibold bg-white border border-[#2563EB]/50 text-[#2563EB] hover:bg-blue-50 transition-colors whitespace-nowrap"
            >
              {t('Tạo phòng', 'Create')}
            </button>
          </div>
          <input
            id="private-room-password-input"
            data-testid="private-room-password-input"
            type="password"
            value={privateRoomPassword}
            onChange={(e) => setPrivateRoomPassword(e.target.value)}
            maxLength={64}
            placeholder={t('Mật khẩu phòng tùy chọn', 'Optional room password')}
            aria-label={t('Mật khẩu phòng riêng', 'Private room password')}
            className="w-full h-8 px-2.5 text-xs bg-white border border-slate-200 focus:border-[#2563EB] focus:outline-none"
          />
          <div className="p-2 bg-amber-50 border border-amber-200 text-[10.5px] text-amber-900 leading-snug flex items-start gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
            <span>
              {t(
                'Phòng riêng chỉ lưu tạm tối đa 24h khi trống. Hãy tải tệp (.anva.json) để tự tải lại và tạo lại phòng bất cứ lúc nào.',
                'Private rooms are kept for 24h when empty. Download (.anva.json) and re-upload anytime to recreate the room.'
              )}
            </span>
          </div>
          {(onExportPrivateRoomFile || onUploadPrivateRoomSessionFile) && (
            <div className="flex items-center gap-1.5">
              {!isCurrentPublic && onExportPrivateRoomFile && (
                <button
                  type="button"
                  data-testid="room-panel-export-private-btn"
                  onClick={onExportPrivateRoomFile}
                  className="flex-1 h-8 px-2 flex items-center justify-center gap-1 text-[11px] font-semibold bg-white border border-slate-300 text-slate-700 hover:border-[#2563EB] hover:text-[#2563EB] transition-colors whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5 shrink-0" />
                  <span>{t('Lưu tệp phòng', 'Save File')}</span>
                </button>
              )}
              {onUploadPrivateRoomSessionFile && (
                <>
                  <input
                    ref={sessionUploadInputRef}
                    type="file"
                    accept=".json,.anva.json,application/json"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) {
                        const preferred = privateRoomInput
                          .trim()
                          .toUpperCase()
                          .replace(/[^A-Z0-9_-]/g, '');
                        onUploadPrivateRoomSessionFile(
                          file,
                          preferred && !isPublicRoom(preferred) ? preferred : undefined
                        );
                      }
                    }}
                  />
                  <button
                    type="button"
                    data-testid="room-panel-upload-private-btn"
                    onClick={() => sessionUploadInputRef.current?.click()}
                    className="flex-1 h-8 px-2 flex items-center justify-center gap-1 text-[11px] font-semibold bg-[#111827] text-white hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    <Upload className="h-3.5 w-3.5 shrink-0" />
                    <span>{t('Up tệp tạo lại phòng', 'Upload Session')}</span>
                  </button>
                </>
              )}
            </div>
          )}
        </form>

        {/* Manage current Private room password (host/owner only) */}
        {!isCurrentPublic && canManageRoomPassword && onUpdateRoomPassword && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = managePasswordInput.trim();
              if (!clean) return;
              onUpdateRoomPassword(clean);
              setManagePasswordInput('');
            }}
            className="space-y-1.5 pt-2 border-t border-slate-200/80"
          >
            <div className="flex items-center justify-between text-[11px] text-slate-600">
              <span className="flex items-center gap-1 font-medium">
                <KeyRound className="h-3.5 w-3.5 text-[#2563EB]" />
                <span>{t('Mật khẩu phòng này', 'Room Password')}</span>
              </span>
              {isRoomPasswordProtected && (
                <button
                  type="button"
                  data-testid="remove-room-password-btn"
                  onClick={() => onUpdateRoomPassword(null)}
                  className="text-[10.5px] font-semibold text-red-600 hover:underline"
                >
                  {t('Gỡ mật khẩu', 'Remove')}
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="password"
                data-testid="manage-room-password-input"
                value={managePasswordInput}
                onChange={(e) => setManagePasswordInput(e.target.value)}
                minLength={4}
                maxLength={64}
                placeholder={
                  isRoomPasswordProtected
                    ? t('Đổi mật khẩu mới...', 'New password...')
                    : t('Đặt mật khẩu...', 'Set password...')
                }
                className="flex-1 h-8 px-2.5 text-xs bg-white border border-slate-200 focus:border-[#2563EB] focus:outline-none"
              />
              <button
                type="submit"
                data-testid="manage-room-password-submit"
                disabled={managePasswordInput.trim().length < 4}
                className="h-8 px-2.5 text-xs font-semibold bg-[#111827] text-white hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
              >
                {t('Lưu', 'Save')}
              </button>
            </div>
          </form>
        )}

        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>{t('Trạng thái đồng bộ', 'Sync Status')}</span>
          <div className="flex items-center gap-2">
            <span className="font-medium text-slate-700">
              {isConnected ? t('Đã kết nối', 'Connected') : t('Đang kết nối lại...', 'Reconnecting...')}
              {livePingMs !== null ? ` · ${livePingMs}ms` : ''}
            </span>
            {onOpenNetworkTest && (
              <button
                type="button"
                data-testid="room-panel-network-test-btn"
                onClick={() => {
                  onClose();
                  onOpenNetworkTest();
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-slate-200 hover:border-[#2563EB] text-[10px] font-semibold text-[#2563EB] transition-colors cursor-pointer"
              >
                <Wifi className="h-3 w-3" />
                {t('Test mạng', 'Net Test')}
              </button>
            )}
          </div>
        </div>
      </div>

      <ul className="max-h-64 overflow-y-auto divide-y divide-slate-100">
        {users.map((u) => {
          const chibi = getChibiById(u.avatarId);
          const isMe = u.id === selfId;
          const memberIsNotri = Boolean(
            u.isNotri || u.isNotriPro || hasNotriAccess(u.name)
          );
          const memberStyle = memberIsNotri ? u.notriStyle ?? DEFAULT_NOTRI_STYLE : null;
          const avatarSrc = u.customAvatarUrl ? u.customAvatarUrl : chibi.image;
          const isCustomAva = Boolean(u.customAvatarUrl);
          return (
            <li key={u.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {isMe && onClickSelfAvatar ? (
                  <button
                    type="button"
                    data-testid="room-self-avatar-btn"
                    onClick={onClickSelfAvatar}
                    title={t('Nhấn để đổi ảnh đại diện (Avatar)', 'Click to change avatar')}
                    aria-label={t('Đổi ảnh đại diện của bạn', 'Change your avatar')}
                    className="group relative h-9 w-9 shrink-0 border border-slate-200 hover:border-[#2563EB] bg-white overflow-hidden flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <img
                      src={avatarSrc}
                      alt={u.name}
                      referrerPolicy="no-referrer"
                      className={isCustomAva ? 'h-full w-full object-cover' : 'h-full w-full object-contain'}
                    />
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/25 transition-colors"
                    />
                  </button>
                ) : (
                  <div className="h-9 w-9 shrink-0 border border-slate-200 bg-white overflow-hidden flex items-center justify-center">
                    <img
                      src={avatarSrc}
                      alt={u.name}
                      referrerPolicy="no-referrer"
                      className={isCustomAva ? 'h-full w-full object-cover' : 'h-full w-full object-contain'}
                    />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      data-testid={`member-name-${u.id}`}
                      className={`text-xs font-semibold truncate ${
                        u.isAdmin
                          ? 'admin-name-gradient font-bold'
                          : memberIsNotri
                          ? 'anva-gradient-text-flow font-bold'
                          : 'text-[#111827]'
                      }`}
                      style={
                        !u.isAdmin && memberIsNotri && memberStyle
                          ? buildGradientTextInlineStyle(
                              memberStyle.nameGradientFrom,
                              memberStyle.nameGradientTo
                            )
                          : undefined
                      }
                    >
                      {u.name}
                      {isMe ? t(' · Bạn', ' · You') : ''}
                    </span>
                    {u.isAdmin && (
                      <AdminBadge size="xs" testId={`member-admin-badge-${u.id}`} />
                    )}
                    {memberIsNotri && (
                      <NotriBadge size="xs" testId={`member-notri-badge-${u.id}`} />
                    )}
                    {!isCurrentPublic && u.role === 'teacher' && (
                      <GraduationCap
                        className="h-3.5 w-3.5 text-amber-600 shrink-0"
                        aria-label={t('Chủ phòng', 'Host')}
                      />
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                    <span>
                      {u.isAdmin
                        ? t('Quản trị viên', 'Admin')
                        : !isCurrentPublic && u.role === 'teacher'
                        ? t('Chủ phòng', 'Host')
                        : memberIsNotri
                        ? t('Thành viên NÔTRI', 'NÔTRI Member')
                        : t('Thành viên', 'Member')}
                    </span>
                    <span aria-hidden="true">·</span>
                                        <span>{chibi.name}</span>
                    {u.inRift && (
                      <span
                        data-testid={`member-rift-badge-${u.id}`}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 border border-red-300 bg-red-50 text-[#DC2626] font-mono-tech text-[9.5px] font-bold uppercase tracking-wider leading-none"
                      >
                        <span className="h-1.5 w-1.5 rotate-45 bg-[#DC2626]" />
                        {t('Khe nứt', 'Rift')}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {isTeacherSelf && (
                  <button
                    type="button"
                    onClick={() => onToggleTargetUser(u.id)}
                    className={`px-2 py-1 text-[10px] font-bold border transition-colors whitespace-nowrap ${
                      targetedUserId === u.id
                        ? 'bg-[#FACC15] text-[#111827] border-[#111827]'
                        : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-[#111827] hover:text-white'
                    }`}
                  >
                    {targetedUserId === u.id ? 'Đã Target' : 'Target'}
                  </button>
                )}
                {!isCurrentPublic && (
                  <span
                    className={`p-1 ${u.isMicOn ? 'text-[#2563EB]' : 'text-slate-300'}`}
                    title={u.isMicOn ? 'Micro đang bật' : 'Micro đang tắt'}
                  >
                    {u.isMicOn ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onFocusUser(u)}
                  aria-label={`Đi tới vị trí của ${u.name}`}
                  title="Đưa camera tới nhân vật này"
                  className="p-1.5 text-slate-500 hover:text-[#2563EB] hover:bg-slate-100"
                >
                  <Crosshair className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
