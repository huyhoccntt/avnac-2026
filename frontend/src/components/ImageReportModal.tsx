import React, { useEffect, useState } from 'react';
import { AlertTriangle, ShieldAlert, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import type { BoardImageItem } from '../types/board';
import { ProtectedImageCanvas } from './ProtectedImageCanvas';

interface ImageReportModalProps {
  image: BoardImageItem | null;
  alreadyReported: boolean;
  isSubmitting: boolean;
  onSubmit: (imageId: string, reason: string) => void;
  onClose: () => void;
}

const REPORT_PRESETS = [
  { vi: 'Nội dung không phù hợp', en: 'Inappropriate content' },
  { vi: 'Spam / Gây nhiễu bảng', en: 'Spam / Board disruption' },
  { vi: 'Vi phạm bản quyền / Riêng tư', en: 'Copyright / Privacy violation' },
] as const;

const MAX_REASON_LEN = 300;

export const ImageReportModal: React.FC<ImageReportModalProps> = ({
  image,
  alreadyReported,
  isSubmitting,
  onSubmit,
  onClose,
}) => {
  const { t, lang } = useLanguage();
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (image) {
      setReason('');
    }
  }, [image?.id]);

  useEffect(() => {
    if (!image) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [image, isSubmitting, onClose]);

  if (!image) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || alreadyReported) return;
    onSubmit(image.id, reason.trim());
  };

  return (
    <div
      className="fixed inset-0 z-[1300] flex items-center justify-center bg-slate-950/45 backdrop-blur-[2px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="image-report-modal-title"
        data-testid="image-report-modal"
        className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden text-slate-900"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="image-report-modal-title"
                className="text-sm font-semibold text-slate-900 leading-tight"
              >
                {t('Báo cáo hình ảnh vi phạm', 'Report inappropriate image')}
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {t(
                  'Báo cáo sẽ được lưu lại để quản trị viên xem xét.',
                  'Reports are logged for admin review.'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label={t('Đóng hộp thoại báo cáo', 'Close report dialog')}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Target image preview strip */}
          <div className="flex items-center gap-3 p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
            <div className="w-12 h-12 rounded-md bg-white border border-slate-200 shrink-0 overflow-hidden">
              <ProtectedImageCanvas
                src={image.src}
                alt={image.name || 'Image'}
                widthHint={48}
                heightHint={48}
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-slate-800 truncate">
                {image.name || t('Hình ảnh trên bảng', 'Board image')}
              </div>
              {image.authorName && (
                <div className="text-[11px] text-slate-500 truncate mt-0.5">
                  {t('Người đăng:', 'Posted by:')} {image.authorName}
                </div>
              )}
            </div>
          </div>

          {alreadyReported ? (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <p>
                {t(
                  'Bạn đã gửi báo cáo cho hình ảnh này rồi. Mỗi thành viên chỉ được báo cáo tối đa 1 lần cho mỗi ảnh.',
                  'You have already reported this image. Each member can submit at most 1 report per image.'
                )}
              </p>
            </div>
          ) : (
            <>
              {/* Quick reason selections */}
              <div>
                <div className="text-xs font-medium text-slate-700 mb-2">
                  {t('Chọn nhanh lý do (không bắt buộc)', 'Quick reason (optional)')}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {REPORT_PRESETS.map((preset) => {
                    const label = lang === 'vi' ? preset.vi : preset.en;
                    const active = reason === label;
                    return (
                      <button
                        key={preset.en}
                        type="button"
                        onClick={() => setReason(active ? '' : label)}
                        className={`px-2.5 py-1.5 text-xs rounded-md border transition-colors ${
                          active
                            ? 'bg-[#2563EB] text-white border-[#1D4ED8]'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional details */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="image-report-reason-input"
                    className="text-xs font-medium text-slate-700"
                  >
                    {t('Mô tả thêm (tùy chọn)', 'Additional details (optional)')}
                  </label>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {reason.length}/{MAX_REASON_LEN}
                  </span>
                </div>
                <textarea
                  id="image-report-reason-input"
                  data-testid="image-report-reason"
                  rows={3}
                  maxLength={MAX_REASON_LEN}
                  value={reason}
                  onChange={(e) => setReason(e.target.value.slice(0, MAX_REASON_LEN))}
                  placeholder={t(
                    'Nhập lý do bạn cho rằng hình ảnh này vi phạm...',
                    'Describe why this image should be reviewed...'
                  )}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB] resize-none"
                />
              </div>
            </>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              {alreadyReported ? t('Đóng', 'Close') : t('Hủy', 'Cancel')}
            </button>
            {!alreadyReported && (
              <button
                type="submit"
                disabled={isSubmitting}
                data-testid="image-report-submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 rounded-lg shadow-sm transition-colors flex items-center gap-1.5"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>
                  {isSubmitting
                    ? t('Đang gửi...', 'Submitting...')
                    : t('Gửi báo cáo', 'Submit report')}
                </span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
