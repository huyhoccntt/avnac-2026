import React, { useEffect, useMemo, useState } from 'react';
import {
  Columns2,
  Megaphone,
  PanelTop,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { DID_YOU_KNOW_FACTS } from '../data/studyQuotes';
import { useLanguage } from '../i18n/LanguageContext';
import type { InfoCenterLayout, InfoCenterNotice } from '../types/board';
import {
  hasCustomInfoCenterContent,
  INFO_CENTER_LIMITS,
  INFO_CENTER_PRESETS,
  sanitizeInfoCenterNotice,
} from '../utils/infoCenter';
import { AnvaLogo } from './AnvaLogo';

interface InfoCenterEditorModalProps {
  open: boolean;
  roomId: string;
  isAdmin: boolean;
  isPrivateHost: boolean;
  initialNotice: InfoCenterNotice | null;
  onSave: (notice: InfoCenterNotice | null) => void;
  onClose: () => void;
}

export const InfoCenterEditorModal: React.FC<InfoCenterEditorModalProps> = ({
  open,
  roomId,
  isAdmin,
  isPrivateHost,
  initialNotice,
  onSave,
  onClose,
}) => {
  const { t, lang } = useLanguage();
  const [layout, setLayout] = useState<InfoCenterLayout>('two-column');
  const [stationLabel, setStationLabel] = useState('');
  const [leftTitle, setLeftTitle] = useState('');
  const [leftBody, setLeftBody] = useState('');
  const [rightTitle, setRightTitle] = useState('');
  const [rightBody, setRightBody] = useState('');
  const [tickerItems, setTickerItems] = useState<string[]>(['']);

  useEffect(() => {
    if (!open) return;
    setLayout(initialNotice?.layout ?? 'two-column');
    setStationLabel(initialNotice?.stationLabel ?? '');
    setLeftTitle(initialNotice?.leftTitle ?? '');
    setLeftBody(initialNotice?.leftBody ?? '');
    setRightTitle(initialNotice?.rightTitle ?? '');
    setRightBody(initialNotice?.rightBody ?? '');
    setTickerItems(
      initialNotice?.tickerItems && initialNotice.tickerItems.length > 0
        ? [...initialNotice.tickerItems]
        : ['']
    );
  }, [open, initialNotice]);

  const draftNotice = useMemo(
    () =>
      sanitizeInfoCenterNotice({
        layout,
        stationLabel,
        leftTitle,
        leftBody,
        rightTitle,
        rightBody,
        tickerItems,
      }),
    [layout, stationLabel, leftTitle, leftBody, rightTitle, rightBody, tickerItems]
  );

  const isUsingDefaults = !hasCustomInfoCenterContent(draftNotice);
  const leftBodyMax =
    layout === 'banner' ? INFO_CENTER_LIMITS.leftBodyBanner : INFO_CENTER_LIMITS.leftBodyTwoCol;

  if (!open) return null;

  const previewStationLabel =
    draftNotice?.stationLabel || t('TRẠM KHỞI ĐẦU', 'START STATION');
  const previewTickers =
    draftNotice?.tickerItems && draftNotice.tickerItems.length > 0
      ? draftNotice.tickerItems
      : DID_YOU_KNOW_FACTS;

  const handleApplyPreset = (preset: InfoCenterNotice) => {
    setLayout(preset.layout);
    setStationLabel(preset.stationLabel ?? '');
    setLeftTitle(preset.leftTitle ?? '');
    setLeftBody(preset.leftBody ?? '');
    setRightTitle(preset.rightTitle ?? '');
    setRightBody(preset.rightBody ?? '');
    setTickerItems(
      preset.tickerItems && preset.tickerItems.length > 0 ? [...preset.tickerItems] : ['']
    );
  };

  const handleResetToDefaults = () => {
    setLayout('two-column');
    setStationLabel('');
    setLeftTitle('');
    setLeftBody('');
    setRightTitle('');
    setRightBody('');
    setTickerItems(['']);
  };

  const handleAddTickerRow = () => {
    if (tickerItems.length >= INFO_CENTER_LIMITS.maxTickerItems) return;
    setTickerItems((prev) => [...prev, '']);
  };

  const handleUpdateTickerRow = (idx: number, value: string) => {
    setTickerItems((prev) => prev.map((item, i) => (i === idx ? value : item)));
  };

  const handleRemoveTickerRow = (idx: number) => {
    setTickerItems((prev) => {
      if (prev.length <= 1) return [''];
      return prev.filter((_, i) => i !== idx);
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draftNotice);
    onClose();
  };

  const roleBadgeLabel = isAdmin
    ? 'ADMIN'
    : isPrivateHost
      ? t('CHỦ PHÒNG', 'ROOM HOST')
      : t('QUẢN TRỊ', 'MODERATOR');

  const lastUpdatedText =
    initialNotice?.updatedByName && initialNotice?.updatedAt
      ? `${initialNotice.updatedByName} · ${new Date(initialNotice.updatedAt).toLocaleTimeString(
          lang === 'vi' ? 'vi-VN' : 'en-US',
          { hour: '2-digit', minute: '2-digit' }
        )}`
      : initialNotice?.updatedByName || null;

  return (
    <div
      data-testid="info-center-editor-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="info-center-editor-title"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') onClose();
      }}
      className="fixed inset-0 z-[9650] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-2xl max-h-[92vh] bg-white border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Architectural Accent Top Strip */}
        <div className="h-1 w-full flex shrink-0">
          <div className="flex-1 bg-[#2563EB]" />
          <div className="w-16 bg-[#FACC15]" />
        </div>

        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Megaphone className="h-4 w-4 text-[#2563EB] shrink-0" />
              <h2
                id="info-center-editor-title"
                className="font-display text-base font-bold text-[#111827] truncate"
              >
                {t('Chỉnh sửa bảng INFO CENTER', 'Edit INFO CENTER Billboard')}
              </h2>
              <span
                className={`px-1.5 py-0.5 font-mono-tech text-[9px] font-bold tracking-wider uppercase ${
                  isAdmin
                    ? 'bg-[#111827] text-[#FACC15]'
                    : 'bg-[#2563EB]/10 text-[#2563EB] border border-[#2563EB]/30'
                }`}
              >
                {roleBadgeLabel}
              </span>
              <span className="font-mono-tech text-[10px] text-slate-400 uppercase">
                {roomId}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {t(
                'Nội dung sẽ hiển thị trực tiếp trên bảng INFO CENTER và đồng bộ ngay tới tất cả thành viên trong phòng.',
                'Changes appear directly on the INFO CENTER billboard and sync live to everyone in the room.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Đóng', 'Close')}
            className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
            {/* Live Billboard Mini Preview */}
            <div className="bg-slate-100/90 border border-slate-200 p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="font-mono-tech text-[10px] font-semibold tracking-[0.18em] text-slate-500 uppercase">
                  {t('XEM TRƯỚC TRỰC TIẾP', 'LIVE PREVIEW')}
                </span>
                {lastUpdatedText && (
                  <span className="font-mono-tech text-[10px] text-slate-400">
                    {t('Cập nhật gần nhất:', 'Last updated:')} {lastUpdatedText}
                  </span>
                )}
              </div>

              <div className="max-w-[540px] mx-auto shadow-sm border border-slate-300 overflow-hidden bg-white">
                {/* Mini Louver Strip */}
                <div
                  className="h-6 bg-[#F1F5F9] border-b border-slate-300 flex items-center justify-between px-3"
                  style={{
                    backgroundImage:
                      'repeating-linear-gradient(90deg, rgba(15,23,42,0.12) 0px, rgba(15,23,42,0.12) 2px, transparent 2px, transparent 9px)',
                  }}
                >
                  <span className="bg-[#111827] text-white font-mono-tech text-[9px] font-semibold tracking-[0.22em] px-2 py-0.5 uppercase">
                    INFO CENTER
                  </span>
                  <span className="bg-white/95 border border-slate-300 px-2 py-0.5 font-mono-tech text-[8.5px] font-semibold tracking-[0.16em] text-slate-700 uppercase max-w-[200px] truncate">
                    {previewStationLabel}
                  </span>
                </div>

                {/* Mini Cabinet Body */}
                <div className="px-4 py-2.5 bg-white">
                  <div className="flex items-center justify-between gap-2">
                    <AnvaLogo size="sm" />
                    <div className="flex items-center gap-1.5">
                      {!isUsingDefaults && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#2563EB]/10 text-[#2563EB] font-mono-tech text-[8.5px] font-bold tracking-wider uppercase">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB]" />
                          {t('THÔNG BÁO', 'NOTICE')}
                        </span>
                      )}
                      <span className="font-mono-tech text-[9px] tracking-[0.14em] text-slate-400 uppercase">
                        INFO CENTER
                      </span>
                    </div>
                  </div>

                  {draftNotice?.layout === 'banner' ? (
                    <div className="mt-2 pt-2 border-t border-slate-200 flex items-start gap-2.5 min-h-[60px]">
                      <span className="mt-0.5 h-10 w-1 bg-[#2563EB] shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="font-display text-xs font-bold text-[#111827] line-clamp-1">
                          {draftNotice.leftTitle || t('Thông báo phòng', 'Room Announcement')}
                        </p>
                        <p className="mt-0.5 text-[11px] leading-snug text-slate-600 line-clamp-3 whitespace-pre-line break-words">
                          {draftNotice.leftBody ||
                            t(
                              'Nhập nội dung thông báo để hiển thị tại đây.',
                              'Enter an announcement message to display here.'
                            )}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-2 pt-2 border-t border-slate-200 grid grid-cols-2 min-h-[60px]">
                      <div className="pr-3 border-r border-slate-200 min-w-0">
                        <p className="font-display text-[11px] font-bold text-[#111827] line-clamp-1">
                          {draftNotice?.leftTitle || t('Di chuyển tự do', 'Free Movement')}
                        </p>
                        <p className="mt-0.5 text-[10.5px] leading-snug text-slate-600 line-clamp-3 whitespace-pre-line break-words">
                          {draftNotice?.leftBody ||
                            t(
                              'Nhấn WASD hoặc chọn Bước chân rồi bấm lên bảng để đi lại.',
                              'Press WASD or choose Walk and click the board to move around.'
                            )}
                        </p>
                      </div>
                      <div className="pl-3 min-w-0">
                        <p className="font-display text-[11px] font-bold text-[#111827] line-clamp-1">
                          {draftNotice?.rightTitle || t('Emoji cảm xúc', 'Emoji Reactions')}
                        </p>
                        <p className="mt-0.5 text-[10.5px] leading-snug text-slate-600 line-clamp-3 whitespace-pre-line break-words">
                          {draftNotice?.rightBody ||
                            t(
                              'Bấm nút cảm xúc ở thanh dưới để nhân vật tự làm biểu cảm và động tác tương ứng.',
                              'Tap reactions on the bottom bar so your character performs expressive poses.'
                            )}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Mini Bottom Ticker */}
                <div className="h-[38px] px-4 bg-[#111827] text-white flex items-center justify-between gap-2 border-t border-slate-800">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="h-3 w-1 bg-[#2563EB] shrink-0" />
                    <p className="text-[10.5px] text-slate-100 truncate">{previewTickers[0]}</p>
                  </div>
                  <span className="font-mono-tech text-[9px] text-slate-400 shrink-0">
                    1/{previewTickers.length}
                  </span>
                </div>
              </div>
            </div>

            {/* Quick Presets */}
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" />
                {t('Mẫu nhanh:', 'Quick presets:')}
              </span>
              {INFO_CENTER_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`info-center-preset-${preset.id}`}
                  onClick={() => handleApplyPreset(preset.notice)}
                  className="px-2.5 py-1 text-[11px] font-medium bg-slate-100 hover:bg-[#2563EB]/10 hover:text-[#2563EB] text-slate-700 border border-slate-200 hover:border-[#2563EB]/40 transition-colors cursor-pointer"
                >
                  {lang === 'vi' ? preset.labelVi : preset.labelEn}
                </button>
              ))}
            </div>

            {/* Layout Mode + Station Badge */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('Bố cục hiển thị', 'Display Layout')}
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="info-center-layout-two-column"
                    onClick={() => setLayout('two-column')}
                    className={`h-9 px-2.5 text-xs font-semibold border flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      layout === 'two-column'
                        ? 'bg-[#111827] text-white border-[#111827]'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Columns2 className="h-3.5 w-3.5" />
                    {t('2 cột song song', '2 Columns')}
                  </button>
                  <button
                    type="button"
                    data-testid="info-center-layout-banner"
                    onClick={() => setLayout('banner')}
                    className={`h-9 px-2.5 text-xs font-semibold border flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      layout === 'banner'
                        ? 'bg-[#111827] text-white border-[#111827]'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <PanelTop className="h-3.5 w-3.5" />
                    {t('Thông báo rộng', 'Wide Banner')}
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="info-center-station-label"
                    className="text-xs font-semibold text-slate-700"
                  >
                    {t('Nhãn trạm (góc trên phải)', 'Station Badge (top right)')}
                  </label>
                  <span className="font-mono-tech text-[10px] text-slate-400">
                    {stationLabel.length}/{INFO_CENTER_LIMITS.stationLabel}
                  </span>
                </div>
                <input
                  id="info-center-station-label"
                  data-testid="info-center-station-label-input"
                  type="text"
                  maxLength={INFO_CENTER_LIMITS.stationLabel}
                  value={stationLabel}
                  onChange={(e) => setStationLabel(e.target.value)}
                  placeholder={t('TRẠM KHỞI ĐẦU', 'START STATION')}
                  className="w-full h-9 px-3 text-xs font-mono-tech uppercase bg-slate-50 border border-slate-200 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {/* Main Content Fields */}
            {layout === 'banner' ? (
              <div className="space-y-3 p-3.5 bg-slate-50/70 border border-slate-200">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="info-center-banner-title"
                      className="text-xs font-semibold text-slate-700"
                    >
                      {t('Tiêu đề thông báo', 'Announcement Headline')}
                    </label>
                    <span className="font-mono-tech text-[10px] text-slate-400">
                      {leftTitle.length}/{INFO_CENTER_LIMITS.leftTitle}
                    </span>
                  </div>
                  <input
                    id="info-center-banner-title"
                    data-testid="info-center-left-title-input"
                    type="text"
                    maxLength={INFO_CENTER_LIMITS.leftTitle}
                    value={leftTitle}
                    onChange={(e) => setLeftTitle(e.target.value)}
                    placeholder={t(
                      'VD: Lịch ôn tập hôm nay · Mọi người tập trung lúc 20:00',
                      'e.g. Today Study Schedule · Session starts at 20:00'
                    )}
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-200 focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="info-center-banner-body"
                      className="text-xs font-semibold text-slate-700"
                    >
                      {t('Nội dung thông báo', 'Announcement Message')}
                    </label>
                    <span className="font-mono-tech text-[10px] text-slate-400">
                      {leftBody.length}/{leftBodyMax}
                    </span>
                  </div>
                  <textarea
                    id="info-center-banner-body"
                    data-testid="info-center-left-body-input"
                    rows={3}
                    maxLength={leftBodyMax}
                    value={leftBody}
                    onChange={(e) => setLeftBody(e.target.value)}
                    placeholder={t(
                      'Nhập thông báo chi tiết muốn ghim nổi bật ngay trên bảng INFO CENTER...',
                      'Write a clear announcement to pin on the INFO CENTER billboard...'
                    )}
                    className="w-full px-3 py-2 text-xs leading-relaxed bg-white border border-slate-200 focus:border-[#2563EB] focus:outline-none resize-none"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Left Column */}
                <div className="space-y-2.5 p-3.5 bg-slate-50/70 border border-slate-200">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tech text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                      {t('CỘT TRÁI', 'LEFT COLUMN')}
                    </span>
                    <span className="font-mono-tech text-[10px] text-slate-400">
                      {leftBody.length}/{leftBodyMax}
                    </span>
                  </div>
                  <input
                    data-testid="info-center-left-title-input"
                    type="text"
                    maxLength={INFO_CENTER_LIMITS.leftTitle}
                    value={leftTitle}
                    onChange={(e) => setLeftTitle(e.target.value)}
                    placeholder={t('Di chuyển tự do', 'Free Movement')}
                    className="w-full h-9 px-3 text-xs font-semibold bg-white border border-slate-200 focus:border-[#2563EB] focus:outline-none"
                  />
                  <textarea
                    data-testid="info-center-left-body-input"
                    rows={3}
                    maxLength={leftBodyMax}
                    value={leftBody}
                    onChange={(e) => setLeftBody(e.target.value)}
                    placeholder={t(
                      'Để trống để giữ hướng dẫn mặc định...',
                      'Leave empty to keep the default guide...'
                    )}
                    className="w-full px-3 py-2 text-xs leading-relaxed bg-white border border-slate-200 focus:border-[#2563EB] focus:outline-none resize-none"
                  />
                </div>

                {/* Right Column */}
                <div className="space-y-2.5 p-3.5 bg-slate-50/70 border border-slate-200">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tech text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                      {t('CỘT PHẢI', 'RIGHT COLUMN')}
                    </span>
                    <span className="font-mono-tech text-[10px] text-slate-400">
                      {rightBody.length}/{INFO_CENTER_LIMITS.rightBody}
                    </span>
                  </div>
                  <input
                    data-testid="info-center-right-title-input"
                    type="text"
                    maxLength={INFO_CENTER_LIMITS.rightTitle}
                    value={rightTitle}
                    onChange={(e) => setRightTitle(e.target.value)}
                    placeholder={t('Emoji cảm xúc', 'Emoji Reactions')}
                    className="w-full h-9 px-3 text-xs font-semibold bg-white border border-slate-200 focus:border-[#2563EB] focus:outline-none"
                  />
                  <textarea
                    data-testid="info-center-right-body-input"
                    rows={3}
                    maxLength={INFO_CENTER_LIMITS.rightBody}
                    value={rightBody}
                    onChange={(e) => setRightBody(e.target.value)}
                    placeholder={t(
                      'Để trống để giữ hướng dẫn mặc định...',
                      'Leave empty to keep the default guide...'
                    )}
                    className="w-full px-3 py-2 text-xs leading-relaxed bg-white border border-slate-200 focus:border-[#2563EB] focus:outline-none resize-none"
                  />
                </div>
              </div>
            )}

            {/* Bottom Ticker Lines */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="block text-xs font-semibold text-slate-700">
                    {t(
                      'Dải thông báo chạy phía dưới (tự động chuyển mỗi 5 giây)',
                      'Bottom Auto-Cycling Ticker (cycles every 5s)'
                    )}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {t(
                      'Để trống nếu muốn giữ 3 câu "Bạn có biết" mặc định của ANCAV.',
                      'Leave blank to keep ANCAV built-in fun facts.'
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="info-center-add-ticker-btn"
                  disabled={tickerItems.length >= INFO_CENTER_LIMITS.maxTickerItems}
                  onClick={handleAddTickerRow}
                  className="h-8 px-2.5 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t('Thêm dòng', 'Add line')} ({tickerItems.length}/{INFO_CENTER_LIMITS.maxTickerItems})
                </button>
              </div>

              <div className="space-y-2">
                {tickerItems.map((line, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="font-mono-tech text-[10px] text-slate-400 w-5 text-right shrink-0">
                      {idx + 1}.
                    </span>
                    <input
                      data-testid={`info-center-ticker-input-${idx}`}
                      type="text"
                      maxLength={INFO_CENTER_LIMITS.tickerItem}
                      value={line}
                      onChange={(e) => handleUpdateTickerRow(idx, e.target.value)}
                      placeholder={t(
                        'VD: Bạn có biết / Nhắc nhở: Nghỉ giải lao lúc 21:00...',
                        'e.g. Reminder: Short break at 21:00...'
                      )}
                      className="flex-1 h-9 px-3 text-xs bg-slate-50 border border-slate-200 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveTickerRow(idx)}
                      aria-label={t('Xóa dòng thông báo', 'Remove ticker line')}
                      className="h-9 w-9 flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              data-testid="info-center-reset-btn"
              onClick={handleResetToDefaults}
              className="h-9 px-3 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t('Đặt lại mặc định', 'Reset to default')}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="info-center-cancel-btn"
                onClick={onClose}
                className="h-9 px-3.5 text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                {t('Hủy', 'Cancel')}
              </button>
              <button
                type="submit"
                data-testid="info-center-save-btn"
                className="h-9 px-4 text-xs font-semibold bg-[#2563EB] hover:bg-blue-700 text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                {isUsingDefaults
                  ? t('Khôi phục bảng mặc định', 'Restore Default Board')
                  : t('Lưu & cập nhật phòng', 'Save & Publish')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
