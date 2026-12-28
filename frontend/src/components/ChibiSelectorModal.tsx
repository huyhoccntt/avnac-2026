import React, { useEffect, useRef, useState } from 'react';
import { Check, Plus, Sparkles, Trash2, Upload, X } from 'lucide-react';
import {
  CHIBI_ROSTER,
  CharacterGroup,
  ChibiCharacter,
  deleteCustomChibi,
  getAllChibis,
  getChibiById,
  saveCustomChibi,
} from '../data/chibiRoster';
import { useLanguage } from '../i18n/LanguageContext';
import { UserRole } from '../types/board';
import { getCachedTransparentSpriteUrl, getTransparentSpriteUrl } from '../utils/spriteCutout';
import { resolveCharacterDisplayName } from '../utils/worldCollision';

const CUSTOM_ACCENT_COLORS = ['#EC4899', '#2563EB', '#10B981', '#F59E0B', '#8B5CF6', '#EF4444'];

function compressImageToDataUrl(file: File, maxSize = 360): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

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
  const [roster, setRoster] = useState<ChibiCharacter[]>(() => getAllChibis());
  const [avatarId, setAvatarId] = useState(currentAvatarId);
  const [customName, setCustomName] = useState('');
  const [role, setRole] = useState<UserRole>(canSelectHost ? currentRole : 'student');
  const [groupFilter, setGroupFilter] = useState<'all' | CharacterGroup>('all');
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftColor, setDraftColor] = useState('#EC4899');
  const [draftFacing, setDraftFacing] = useState<'left' | 'right'>('left');
  const [draftImage, setDraftImage] = useState<string | null>(null);
  const [draftPreview, setDraftPreview] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [transparentSprites, setTransparentSprites] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    getAllChibis().forEach((char) => {
      const cached = getCachedTransparentSpriteUrl(char.image);
      if (cached) initial[char.image] = cached;
    });
    return initial;
  });

  useEffect(() => {
    if (!open) return;
    setRoster(getAllChibis());
    setAvatarId(currentAvatarId);
    const defaultChar = getChibiById(currentAvatarId);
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
    roster.forEach((char) => {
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
  }, [open, roster]);

  useEffect(() => {
    if (!open || mode === 'entry') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, mode, onClose]);

  if (!open) return null;

  const selectedChar = roster.find((c) => c.id === avatarId) ?? getChibiById(avatarId);
  const effectiveName = resolveCharacterDisplayName(customName, selectedChar.name);
  const isEntryLayer = mode === 'entry';

  const filteredCharacters =
    groupFilter === 'all' ? roster : roster.filter((c) => c.group === groupFilter);

  const handleUploadCustomImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setDraftError(t('Vui lòng chọn file ảnh PNG/JPG/WebP.', 'Please select a PNG/JPG/WebP image.'));
      return;
    }
    setDraftError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setDraftImage(dataUrl);
      const cutout = await getTransparentSpriteUrl(dataUrl);
      setDraftPreview(cutout);
    } catch {
      setDraftError(t('Không đọc được ảnh này, thử ảnh khác nhé.', 'Could not read image.'));
    }
  };

  const handleCreateCustomChibi = () => {
    if (!draftImage) {
      setDraftError(t('Hãy tải lên 1 ảnh Chibi trước nhé.', 'Please upload a Chibi image first.'));
      return;
    }
    const created = saveCustomChibi({
      name: draftName.trim() || 'Chibi Riêng',
      image: draftImage,
      accentColor: draftColor,
      defaultFacing: draftFacing,
    });
    setRoster(getAllChibis());
    setAvatarId(created.id);
    setDraftName('');
    setDraftImage(null);
    setDraftPreview(null);
    setDraftError(null);
    setCreatorOpen(false);
  };

  const handleDeleteCustom = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    deleteCustomChibi(id);
    const nextRoster = getAllChibis();
    setRoster(nextRoster);
    if (avatarId === id) {
      setAvatarId(CHIBI_ROSTER[0].id);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalRole: UserRole = canSelectHost ? role : 'student';
    onApply({ avatarId, name: effectiveName, role: finalRole });
    onClose();
  };

  return (
    <div
      data-testid={isEntryLayer ? 'character-select-entry-layer' : 'chibi-selector-modal'}
      className={`animate-backdrop-fade fixed inset-0 z-50 flex items-center justify-center p-4 ${
        isEntryLayer ? 'bg-slate-900/14' : 'bg-slate-950/55'
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="chibi-modal-title"
    >
      <div className="animate-modal-pop-in w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white border border-slate-200 shadow-2xl">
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
                  {t('ANCAV WORLD // CHỌN NHÂN VẬT KHỞI HÀNH', 'ANCAV WORLD // SELECT CHARACTER')}
                </span>
              )}
              <h2 id="chibi-modal-title" className="font-display text-xl font-bold text-[#111827]">
                {t('Chọn nhân vật', 'Choose Character')}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {t(
                  'Hãy chọn nhân vật để bắt đầu tham gia thế giới.',
                  'Choose a character to enter ANCAV World.'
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

          {/* Character Group Filter Tabs + Custom Creator Button */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-700">
                {t('Danh sách nhân vật', 'Character Roster')}
              </span>
              <button
                type="button"
                onClick={() => setCreatorOpen((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  creatorOpen
                    ? 'bg-slate-900 text-white'
                    : 'bg-blue-50 text-[#2563EB] hover:bg-blue-100'
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                {t('Tạo nhân vật riêng', 'Create Custom')}
              </button>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100" role="tablist" aria-label={t('Lọc nhóm nhân vật', 'Filter character group')}>
              {(
                [
                  { id: 'all', label: t(`Tất cả (${roster.length})`, `All (${roster.length})`) },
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

          {/* Inline Custom Chibi Creator */}
          {creatorOpen && (
            <div className="mt-3 border border-blue-200 bg-slate-50/90 p-4">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" />
                  <span>{t('Tải ảnh lên để tạo nhân vật Chibi riêng (tự tách nền trắng)', 'Upload image to create your own Chibi (auto cutout)')}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setCreatorOpen(false)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="Đóng"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] gap-4 items-center">
                <div className="flex flex-col items-center">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-28 w-28 border-2 border-dashed border-slate-300 bg-white hover:border-[#2563EB] flex flex-col items-center justify-center gap-1.5 p-2 transition-colors cursor-pointer"
                  >
                    {draftPreview || draftImage ? (
                      <img
                        src={draftPreview || draftImage || ''}
                        alt="Preview"
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <>
                        <Upload className="h-5 w-5 text-slate-400" />
                        <span className="text-[10px] font-semibold text-slate-500 text-center">
                          {t('Chọn ảnh PNG/JPG', 'Upload PNG/JPG')}
                        </span>
                      </>
                    )}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => void handleUploadCustomImage(e)}
                  />
                </div>

                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {t('Tên nhân vật', 'Character Name')}
                      </label>
                      <input
                        type="text"
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        maxLength={24}
                        placeholder={t('Ví dụ: Shiroko, Miku...', 'e.g. Shiroko, Miku...')}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 text-slate-900 focus:outline-none focus:border-[#2563EB]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {t('Hướng mặt gốc của ảnh', 'Sprite Facing')}
                      </label>
                      <div className="flex gap-1.5">
                        {(['left', 'right'] as const).map((dir) => (
                          <button
                            key={dir}
                            type="button"
                            onClick={() => setDraftFacing(dir)}
                            className={`flex-1 py-1.5 text-xs font-semibold border cursor-pointer ${
                              draftFacing === dir
                                ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                                : 'border-slate-200 bg-white text-slate-600'
                            }`}
                          >
                            {dir === 'left' ? t('Quay trái', 'Left') : t('Quay phải', 'Right')}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-600">
                        {t('Màu thẻ:', 'Accent:')}
                      </span>
                      {CUSTOM_ACCENT_COLORS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setDraftColor(hex)}
                          className={`h-5 w-5 rounded-full border-2 cursor-pointer ${
                            draftColor === hex ? 'border-slate-900 scale-110' : 'border-white'
                          }`}
                          style={{ backgroundColor: hex }}
                          aria-label={hex}
                        />
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={handleCreateCustomChibi}
                      className="px-4 py-1.5 text-xs font-semibold bg-[#2563EB] text-white hover:bg-blue-700 transition-colors cursor-pointer"
                    >
                      {t('Lưu & Chọn nhân vật', 'Save & Select')}
                    </button>
                  </div>

                  {draftError && (
                    <p className="text-[11px] font-medium text-red-600">{draftError}</p>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {filteredCharacters.map((char) => {
              const selected = avatarId === char.id;
              const spriteSrc = transparentSprites[char.image] ?? char.image;
              return (
                <div
                  key={char.id}
                  role="button"
                  tabIndex={0}
                  data-character-card={char.id}
                  onClick={() => setAvatarId(char.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setAvatarId(char.id);
                    }
                  }}
                  className={`relative p-3 border text-left transition-all flex flex-col items-center cursor-pointer ${
                    selected
                      ? 'border-[#2563EB] bg-blue-50/45 ring-1 ring-[#2563EB]'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  {char.isCustom && (
                    <button
                      type="button"
                      onClick={(e) => handleDeleteCustom(e, char.id)}
                      title={t('Xóa nhân vật tự tạo', 'Delete custom character')}
                      className="absolute bottom-2 right-2 p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {char.isNew && (
                    <span
                      data-testid={`character-new-badge-${char.id}`}
                      className="absolute top-2 right-2 px-1.5 py-0.5 bg-[#EF4444] text-white font-display text-[10px] font-bold leading-none tracking-wide"
                    >
                      {char.isCustom ? t('Tự tạo', 'Custom') : t('Mới', 'New')}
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
                </div>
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
                ? t('Vào ANCAV World', 'Enter ANCAV World')
                : t('Áp dụng nhân vật', 'Apply Character')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
