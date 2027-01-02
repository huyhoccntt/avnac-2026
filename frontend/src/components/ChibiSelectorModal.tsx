import React, { useEffect, useState } from 'react';
import { Check, Globe, Lock, LogIn, UserCheck, X } from 'lucide-react';
import type { AccountUser } from '../services/accountAuth';
import {
  ANVA_CONFIG,
  DEFAULT_PUBLIC_ROOM_ID,
  isPublicRoom,
  normalizeRoomCode,
  PUBLIC_ROOMS_META,
} from '../config/anvaConfig';
import { CHIBI_ROSTER, CharacterGroup, getChibiById } from '../data/chibiRoster';
import { useLanguage } from '../i18n/LanguageContext';
import { UserRole } from '../types/board';
import { getCachedTransparentSpriteUrl, getTransparentSpriteUrl } from '../utils/spriteCutout';
import { resolveCharacterDisplayName } from '../utils/worldCollision';

interface ChibiSelectorModalProps {
  open: boolean;
  mode?: 'entry' | 'modal';
  currentAvatarId: string;
  currentName: string;
  currentRole: UserRole;
  currentRoomId?: string;
  canSelectHost?: boolean;
  isPublicRoom?: boolean;
  isAdmin?: boolean;
  accountUser?: AccountUser | null;
  onOpenLogin?: () => void;
  onApply: (data: { avatarId: string; name: string; role: UserRole; roomId: string }) => void;
  onClose: () => void;
}

export const ChibiSelectorModal: React.FC<ChibiSelectorModalProps> = ({
  open,
  mode = 'modal',
  currentAvatarId,
  currentName,
  currentRole,
  currentRoomId = DEFAULT_PUBLIC_ROOM_ID,
  canSelectHost = true,
  accountUser = null,
  onOpenLogin,
  onApply,
  onClose,
}) => {
  const { lang, setLang, t } = useLanguage();
  const [avatarId, setAvatarId] = useState(currentAvatarId);
  const [customName, setCustomName] = useState('');
  const [selectedRoomId, setSelectedRoomId] = useState(() =>
    normalizeRoomCode(currentRoomId || DEFAULT_PUBLIC_ROOM_ID)
  );
  const [customRoomInput, setCustomRoomInput] = useState(() => {
    const norm = normalizeRoomCode(currentRoomId || DEFAULT_PUBLIC_ROOM_ID);
    return isPublicRoom(norm) ? '' : norm;
  });
  const [publicRoomCounts, setPublicRoomCounts] = useState<
    Record<string, { userCount: number; maxUsers: number }>
  >({});
  const [groupFilter, setGroupFilter] = useState<'all' | CharacterGroup>('all');
  const [transparentSprites, setTransparentSprites] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    CHIBI_ROSTER.forEach((char) => {
      const avatarImage = char.avatarImage ?? char.image;
      const cached = getCachedTransparentSpriteUrl(avatarImage);
      if (cached) initial[avatarImage] = cached;
    });
    return initial;
  });

  useEffect(() => {
    if (!open) return;
    setAvatarId(currentAvatarId);
    const defaultChar = getChibiById(currentAvatarId);
    // Keep input empty when using the character's default name so switching characters adopts each character's default cleanly
    const isUsingDefault =
      !currentName.trim() ||
      currentName.trim().toLowerCase() === defaultChar.name.trim().toLowerCase();
    setCustomName(isUsingDefault ? '' : currentName);
    const normalizedRoom = normalizeRoomCode(currentRoomId || DEFAULT_PUBLIC_ROOM_ID);
    setSelectedRoomId(normalizedRoom);
    setCustomRoomInput(isPublicRoom(normalizedRoom) ? '' : normalizedRoom);
  }, [open, currentAvatarId, currentName, currentRole, currentRoomId, canSelectHost]);

  // Fetch live public room counts so players can pick an open room before loading the world
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch('/api/rooms/public-status', { credentials: 'same-origin' });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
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
  }, [open]);

  // Convert character sprites to true transparent PNGs so selected blue highlight never shows a white box
  useEffect(() => {
    if (!open) return;
    let active = true;
    CHIBI_ROSTER.forEach((char) => {
      const avatarImage = char.avatarImage ?? char.image;
      const cached = getCachedTransparentSpriteUrl(avatarImage);
      if (cached) {
        setTransparentSprites((prev) =>
          prev[avatarImage] === cached ? prev : { ...prev, [avatarImage]: cached }
        );
        return;
      }
      getTransparentSpriteUrl(avatarImage).then((cutoutUrl) => {
        if (!active) return;
        setTransparentSprites((prev) =>
          prev[avatarImage] === cutoutUrl ? prev : { ...prev, [avatarImage]: cutoutUrl }
        );
      });
    });
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open || mode === 'entry') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, mode, onClose]);

  if (!open) return null;

  const selectedChar = getChibiById(avatarId);
  const effectiveName = resolveCharacterDisplayName(customName, selectedChar.name);
  const resolvedRoomId = normalizeRoomCode(
    customRoomInput.trim() ? customRoomInput : selectedRoomId || DEFAULT_PUBLIC_ROOM_ID
  );
  const isSelectedRoomPublic = isPublicRoom(resolvedRoomId);
  const isEntryLayer = mode === 'entry';

  const filteredCharacters =
    groupFilter === 'all'
      ? CHIBI_ROSTER
      : CHIBI_ROSTER.filter((c) => c.group === groupFilter);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalRole: UserRole = currentRole;
    onApply({ avatarId, name: effectiveName, role: finalRole, roomId: resolvedRoomId });
    onClose();
  };

  return (
    <div
      data-testid={isEntryLayer ? 'character-select-entry-layer' : 'chibi-selector-modal'}
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${
        isEntryLayer ? 'bg-slate-900/14' : 'bg-slate-950/55'
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="chibi-modal-title"
    >
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden bg-white border border-slate-200 shadow-2xl">
        <div className="h-1.5 w-full bg-[#111827] flex shrink-0">
          <div className="w-24 bg-[#2563EB]" />
          <div className="w-12 bg-slate-500" />
          <div className="w-6 bg-[#FACC15]" />
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto p-6 pb-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              {isEntryLayer && (
                <span className="inline-block mb-1 font-mono-tech text-[10px] font-semibold tracking-[0.22em] text-[#2563EB] uppercase">
                  {t('ANVA WORLD // CHỌN NHÂN VẬT KHỞI HÀNH', 'ANVA WORLD // SELECT CHARACTER')}
                </span>
              )}
              <h2 id="chibi-modal-title" className="font-display text-xl font-bold text-[#111827]">
                {t('Chọn nhân vật', 'Choose Character')}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {t(
                  'Hãy chọn nhân vật để bắt đầu tham gia thế giới.',
                  'Choose a character to enter Anva World.'
                )}
              </p>
            </div>
            {isEntryLayer ? (
              <div
                role="group"
                aria-label={t('Chọn ngôn ngữ giao diện', 'Switch interface language')}
                className="inline-flex items-center gap-1 border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-mono-tech select-none shrink-0"
              >
                <button
                  type="button"
                  data-testid="entry-lang-en-btn"
                  aria-pressed={lang === 'en'}
                  onClick={() => setLang('en')}
                  className={`px-1 transition-colors cursor-pointer ${
                    lang === 'en' ? 'text-[#2563EB] font-bold' : 'text-slate-400 hover:text-[#111827]'
                  }`}
                >
                  EN
                </button>
                <span aria-hidden="true" className="text-slate-300">/</span>
                <button
                  type="button"
                  data-testid="entry-lang-vi-btn"
                  aria-pressed={lang === 'vi'}
                  onClick={() => setLang('vi')}
                  className={`px-1 transition-colors cursor-pointer ${
                    lang === 'vi' ? 'text-[#2563EB] font-bold' : 'text-slate-400 hover:text-[#111827]'
                  }`}
                >
                  VI
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onClose}
                aria-label={t('Đóng chọn nhân vật', 'Close character selector')}
                className="p-1.5 text-slate-400 hover:text-slate-800 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>

          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="chibi-display-name" className="block text-xs font-semibold text-slate-700">
                  {t('Tên trong thế giới này', 'Display Name')}
                </label>
                <span className="font-mono-tech text-[10px] text-slate-500">
                  {t('Hiển thị:', 'Shown:')} <strong className="text-[#111827]">{effectiveName}</strong>
                </span>
              </div>
              <input
                id="chibi-display-name"
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                maxLength={24}
                placeholder={selectedChar.name}
                className="mt-1.5 w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 focus:border-[#2563EB] focus:bg-white focus:outline-none"
              />
              <p className="mt-1 text-[11px] italic text-slate-400">
                {t(
                  'Để trống sẽ dùng tên nhân vật mặc định',
                  'Leave blank to use the default character name'
                )}
              </p>
            </div>

            <div data-testid="chibi-room-selector">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="chibi-custom-room-id" className="block text-xs font-semibold text-slate-700">
                  {t('Chọn phòng', 'Select Room')}
                </label>
                <span className="inline-flex items-center gap-1 font-mono-tech text-[10px] text-slate-500">
                  {isSelectedRoomPublic ? (
                    <Globe className="h-3 w-3 text-[#2563EB]" />
                  ) : (
                    <Lock className="h-3 w-3 text-amber-600" />
                  )}
                  <strong data-testid="chibi-selected-room-label" className="text-[#111827]">
                    {resolvedRoomId}
                  </strong>
                </span>
              </div>

              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                {PUBLIC_ROOMS_META.map((preset) => {
                  const isActive = !customRoomInput.trim() && resolvedRoomId === preset.id;
                  const stats = publicRoomCounts[preset.id];
                  const count = stats?.userCount;
                  const max = stats?.maxUsers ?? ANVA_CONFIG.security.publicRoomMaxUsers;
                  const isFull = typeof count === 'number' && count >= max;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`entry-room-option-${preset.id}`}
                      aria-pressed={isActive}
                      onClick={() => {
                        setCustomRoomInput('');
                        setSelectedRoomId(preset.id);
                      }}
                      className={`h-10 px-2.5 border text-left flex items-center justify-between gap-1.5 transition-colors cursor-pointer ${
                        isActive
                          ? 'border-[#2563EB] bg-blue-50/70 text-[#2563EB] ring-1 ring-[#2563EB]'
                          : isFull
                          ? 'border-red-200 bg-red-50/60 text-red-700 hover:border-red-300'
                          : 'border-slate-200 bg-slate-50 text-[#111827] hover:border-slate-300 hover:bg-white'
                      }`}
                    >
                      <span className="font-mono-tech text-[11px] font-bold truncate">
                        {preset.id}
                      </span>
                      {typeof count === 'number' && (
                        <span
                          className={`font-mono-tech text-[10px] font-semibold tabular-nums shrink-0 ${
                            isFull ? 'text-red-600' : isActive ? 'text-[#2563EB]' : 'text-slate-500'
                          }`}
                        >
                          {count}/{max}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <input
                id="chibi-custom-room-id"
                data-testid="entry-custom-room-input"
                type="text"
                value={customRoomInput}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
                  setCustomRoomInput(val);
                  setSelectedRoomId(val ? normalizeRoomCode(val) : DEFAULT_PUBLIC_ROOM_ID);
                }}
                maxLength={24}
                placeholder={t('Hoặc nhập mã phòng riêng...', 'Or enter private room code...')}
                className="mt-1.5 w-full h-8 px-2.5 text-xs font-mono-tech uppercase bg-slate-50 border border-slate-200 focus:border-[#2563EB] focus:bg-white focus:outline-none"
              />
              {!isSelectedRoomPublic && (
                <p className="mt-1 text-[10.5px] text-amber-700 leading-snug">
                  {t(
                    'Phòng riêng chỉ lưu tạm 24h khi trống — nhớ tải tệp (.anva.json) để tự tải lại tạo phòng sau.',
                    'Private rooms are kept for 24h when empty — download (.anva.json) to recreate later.'
                  )}
                </p>
              )}
            </div>
          </div>

          {/* Character Group Filter Tabs */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">
              {t('Danh sách nhân vật', 'Character Roster')}
            </span>
            <div className="flex items-center gap-1 p-1 bg-slate-100" role="tablist" aria-label={t('Lọc nhóm nhân vật', 'Filter character group')}>
              {(
                [
                  { id: 'all', label: t(`Tất cả (${CHIBI_ROSTER.length})`, `All (${CHIBI_ROSTER.length})`) },
                  { id: 'Nhân vật chính', label: t('Nhân vật chính', 'Main Cast') },
                  { id: 'Sinh vật nhỏ', label: t('Sinh vật nhỏ', 'Mini Companions') },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={groupFilter === tab.id}
                  onClick={() => setGroupFilter(tab.id)}
                  className={`px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    groupFilter === tab.id
                      ? 'bg-white text-[#111827] shadow-sm'
                      : 'text-slate-600 hover:text-[#111827]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {filteredCharacters.map((char) => {
              const selected = avatarId === char.id;
              const avatarImage = char.avatarImage ?? char.image;
              const spriteSrc = transparentSprites[avatarImage] ?? avatarImage;
              return (
                <button
                  key={char.id}
                  type="button"
                  data-character-card={char.id}
                  onClick={() => setAvatarId(char.id)}
                  className={`relative p-3 border text-left transition-all flex flex-col items-center ${
                    selected
                      ? 'border-[#2563EB] bg-blue-50/45 ring-1 ring-[#2563EB]'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  {char.isNew && (
                    <span
                      data-testid={`character-new-badge-${char.id}`}
                      className="absolute top-2 right-2 px-1.5 py-0.5 bg-[#EF4444] text-white font-display text-[10px] font-bold leading-none tracking-wide"
                    >
                      {t('Mới', 'New')}
                    </span>
                  )}
                  {selected && (
                    <span
                      className={`absolute top-2 ${
                        char.isNew ? 'left-2' : 'right-2'
                      } h-5 w-5 flex items-center justify-center bg-[#2563EB] text-white`}
                    >
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                  <div className="w-24 h-24 flex items-center justify-center bg-transparent">
                    <img
                      src={spriteSrc}
                      alt={`Chọn nhân vật ${char.name}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <span className="mt-2 font-display text-sm font-bold text-[#111827] text-center">
                    {char.name}
                  </span>
                </button>
              );
            })}
          </div>
          </div>

          <div className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-white shrink-0">
            <div className="min-w-0">
              {isEntryLayer && accountUser ? (
                <span
                  data-testid="entry-signed-in-badge"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold"
                >
                  <UserCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                  <span className="truncate max-w-[180px]">@{accountUser.username}</span>
                </span>
              ) : isEntryLayer ? (
                <span className="hidden sm:inline text-[11px] text-slate-500">
                  {t(
                    'Đăng nhập để lưu hồ sơ, nhân vật & nhận 5 ảnh / 5h ở Public',
                    'Sign in to save your profile, character & get 5 images / 5h in Public'
                  )}
                </span>
              ) : null}
            </div>

            <div className="flex items-center justify-end gap-2.5 ml-auto">
              {!isEntryLayer && (
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  {t('Hủy', 'Cancel')}
                </button>
              )}
              {isEntryLayer && !accountUser && onOpenLogin && (
                <button
                  type="button"
                  data-testid="entry-login-btn"
                  onClick={onOpenLogin}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#2563EB] bg-[#EFF6FF] border border-[#93C5FD] hover:bg-[#2563EB] hover:text-white hover:border-[#2563EB] transition-colors cursor-pointer"
                >
                  <LogIn className="h-4 w-4 shrink-0" />
                  <span>{t('Đăng nhập', 'Sign In')}</span>
                </button>
              )}
              <button
                type="submit"
                data-testid="chibi-modal-submit-btn"
                className="px-6 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 transition-colors cursor-pointer"
              >
                {isEntryLayer
                  ? t('Vào Anva World', 'Enter Anva World')
                  : t('Áp dụng nhân vật', 'Apply Character')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
