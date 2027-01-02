import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Crown,
  ImagePlus,
  Music2,
  Palette,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { getChibiById } from '../data/chibiRoster';
import { useLanguage } from '../i18n/LanguageContext';
import type { NotriStyleConfig } from '../types/board';
import {
  buildGradientTextInlineStyle,
  DEFAULT_NOTRI_STYLE,
  isHexColorDark,
  normalizeNotriStyle,
  NOTRI_AVATAR_MAX_BYTES,
  NOTRI_AVATAR_MAX_DIMENSION,
  NOTRI_CHAT_BG_PRESETS,
  NOTRI_GRADIENT_PRESETS,
  NOTRI_NAME_FONT_PRESETS,
  NOTRI_PRO_PUBLIC_WINDOW_IMAGE_LIMIT,
  NOTRI_PRO_VOTE_WEIGHT,
  NOTRI_PUBLIC_WINDOW_IMAGE_LIMIT,
  NOTRI_VOTE_WEIGHT,
  getNotriNameFontFamily,
  validateAvatarDataUrl,
} from '../utils/notriLogic';

export type NotriStudioTab = 'benefits' | 'style' | 'avatar';

interface NotriCustomizationModalProps {
  open: boolean;
  onRenew?: () => void;
  validUntil?: string | null;
  initialTab?: NotriStudioTab;
  displayName: string;
  chibiAvatarId: string;
  currentStyle: NotriStyleConfig;
  isPro: boolean;
  avatarUpdatedAt: number | null;
  onSave: (
    nextStyle: NotriStyleConfig,
    newAvatarDataUrl?: string | null
  ) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
}

export const NotriCustomizationModal: React.FC<NotriCustomizationModalProps> = ({
  open,
  onRenew,
  validUntil,
  initialTab = 'benefits',
  displayName,
  chibiAvatarId,
  currentStyle,
  isPro,
  onSave,
  onClose,
}) => {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<NotriStudioTab>(initialTab);
  const [draft, setDraft] = useState<NotriStyleConfig>(() => normalizeNotriStyle(currentStyle));
  const [pendingAvatarUrl, setPendingAvatarUrl] = useState<string | null | undefined>(undefined);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    setDraft(normalizeNotriStyle(currentStyle));
    setPendingAvatarUrl(undefined);
    setAvatarError(null);
    setSaveError(null);
    setSaving(false);
  }, [currentStyle, initialTab, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, open]);

  if (!open) return null;

  const chibi = getChibiById(chibiAvatarId);
  const effectiveAvatarPreview =
    pendingAvatarUrl !== undefined
      ? pendingAvatarUrl || chibi.image
      : draft.customAvatarUrl || chibi.image;
  const isShowingCustomAvatar =
    pendingAvatarUrl !== undefined ? Boolean(pendingAvatarUrl) : Boolean(draft.customAvatarUrl);

  const handleSelectPreset = (from: string, to: string) => {
    setDraft((prev) => ({
      ...prev,
      nameGradientFrom: from,
      nameGradientTo: to,
      chatTextGradientEnabled: false,
      chatBorderGradientEnabled: false,
    }));
  };

  const handleAvatarFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvatarError(null);

    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      setAvatarError('Định dạng không hợp lệ. Chỉ chấp nhận tệp ảnh PNG, JPG, WEBP hoặc GIF.');
      return;
    }

    if (file.size > NOTRI_AVATAR_MAX_BYTES) {
      setAvatarError('Ảnh đại diện vượt quá dung lượng tối đa 2MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setAvatarError('Không thể đọc tệp ảnh này.');
        return;
      }
      const checked = validateAvatarDataUrl(reader.result, {
        maxBytes: NOTRI_AVATAR_MAX_BYTES,
        maxDimension: NOTRI_AVATAR_MAX_DIMENSION,
      });
      if (!checked.ok) {
        setAvatarError(checked.error);
        return;
      }
      setPendingAvatarUrl(checked.normalizedDataUrl);
      setAvatarError(null);
    };
    reader.onerror = () => {
      setAvatarError('Lỗi khi đọc tệp ảnh. Vui lòng thử ảnh khác.');
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const nextStyle: NotriStyleConfig = {
        ...draft,
        nameFontFamily: isPro ? draft.nameFontFamily : 'harmony',
        chatTextGradientEnabled: false,
        chatBorderGradientEnabled: false,
        customAvatarUrl:
          pendingAvatarUrl !== undefined ? pendingAvatarUrl : draft.customAvatarUrl ?? null,
      };
      const res = await onSave(nextStyle, pendingAvatarUrl);
      if (!res.ok) {
        setSaveError(res.error || 'Không thể lưu tùy biến NOTRI lúc này.');
        return;
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      data-testid="notri-customization-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notri-custom-title"
      className="fixed inset-0 z-[9750] bg-slate-950/60 backdrop-blur-[3px] flex items-center justify-center p-4 select-none"
    >
      <div className="relative w-full max-w-2xl max-h-[92vh] bg-white border border-[#111827] shadow-2xl overflow-hidden flex flex-col">
        <div className="h-1.5 w-full bg-[#111827] flex shrink-0">
          <div className="w-24 bg-[#2563EB]" />
          <div className="w-16 bg-[#38BDF8]" />
          <div className="w-8 bg-[#FACC15]" />
        </div>

        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div>
            <span className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-[#2563EB]">
              {isPro ? 'ANVA WORLD // NOTRI PRO STUDIO' : 'ANVA WORLD // NOTRI STUDIO'}
            </span>
            <h2 id="notri-custom-title" className="font-display text-base font-extrabold text-[#111827]">
              {t('Quyền lợi & Tùy biến NOTRI', 'NOTRI Benefits & Studio')}
            </h2>
            <p className="text-[11px] text-slate-500">
              {t(
                'Xem đầy đủ quyền lợi hội viên, đổi màu tên Gradient, nền bong bóng chat & avatar',
                'View active membership perks, customize gradient name, chat bubble & avatar'
              )}
            </p>
          </div>
          <button
            type="button"
            data-testid="notri-custom-close-btn"
            onClick={onClose}
            aria-label={t('Đóng tùy biến NOTRI', 'Close NOTRI customization')}
            className="h-8 w-8 border border-slate-200 hover:border-[#111827] flex items-center justify-center text-slate-500 hover:text-[#111827] transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {onRenew && validUntil && (
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-6 py-2 text-xs">
            <span>{t('Có hiệu lực đến ', 'Active until ')}{new Date(validUntil).toLocaleDateString('vi-VN')}</span>
            <button type="button" onClick={onRenew} className="text-blue-700 font-bold cursor-pointer py-1">
              {t('Gia hạn NOTRI', 'Renew NOTRI')}
            </button>
          </div>
        )}
        {/* Live Preview Strip (clean black chat box + gradient name only, no extra icons) */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 shrink-0">
          <div className="text-[10px] font-mono-tech font-bold uppercase tracking-wider text-slate-400 mb-2">
            {t('XEM TRƯỚC TRỰC TIẾP TRÊN KHUNG CHAT', 'LIVE CHAT PREVIEW')}
          </div>
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-white border border-[#111827] p-3">
            <div className="flex items-center gap-2.5">
              <div className="h-10 w-10 border border-slate-300 bg-slate-50 overflow-hidden flex items-center justify-center shrink-0">
                <img
                  src={effectiveAvatarPreview}
                  alt={displayName}
                  className={
                    isShowingCustomAvatar
                      ? 'h-full w-full object-cover'
                      : 'h-full w-full object-contain'
                  }
                />
              </div>
              <div>
                <span
                  data-testid="notri-preview-name"
                  className="text-xs font-display font-extrabold anva-gradient-text-flow block"
                  style={{
                    ...buildGradientTextInlineStyle(draft.nameGradientFrom, draft.nameGradientTo),
                    fontFamily: getNotriNameFontFamily(isPro ? draft.nameFontFamily : 'harmony'),
                  }}
                >
                  {displayName}
                </span>
                <span className="text-[10.5px] text-slate-500">
                  {t('Đổi avatar không giới hạn · Tên Gradient động', 'Unlimited avatar · Animated gradient name')}
                </span>
              </div>
            </div>

            {/* Anva World standard light-bordered chat bubble preview (with optional NOTRI custom bg) */}
            {(() => {
              const previewBg = draft.chatBubbleBgColor ?? null;
              const previewDark = previewBg ? isHexColorDark(previewBg) : false;
              return (
                <div
                  data-testid="notri-preview-chat-bubble"
                  style={
                    previewBg
                      ? {
                          backgroundColor: previewBg,
                          borderColor: previewDark ? 'rgba(255,255,255,0.22)' : '#CBD5E1',
                          color: previewDark ? '#FFFFFF' : '#111827',
                        }
                      : undefined
                  }
                  className={`px-3 py-1.5 text-xs border ${
                    previewBg ? '' : 'bg-white text-[#111827] border-slate-300'
                  }`}
                >
                  <span>Xin chào Anva World!</span>
                </div>
              );
            })()}
          </div>
        </div>

        {/* Section Tabs */}
        <div className="px-6 pt-3 border-b border-slate-200 bg-white flex items-center gap-1.5 sm:gap-2 overflow-x-auto shrink-0">
          <button
            type="button"
            data-testid="notri-tab-benefits"
            onClick={() => setActiveTab('benefits')}
            className={`px-3 sm:px-3.5 py-2 text-xs font-bold border-b-2 flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === 'benefits'
                ? 'border-[#2563EB] text-[#2563EB]'
                : 'border-transparent text-slate-500 hover:text-[#111827]'
            }`}
          >
            {isPro ? <Crown className="h-3.5 w-3.5 text-amber-500" /> : <Zap className="h-3.5 w-3.5" />}
            <span>{t('Quyền lợi NOTRI', 'NOTRI Benefits')}</span>
          </button>
          <button
            type="button"
            data-testid="notri-tab-style"
            onClick={() => setActiveTab('style')}
            className={`px-3 sm:px-3.5 py-2 text-xs font-bold border-b-2 flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === 'style'
                ? 'border-[#2563EB] text-[#2563EB]'
                : 'border-transparent text-slate-500 hover:text-[#111827]'
            }`}
          >
            <Palette className="h-3.5 w-3.5" />
            <span>{t('Màu tên & Chat', 'Name & Chat')}</span>
          </button>
          <button
            type="button"
            data-testid="notri-tab-avatar"
            onClick={() => setActiveTab('avatar')}
            className={`px-3 sm:px-3.5 py-2 text-xs font-bold border-b-2 flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === 'avatar'
                ? 'border-[#2563EB] text-[#2563EB]'
                : 'border-transparent text-slate-500 hover:text-[#111827]'
            }`}
          >
            <ImagePlus className="h-3.5 w-3.5" />
            <span>{t('Ảnh đại diện', 'Avatar')}</span>
          </button>
        </div>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {activeTab === 'benefits' ? (
            <div data-testid="notri-benefits-panel" className="space-y-4">
              {/* Active Plan Status Banner */}
              <div className="p-4 border border-[#93C5FD] bg-[#EFF6FF]/75 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 border border-[#2563EB] bg-white flex items-center justify-center shrink-0">
                    {isPro ? (
                      <Crown className="h-5 w-5 text-amber-500" />
                    ) : (
                      <Zap className="h-5 w-5 text-[#2563EB] fill-[#2563EB]" />
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-extrabold text-[#111827]">
                        {isPro ? 'NOTRI PRO' : 'NOTRI'}
                      </span>
                      <span className="px-1.5 py-0.5 border border-emerald-300 bg-emerald-50 font-mono-tech text-[9.5px] font-bold uppercase tracking-wider text-emerald-700">
                        {t('ĐANG KÍCH HOẠT', 'ACTIVE')}
                      </span>
                    </div>
                    <p className="text-[11.5px] text-slate-600 mt-0.5">
                      {validUntil
                        ? t(
                            `Hiệu lực đến ngày ${new Date(validUntil).toLocaleDateString('vi-VN')}`,
                            `Active until ${new Date(validUntil).toLocaleDateString('en-US')}`
                          )
                        : t('Tài khoản đang kích hoạt đặc quyền hội viên NOTRI', 'Active NOTRI membership privileges')}
                    </p>
                  </div>
                </div>
                {onRenew && !isPro && (
                  <button
                    type="button"
                    data-testid="notri-benefits-upgrade-pro-btn"
                    onClick={onRenew}
                    className="h-8 px-3 border border-[#1D4ED8] bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold shadow-[2px_2px_0_#FACC15] transition-colors cursor-pointer"
                  >
                    {t('Nâng cấp NOTRI PRO', 'Upgrade to PRO')}
                  </button>
                )}
              </div>

              {/* Active Perks Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 border border-slate-200 bg-white space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#111827] flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" />
                      <span>{t('Nhân tốc độ EXP', 'EXP Multiplier')}</span>
                    </span>
                    <span className="font-mono-tech text-[11px] font-bold px-1.5 py-0.5 border border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] tabular-nums">
                      {isPro ? '×2 EXP' : '×1.5 EXP'}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-slate-600 leading-relaxed">
                    {t(
                      `Nhận ${isPro ? '×2' : '×1.5'} điểm kinh nghiệm khi hoạt động trong thế giới và khi vẽ ở chế độ Pro.`,
                      `Earn ${isPro ? '×2' : '×1.5'} XP while active in the world and while drawing in Pro mode.`
                    )}
                  </p>
                </div>

                <div className="p-3.5 border border-slate-200 bg-white space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#111827] flex items-center gap-1.5">
                      <ImagePlus className="h-3.5 w-3.5 text-[#2563EB]" />
                      <span>{t('Hạn mức đăng ảnh', 'Image Upload Quota')}</span>
                    </span>
                    <span className="font-mono-tech text-[11px] font-bold px-1.5 py-0.5 border border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] tabular-nums">
                      {isPro
                        ? `${NOTRI_PRO_PUBLIC_WINDOW_IMAGE_LIMIT}/5H`
                        : `${NOTRI_PUBLIC_WINDOW_IMAGE_LIMIT}/5H`}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-slate-600 leading-relaxed">
                    {t(
                      `Đăng tối đa ${isPro ? NOTRI_PRO_PUBLIC_WINDOW_IMAGE_LIMIT : NOTRI_PUBLIC_WINDOW_IMAGE_LIMIT} ảnh mỗi 5 giờ ở phòng Public (tự động reset sau 5h) và không giới hạn ở phòng riêng.`,
                      `Upload up to ${isPro ? NOTRI_PRO_PUBLIC_WINDOW_IMAGE_LIMIT : NOTRI_PUBLIC_WINDOW_IMAGE_LIMIT} images per 5 hours in Public rooms and unlimited in Private rooms.`
                    )}
                  </p>
                </div>

                <div className="p-3.5 border border-slate-200 bg-white space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#111827] flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#2563EB]" />
                      <span>{t('Trọng số phiếu bầu', 'Vote Weight')}</span>
                    </span>
                    <span className="font-mono-tech text-[11px] font-bold px-1.5 py-0.5 border border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] tabular-nums">
                      ×{isPro ? NOTRI_PRO_VOTE_WEIGHT : NOTRI_VOTE_WEIGHT}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-slate-600 leading-relaxed">
                    {t(
                      `Mỗi lượt vote skip nhạc, xóa ảnh hoặc xóa nhóm nét vẽ của bạn được tính bằng ${isPro ? NOTRI_PRO_VOTE_WEIGHT : NOTRI_VOTE_WEIGHT} lượt.`,
                      `Your votes for skipping music, removing images, and stroke groups count as ${isPro ? NOTRI_PRO_VOTE_WEIGHT : NOTRI_VOTE_WEIGHT} votes.`
                    )}
                  </p>
                </div>

                <div className="p-3.5 border border-slate-200 bg-white space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#111827] flex items-center gap-1.5">
                      <Music2 className="h-3.5 w-3.5 text-[#2563EB]" />
                      <span>{t('Nhạc phòng đa nền tảng', 'Multi-Platform Room Music')}</span>
                    </span>
                    <span className="font-mono-tech text-[10px] font-bold px-1.5 py-0.5 border border-slate-200 bg-slate-50 text-slate-600">
                      YT · SP · SC
                    </span>
                  </div>
                  <p className="text-[11.5px] text-slate-600 leading-relaxed">
                    {t(
                      'Thêm bài hát & cả playlist từ YouTube, Spotify (phát full) và SoundCloud trực tiếp vào phòng.',
                      'Queue tracks & full playlists from YouTube, Spotify (full audio), and SoundCloud.'
                    )}
                  </p>
                </div>

                <div className="p-3.5 border border-slate-200 bg-white space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#111827] flex items-center gap-1.5">
                      <Palette className="h-3.5 w-3.5 text-[#2563EB]" />
                      <span>{t('Tùy biến tên & bong bóng chat', 'Name & Chat Style')}</span>
                    </span>
                  </div>
                  <p className="text-[11.5px] text-slate-600 leading-relaxed">
                    {isPro
                      ? t(
                          'Tên Gradient động, tùy chỉnh màu nền bong bóng chat và chọn kiểu chữ tên riêng độc quyền PRO.',
                          'Animated gradient name, custom chat bubble background, and exclusive PRO name fonts.'
                        )
                      : t(
                          'Tên Gradient động nổi bật và tùy chỉnh màu nền bong bóng chat trong phòng & Pro Live.',
                          'Animated gradient display name and custom chat bubble backgrounds.'
                        )}
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('style')}
                    className="text-[11px] font-bold text-[#2563EB] hover:underline cursor-pointer"
                  >
                    {t('Mở tùy chỉnh màu tên & chat →', 'Customize name & chat →')}
                  </button>
                </div>

                <div className="p-3.5 border border-slate-200 bg-white space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#111827] flex items-center gap-1.5">
                      <Upload className="h-3.5 w-3.5 text-[#2563EB]" />
                      <span>{t('Đổi Avatar không giới hạn', 'Unlimited Avatar Changes')}</span>
                    </span>
                  </div>
                  <p className="text-[11.5px] text-slate-600 leading-relaxed">
                    {t(
                      'Tải ảnh đại diện PNG, JPG, WEBP hoặc GIF (tối đa 2MB) bất kỳ lúc nào mà không cần chờ 5 giờ.',
                      'Upload PNG, JPG, WEBP, or GIF avatars anytime with zero 5-hour cooldown.'
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('avatar')}
                    className="text-[11px] font-bold text-[#2563EB] hover:underline cursor-pointer"
                  >
                    {t('Đổi ảnh đại diện ngay →', 'Change avatar now →')}
                  </button>
                </div>
              </div>
            </div>
          ) : activeTab === 'style' ? (
            <>
              {/* Curated Gradient Presets */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-[#111827]">
                    {t('Bảng màu Gradient có sẵn', 'Curated Gradient Presets')}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handleSelectPreset(
                        DEFAULT_NOTRI_STYLE.nameGradientFrom,
                        DEFAULT_NOTRI_STYLE.nameGradientTo
                      )
                    }
                    className="text-[11px] font-medium text-slate-500 hover:text-[#2563EB] flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>{t('Mặc định Hồng – Đen', 'Default Pink – Black')}</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {NOTRI_GRADIENT_PRESETS.map((preset) => {
                    const active =
                      draft.nameGradientFrom.toUpperCase() === preset.from.toUpperCase() &&
                      draft.nameGradientTo.toUpperCase() === preset.to.toUpperCase();
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        data-testid={`notri-preset-${preset.id}`}
                        onClick={() => handleSelectPreset(preset.from, preset.to)}
                        className={`px-2.5 py-2 border text-left flex items-center gap-2 transition-colors cursor-pointer ${
                          active
                            ? 'border-[#2563EB] bg-blue-50/50'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <span
                          className="h-5 w-5 shrink-0 border border-slate-200"
                          style={{
                            background: `linear-gradient(120deg, ${preset.from}, ${preset.to})`,
                          }}
                        />
                        <span className="text-[11px] font-semibold text-slate-700 truncate">
                          {preset.labelVi}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Name Gradient Color Pickers */}
              <div className="p-4 border border-slate-200 bg-slate-50/60 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#111827] flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" />
                    <span>{t('Màu tên hiển thị (Gradient động)', 'Display Name Gradient')}</span>
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex items-center justify-between gap-2 bg-white border border-slate-200 px-3 py-2 text-xs">
                    <span className="text-slate-600 font-medium">{t('Màu 1', 'Color 1')}</span>
                    <input
                      type="color"
                      data-testid="notri-name-color-from"
                      value={draft.nameGradientFrom}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          nameGradientFrom: e.target.value.toUpperCase(),
                        }))
                      }
                      className="h-6 w-10 cursor-pointer border-0 bg-transparent"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 bg-white border border-slate-200 px-3 py-2 text-xs">
                    <span className="text-slate-600 font-medium">{t('Màu 2', 'Color 2')}</span>
                    <input
                      type="color"
                      data-testid="notri-name-color-to"
                      value={draft.nameGradientTo}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          nameGradientTo: e.target.value.toUpperCase(),
                        }))
                      }
                      className="h-6 w-10 cursor-pointer border-0 bg-transparent"
                    />
                  </label>
                </div>
              </div>

              {/* Custom Chat Bubble Background Color (NOTRI) */}
              <div className="p-4 border border-slate-200 bg-slate-50/60 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#111827] flex items-center gap-1.5">
                    <Palette className="h-3.5 w-3.5 text-[#2563EB]" />
                    <span>{t('Màu nền bong bóng chat', 'Chat Bubble Background')}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        chatBubbleBgColor: null,
                      }))
                    }
                    className="text-[11px] font-medium text-slate-500 hover:text-[#2563EB] flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>{t('Mặc định Anva', 'Anva Default')}</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {NOTRI_CHAT_BG_PRESETS.map((preset) => {
                    const active =
                      (draft.chatBubbleBgColor ?? null) === preset.hex;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        data-testid={`notri-chat-bg-${preset.id}`}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            chatBubbleBgColor: preset.hex,
                          }))
                        }
                        className={`px-2 py-1.5 border text-left flex items-center gap-1.5 transition-colors cursor-pointer ${
                          active
                            ? 'border-[#2563EB] bg-blue-50/60'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <span
                          className="h-4 w-4 shrink-0 border border-slate-300"
                          style={{ backgroundColor: preset.hex ?? '#FFFFFF' }}
                        />
                        <span className="text-[10.5px] font-semibold text-slate-700 truncate">
                          {t(preset.labelVi, preset.labelEn)}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <label className="flex items-center justify-between gap-2 bg-white border border-slate-200 px-3 py-2 text-xs">
                  <span className="text-slate-600 font-medium">
                    {t('Chọn màu tùy ý', 'Custom Hex Color')}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tech text-[11px] text-slate-500">
                      {draft.chatBubbleBgColor || 'Mặc định'}
                    </span>
                    <input
                      type="color"
                      data-testid="notri-chat-bg-picker"
                      value={draft.chatBubbleBgColor || '#EFF6FF'}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          chatBubbleBgColor: e.target.value.toUpperCase(),
                        }))
                      }
                      className="h-6 w-10 cursor-pointer border-0 bg-transparent"
                    />
                  </div>
                </label>
              </div>

              {isPro && <section className="border border-[#111827] bg-white p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold text-[#111827]">{t('Kiểu chữ tên · PRO', 'Name font · PRO')}</h3>
                    <p className="mt-0.5 text-[11px] text-slate-500">{t('Chọn một kiểu rồi xem ngay mẫu tên bên trên.', 'Choose a style and preview your name above.')}</p>
                  </div>
                  <span className="border border-[#2563EB] bg-blue-50 px-2 py-1 font-mono-tech text-[9px] font-bold tracking-wider text-[#1D4ED8]">PRO TYPE LAB</span>
                </div>
                <div role="group" aria-label={t('Chọn kiểu chữ tên NOTRI PRO', 'Choose a NOTRI PRO name font')} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {NOTRI_NAME_FONT_PRESETS.map(font => {
                    const active = draft.nameFontFamily === font.id;
                    return <button key={font.id} type="button" data-testid={`notri-name-font-${font.id}`}
                      aria-pressed={active} onClick={() => setDraft(prev => ({ ...prev, nameFontFamily: font.id }))}
                      className={'min-h-[62px] border px-2 py-2 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ' + (active
                        ? 'border-[#2563EB] bg-blue-50 ring-1 ring-[#2563EB]'
                        : 'border-slate-300 bg-white hover:border-[#2563EB]')}>
                      <span className="block truncate text-[10px] font-semibold text-slate-500">{t(font.labelVi, font.labelEn)}{active ? ' · ✓' : ''}</span>
                      <span className="mt-1 block truncate text-sm font-extrabold text-[#111827]" style={{ fontFamily: getNotriNameFontFamily(font.id) }}>{displayName || 'Anva World'}</span>
                    </button>;
                  })}
                </div>
              </section>}
            </>
          ) : (
            /* Tab 2: Unlimited Custom Avatar Upload for NOTRI & NOTRI Pro */
            <div className="space-y-4">
              <div className="p-4 border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row items-center gap-4">
                <div className="h-24 w-24 border-2 border-[#111827] bg-white overflow-hidden flex items-center justify-center shrink-0">
                  <img
                    src={effectiveAvatarPreview}
                    alt={displayName}
                    className={
                      isShowingCustomAvatar
                        ? 'h-full w-full object-cover'
                        : 'h-full w-full object-contain'
                    }
                  />
                </div>
                <div className="flex-1 space-y-2 text-center sm:text-left">
                  <h3 className="font-display text-sm font-bold text-[#111827]">
                    {t('Ảnh đại diện danh sách phòng & khung chat', 'Room List & Chat Avatar')}
                  </h3>
                  <ul className="text-[11.5px] text-slate-600 space-y-0.5">
                    <li>
                      • Hỗ trợ định dạng ảnh: <strong>PNG, JPG, WEBP, GIF</strong>
                    </li>
                    <li>
                      • Tối đa <strong>2MB</strong> · Kích thước tối đa <strong>2000 × 2000 px</strong>
                    </li>
                    <li>
                      • <strong>Đổi avatar không giới hạn</strong> bất kỳ lúc nào (NOTRI &amp; NOTRI Pro)
                    </li>
                  </ul>

                  <div className="pt-1 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                    <button
                      type="button"
                      data-testid="notri-avatar-upload-btn"
                      onClick={() => fileInputRef.current?.click()}
                      className="h-9 px-3.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>{t('Chọn ảnh tải lên', 'Upload Image')}</span>
                    </button>

                    {isShowingCustomAvatar && (
                      <button
                        type="button"
                        data-testid="notri-avatar-reset-btn"
                        onClick={() => {
                          setPendingAvatarUrl(null);
                          setAvatarError(null);
                        }}
                        className="h-9 px-3 border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        {t('Dùng lại ảnh mặc định', 'Reset to Default')}
                      </button>
                    )}

                    <input
                      ref={fileInputRef}
                      type="file"
                      data-testid="notri-avatar-file-input"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={handleAvatarFileChange}
                      className="hidden"
                    />
                  </div>
                </div>
              </div>

              {pendingAvatarUrl && (
                <div className="px-3.5 py-2 bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700 flex items-center gap-2">
                  <Check className="h-4 w-4 shrink-0" />
                  <span>
                    Ảnh hợp lệ! Nhấn &ldquo;Áp dụng tùy biến&rdquo; bên dưới để lưu ảnh đại diện mới.
                  </span>
                </div>
              )}

              {avatarError && (
                <div
                  data-testid="notri-avatar-error"
                  role="alert"
                  className="px-3.5 py-2 bg-red-50 border border-red-200 text-xs font-semibold text-red-600"
                >
                  {avatarError}
                </div>
              )}
            </div>
          )}

          {saveError && (
            <div
              data-testid="notri-save-error"
              role="alert"
              className="px-3.5 py-2 bg-red-50 border border-red-200 text-xs font-semibold text-red-600"
            >
              {saveError}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-white flex items-center justify-end gap-2.5 shrink-0">
          {activeTab === 'benefits' ? (
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-5 bg-[#111827] hover:bg-[#2563EB] text-white text-xs font-bold transition-colors cursor-pointer"
            >
              {t('Đóng', 'Close')}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
              >
                {t('Hủy', 'Cancel')}
              </button>
              <button
                type="button"
                data-testid="notri-save-btn"
                disabled={saving}
                onClick={() => void handleSubmit()}
                className="h-9 px-5 bg-[#111827] hover:bg-[#2563EB] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Check className="h-3.5 w-3.5 text-[#FACC15]" />
                <span>{saving ? t('Đang lưu...', 'Saving...') : t('Áp dụng tùy biến', 'Save Customization')}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
