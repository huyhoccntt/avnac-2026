import React, { useState } from 'react';
import { AlertTriangle, Download, LogIn, Save, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import type { SavedPrivateRoomSummary } from '../services/accountAuth';

export interface LeavePrivateRoomModalProps {
  open: boolean;
  roomId: string;
  isLoggedIn: boolean;
  isSaving: boolean;
  errorMsg: string | null;
  overwritePrompt: {
    quota: number;
    existingRooms: SavedPrivateRoomSummary[];
  } | null;
  onSaveAndLeave: (replaceExisting: boolean) => void;
  onDiscardAndLeave: () => void;
  onExportLocalAndLeave: () => void;
  onOpenLogin: () => void;
  onBackFromOverwrite: () => void;
  onCancel: () => void;
}

function formatSavedTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export const LeavePrivateRoomModal: React.FC<LeavePrivateRoomModalProps> = ({
  open,
  roomId,
  isLoggedIn,
  isSaving,
  errorMsg,
  overwritePrompt,
  onSaveAndLeave,
  onDiscardAndLeave,
  onExportLocalAndLeave,
  onOpenLogin,
  onBackFromOverwrite,
  onCancel,
}) => {
  const { t } = useLanguage();
  const [confirmBusy, setConfirmBusy] = useState(false);

  if (!open) return null;

  const busy = isSaving || confirmBusy;
  const oldRoom = overwritePrompt?.existingRooms?.[0] ?? null;

  return (
    <div
      data-testid="leave-private-room-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leave-private-room-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 shadow-2xl overflow-hidden">
        <div className="h-1 w-full bg-[#2563EB]" />

        <div className="px-6 pt-5 pb-3 flex items-center justify-between gap-3">
          <h2
            id="leave-private-room-title"
            className="font-display text-base font-bold text-[#111827]"
          >
            {overwritePrompt
              ? t('Ghi đè phòng riêng đã lưu?', 'Overwrite Saved Private Room?')
              : t('Lưu phòng trước khi rời?', 'Save Room Before Leaving?')}
          </h2>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label={t('Đóng', 'Close')}
            className="p-1 text-slate-400 hover:text-slate-900 disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-6 pb-6 space-y-4">
          {errorMsg && (
            <div
              role="alert"
              data-testid="leave-private-room-error"
              className="p-2.5 bg-red-50 border border-red-200 text-xs text-red-700"
            >
              {errorMsg}
            </div>
          )}

          {overwritePrompt ? (
            <div data-testid="leave-overwrite-confirm" className="space-y-3">
              <div className="p-3 bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-xs text-amber-900">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    {t(
                      `Tài khoản hiện lưu tối đa ${overwritePrompt.quota} phòng riêng tư.`,
                      `Your account can store up to ${overwritePrompt.quota} private room.`
                    )}
                  </p>
                  <p className="text-amber-800">
                    {t(
                      'Lưu phòng mới sẽ thay thế phòng đã lưu trước đó sau khi bản mới được ghi an toàn.',
                      'Saving this room will replace your previously saved room once the new save succeeds.'
                    )}
                  </p>
                </div>
              </div>

              {oldRoom && (
                <div className="p-3 bg-slate-50 border border-slate-200 text-xs space-y-0.5">
                  <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                    {t('Phòng cũ sẽ bị thay thế', 'Existing Saved Room')}
                  </div>
                  <div className="font-semibold text-[#111827] truncate">{oldRoom.title}</div>
                  <div className="font-mono-tech text-[11px] text-slate-500">
                    {oldRoom.roomId} · {formatSavedTime(oldRoom.updatedAt)}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  data-testid="leave-overwrite-back-btn"
                  onClick={onBackFromOverwrite}
                  className="h-9 px-3.5 text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-50"
                >
                  {t('Quay lại', 'Back')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  data-testid="leave-overwrite-btn"
                  onClick={() => {
                    setConfirmBusy(true);
                    Promise.resolve(onSaveAndLeave(true)).finally(() => setConfirmBusy(false));
                  }}
                  className="h-9 px-4 text-xs font-semibold bg-[#2563EB] text-white hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1.5"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>
                    {busy ? t('Đang lưu...', 'Saving...') : t('Ghi đè & Lưu', 'Overwrite & Save')}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="p-3 bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-xs text-amber-900 leading-relaxed">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    {t(
                      `Phòng riêng ${roomId} chỉ được giữ tạm trong tối đa 24 giờ khi không có người.`,
                      `Private room ${roomId} is only kept temporarily for up to 24 hours when empty.`
                    )}
                  </p>
                  <p className="mt-1 text-amber-800">
                    {t(
                      'Hãy lưu vào tài khoản hoặc tải tệp (.anva.json) về máy — bạn có thể tự tải tệp phiên đó lên lại bất cứ lúc nào để hệ thống tự động tạo lại phòng.',
                      'Save to your account or download the (.anva.json) file — you can re-upload that session file anytime to recreate the room automatically.'
                    )}
                  </p>
                </div>
              </div>

              {!isLoggedIn && (
                <div className="p-3 bg-slate-50 border border-slate-200 text-xs text-slate-700">
                  {t(
                    'Đăng nhập để lưu phòng vào tài khoản, hoặc tải tệp (.anva.json) về máy.',
                    'Sign in to save to your account, or download a local (.anva.json) file.'
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  data-testid="leave-cancel-btn"
                  onClick={onCancel}
                  className="h-9 px-3.5 text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-50"
                >
                  {t('Hủy', 'Cancel')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  data-testid="leave-discard-btn"
                  onClick={onDiscardAndLeave}
                  className="h-9 px-3.5 text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {t('Rời không lưu', 'Leave Without Saving')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  data-testid="leave-export-local-btn"
                  onClick={onExportLocalAndLeave}
                  className="h-9 px-3.5 text-xs font-semibold bg-white border border-[#2563EB]/50 text-[#2563EB] hover:bg-blue-50 disabled:opacity-50 flex items-center gap-1.5"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{t('Tải tệp (.anva.json)', 'Download File')}</span>
                </button>

                {isLoggedIn ? (
                  <button
                    type="button"
                    disabled={busy}
                    data-testid="leave-save-btn"
                    onClick={() => onSaveAndLeave(false)}
                    className="h-9 px-4 text-xs font-semibold bg-[#2563EB] text-white hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1.5"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>
                      {busy ? t('Đang lưu...', 'Saving...') : t('Lưu & Rời', 'Save & Leave')}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    data-testid="leave-login-btn"
                    onClick={onOpenLogin}
                    className="h-9 px-4 text-xs font-semibold bg-[#2563EB] text-white hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1.5"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    <span>{t('Đăng nhập', 'Sign In')}</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
