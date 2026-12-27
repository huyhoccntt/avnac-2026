import React, { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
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
  canSelectHost?: boolean;
  onApply: (data: { avatarId: string; name: string; role: UserRole }) => void;
  onClose: () => void;
}

export const ChibiSelectorModal: React.FC<ChibiSelectorModalProps> = ({
  open,
  mode = 'modal',
  currentAvatarId,
  currentName,
  currentRole,
  canSelectHost = true,
  onApply,
  onClose,
}) => {
  const { t } = useLanguage();
  const [avatarId, setAvatarId] = useState(currentAvatarId);
  const [customName, setCustomName] = useState('');
  const [role, setRole] = useState<UserRole>(canSelectHost ? currentRole : 'student');
  const [groupFilter, setGroupFilter] = useState<'all' | CharacterGroup>('all');
  const [transparentSprites, setTransparentSprites] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    CHIBI_ROSTER.forEach((char) => {
      const cached = getCachedTransparentSpriteUrl(char.image);
      if (cached) initial[char.image] = cached;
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
    setRole(canSelectHost ? currentRole : 'student');
  }, [open, currentAvatarId, currentName, currentRole, canSelectHost]);

  // Convert character sprites to true transparent PNGs so selected blue highlight never shows a white box
  useEffect(() => {
    if (!open) return;
    let active = true;
    CHIBI_ROSTER.forEach((char) => {
      const cached = getCachedTransparentSpriteUrl(char.image);
      if (cached) {
        setTransparentSprites((prev) =>
          prev[char.image] === cached ? prev : { ...prev, [char.image]: cached }
        );
        return;
      }
      getTransparentSpriteUrl(char.image).then((cutoutUrl) => {
        if (!active) return;
        setTransparentSprites((prev) =>
          prev[char.image] === cutoutUrl ? prev : { ...prev, [char.image]: cutoutUrl }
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
  const isEntryLayer = mode === 'entry';

  const filteredCharacters =
    groupFilter === 'all'
      ? CHIBI_ROSTER
      : CHIBI_ROSTER.filter((c) => c.group === groupFilter);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalRole: UserRole = canSelectHost ? role : 'student';
    onApply({ avatarId, name: effectiveName, role: finalRole });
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
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white border border-slate-200 shadow-2xl">
        <div className="h-1.5 w-full bg-[#111827] flex">
          <div className="w-24 bg-[#2563EB]" />
          <div className="w-12 bg-slate-500" />
          <div className="w-6 bg-[#FACC15]" />
        </div>

        <form onSubmit={handleSubmit} className="p-6">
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
            {!isEntryLayer && (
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

            <div>
              <span className="block text-xs font-semibold text-slate-700">
                {t('Vai trò trong phòng', 'Room Role')}
              </span>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="role-host-btn"
                  disabled={!canSelectHost}
                  onClick={() => canSelectHost && setRole('teacher')}
                  aria-pressed={role === 'teacher'}
                  title={
                    canSelectHost
                      ? t(
                          'Bạn là người đầu tiên vào phòng — có thể chọn Chủ phòng',
                          'You are the first entrant — you may select Host'
                        )
                      : t(
                          'Chỉ người đầu tiên vào phòng mới được chọn Chủ phòng',
                          'Only the first person in the room can select Host'
                        )
                  }
                  className={`h-10 px-3 flex items-center justify-center text-xs font-semibold border transition-colors whitespace-nowrap ${
                    role === 'teacher' && canSelectHost
                      ? 'bg-[#111827] text-white border-[#111827]'
                      : !canSelectHost
                      ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                      : 'bg-white text-[#111827] border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {t('Chủ phòng', 'Host')}
                </button>
                <button
                  type="button"
                  data-testid="role-member-btn"
                  onClick={() => setRole('student')}
                  aria-pressed={role === 'student'}
                  className={`h-10 px-3 flex items-center justify-center text-xs font-semibold border transition-colors whitespace-nowrap ${
                    role === 'student'
                      ? 'bg-[#111827] text-white border-[#111827]'
                      : 'bg-white text-[#111827] border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {t('Thành viên', 'Member')}
                </button>
              </div>
              {!canSelectHost && (
                <p className="mt-1 text-[11px] italic text-slate-400">
                  {t(
                    'Phòng đã có người vào trước · Tự động là Thành viên',
                    'Room already has an earlier entrant · Assigned as Member'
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
              const spriteSrc = transparentSprites[char.image] ?? char.image;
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

          <div className="mt-6 flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            {!isEntryLayer && (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
              >
                {t('Hủy', 'Cancel')}
              </button>
            )}
            <button
              type="submit"
              className="px-6 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 transition-colors"
            >
              {isEntryLayer
                ? t('Vào Anva World', 'Enter Anva World')
                : t('Áp dụng nhân vật', 'Apply Character')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
