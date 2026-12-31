import React, { useCallback, useEffect, useState } from 'react';
import { Check, Loader2, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import {
  type PrivateRoomCaptchaChallenge,
  accountRequestPrivateRoomCaptcha,
  accountVerifyPrivateRoomCaptcha,
} from '../services/accountAuth';

interface DiscordCaptchaModalProps {
  open: boolean;
  roomId: string;
  onVerified: (captchaToken: string) => void;
  onCancel: () => void;
}

type CaptchaStage = 'checkbox' | 'loading' | 'challenge' | 'verifying' | 'verified';

/**
 * Discord / hCaptcha-inspired visual verification gate shown before creating a new Private Room
 * to stop automated bots from mass-creating spam rooms.
 */
export const DiscordCaptchaModal: React.FC<DiscordCaptchaModalProps> = ({
  open,
  roomId,
  onVerified,
  onCancel,
}) => {
  const { isEn, t } = useLanguage();
  const [stage, setStage] = useState<CaptchaStage>('checkbox');
  const [challenge, setChallenge] = useState<PrivateRoomCaptchaChallenge | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadNewChallenge = useCallback(async () => {
    setStage('loading');
    setErrorMsg(null);
    setSelectedIds([]);
    try {
      const next = await accountRequestPrivateRoomCaptcha();
      setChallenge(next);
      setStage('challenge');
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : t('Không thể tải thử thách xác minh. Vui lòng thử lại.', 'Unable to load verification challenge.')
      );
      setStage('checkbox');
    }
  }, [t]);

  useEffect(() => {
    if (!open) {
      setStage('checkbox');
      setChallenge(null);
      setSelectedIds([]);
      setErrorMsg(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel, open]);

  if (!open) return null;

  const toggleTile = (tileId: string) => {
    if (stage !== 'challenge') return;
    setErrorMsg(null);
    setSelectedIds((prev) =>
      prev.includes(tileId) ? prev.filter((id) => id !== tileId) : [...prev, tileId]
    );
  };

  const handleSubmit = async () => {
    if (!challenge || stage !== 'challenge') return;
    if (selectedIds.length === 0) {
      setErrorMsg(
        t('Vui lòng chọn ít nhất một ô phù hợp trước khi xác minh.', 'Please select at least one matching tile.')
      );
      return;
    }
    setStage('verifying');
    setErrorMsg(null);
    try {
      const res = await accountVerifyPrivateRoomCaptcha(challenge.challengeId, selectedIds);
      if (res.ok) {
        setStage('verified');
        window.setTimeout(() => {
          onVerified(res.captchaToken);
        }, 420);
        return;
      }
      setErrorMsg(res.error);
      setSelectedIds([]);
      if (res.nextChallenge) {
        setChallenge(res.nextChallenge);
        setStage('challenge');
      } else {
        await loadNewChallenge();
      }
    } catch {
      setErrorMsg(t('Lỗi mạng khi xác minh CAPTCHA. Vui lòng thử lại.', 'Network error verifying CAPTCHA.'));
      setStage('challenge');
    }
  };

  return (
    <div
      data-testid="discord-captcha-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="discord-captcha-title"
      className="fixed inset-0 z-[9700] bg-slate-950/65 backdrop-blur-[3px] flex items-center justify-center p-4 select-none"
    >
      <div className="w-full max-w-[404px] rounded-xl bg-[#313338] text-[#F2F3F5] border border-[#1E1F22] shadow-2xl overflow-hidden">
        {/* Top Discord-style Header */}
        <div className="px-5 pt-5 pb-3 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-full bg-[#5865F2] flex items-center justify-center shrink-0 shadow-md">
              <ShieldCheck className="h-5 w-5 text-white" />
            </div>
            <div>
              <h2 id="discord-captcha-title" className="font-display text-base font-bold text-white leading-tight">
                {t('Xác minh bạn là con người', 'Human Verification')}
              </h2>
              <p className="text-[11.5px] text-[#B5BAC1] mt-0.5">
                {t(`Bảo vệ phòng riêng ${roomId} khỏi bot phá hoại`, `Protect private room ${roomId} from bots`)}
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="captcha-cancel-btn"
            onClick={onCancel}
            aria-label={t('Đóng xác minh CAPTCHA', 'Close CAPTCHA')}
            className="p-1 text-[#B5BAC1] hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 pb-5">
          {/* Step 1: Discord / hCaptcha Checkbox Card */}
          {(stage === 'checkbox' || stage === 'loading' || stage === 'verified') && (
            <div className="mt-2 rounded-lg bg-[#2B2D31] border border-[#3F4147] p-4">
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  data-testid="captcha-human-checkbox"
                  disabled={stage !== 'checkbox'}
                  onClick={() => void loadNewChallenge()}
                  className="flex items-center gap-3 text-left group cursor-pointer disabled:cursor-default"
                >
                  <span
                    className={`h-7 w-7 rounded border-2 flex items-center justify-center transition-all ${
                      stage === 'verified'
                        ? 'bg-[#23A55A] border-[#23A55A] text-white'
                        : stage === 'loading'
                        ? 'border-[#5865F2] bg-[#5865F2]/15 text-[#5865F2]'
                        : 'border-[#80848E] bg-[#1E1F22] group-hover:border-[#5865F2]'
                    }`}
                  >
                    {stage === 'loading' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : stage === 'verified' ? (
                      <Check className="h-4 w-4 stroke-[3]" />
                    ) : null}
                  </span>
                  <span className="text-sm font-medium text-[#F2F3F5]">
                    {stage === 'verified'
                      ? t('Đã xác minh thành công!', 'Verification complete!')
                      : stage === 'loading'
                      ? t('Đang tạo thử thách...', 'Loading challenge...')
                      : t('Tôi là con người', 'I am human')}
                  </span>
                </button>

                <div className="flex flex-col items-end shrink-0">
                  <span className="text-[10px] font-bold tracking-wider text-[#5865F2] uppercase">
                    ANVA SHIELD
                  </span>
                  <span className="text-[9.5px] text-[#949BA4]">Anti-Bot</span>
                </div>
              </div>

              {errorMsg && (
                <p
                  data-testid="captcha-error-msg"
                  className="mt-3 text-xs text-[#FA777C] bg-[#DA373C]/15 border border-[#DA373C]/40 rounded px-2.5 py-1.5"
                >
                  {errorMsg}
                </p>
              )}
            </div>
          )}

          {/* Step 2: 3x3 Visual Tile Challenge (hCaptcha / Discord style) */}
          {(stage === 'challenge' || stage === 'verifying') && challenge && (
            <div className="mt-1 rounded-lg bg-white text-[#111827] overflow-hidden border border-[#1E1F22] shadow-lg">
              {/* Blurple Prompt Header */}
              <div className="bg-[#5865F2] text-white px-3.5 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-indigo-100 block">
                    {t('Thử thách hình ảnh', 'Visual Challenge')}
                  </span>
                  <p data-testid="captcha-prompt-text" className="text-xs sm:text-[13px] font-bold leading-snug mt-0.5">
                    {isEn ? challenge.promptEn : challenge.promptVi}
                  </p>
                </div>
                <div className="h-12 w-12 rounded-md bg-white/95 p-1 shrink-0 shadow-sm border border-white/40 flex items-center justify-center">
                  <img
                    src={challenge.sampleImageDataUri}
                    alt=""
                    draggable={false}
                    className="h-full w-full object-contain"
                  />
                </div>
              </div>

              {/* 3x3 Interactive Grid */}
              <div
                data-testid="captcha-tile-grid"
                className="p-2.5 grid grid-cols-3 gap-2 bg-[#F8FAFC]"
              >
                {challenge.tiles.map((tile) => {
                  const isSelected = selectedIds.includes(tile.id);
                  return (
                    <button
                      key={tile.id}
                      type="button"
                      data-testid={`captcha-tile-${tile.id}`}
                      data-selected={isSelected ? 'true' : 'false'}
                      disabled={stage === 'verifying'}
                      onClick={() => toggleTile(tile.id)}
                      className={`relative aspect-square rounded-md overflow-hidden border-2 transition-all cursor-pointer ${
                        isSelected
                          ? 'border-[#5865F2] ring-2 ring-[#5865F2]/35 scale-[0.96]'
                          : 'border-slate-200 hover:border-[#5865F2]/60'
                      }`}
                    >
                      <img
                        src={tile.imageDataUri}
                        alt=""
                        draggable={false}
                        className="w-full h-full object-cover pointer-events-none"
                      />
                      {isSelected && (
                        <span className="absolute top-1.5 right-1.5 h-5 w-5 rounded-full bg-[#5865F2] text-white flex items-center justify-center shadow">
                          <Check className="h-3 w-3 stroke-[3]" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {errorMsg && (
                <div
                  data-testid="captcha-error-msg"
                  className="mx-2.5 mb-2 px-2.5 py-1.5 rounded bg-red-50 border border-red-200 text-[11.5px] font-medium text-red-600"
                >
                  {errorMsg}
                </div>
              )}

              {/* Footer Actions */}
              <div className="px-3 py-2.5 bg-white border-t border-slate-200 flex items-center justify-between gap-2">
                <button
                  type="button"
                  data-testid="captcha-refresh-btn"
                  disabled={stage === 'verifying'}
                  onClick={() => void loadNewChallenge()}
                  title={t('Đổi bộ hình mới', 'Get new challenge')}
                  className="h-8 px-2.5 rounded text-slate-600 hover:text-[#111827] hover:bg-slate-100 flex items-center gap-1.5 text-xs font-medium transition-colors"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{t('Đổi hình', 'Refresh')}</span>
                </button>

                <button
                  type="button"
                  data-testid="captcha-verify-btn"
                  disabled={stage === 'verifying'}
                  onClick={() => void handleSubmit()}
                  className="h-8 px-4 rounded bg-[#5865F2] hover:bg-[#4752C4] disabled:opacity-55 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {stage === 'verifying' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{t('Xác minh', 'Verify')}</span>
                </button>
              </div>
            </div>
          )}

          <div className="mt-3 flex items-center justify-between text-[11px] text-[#949BA4]">
            <span>{t('Chống bot tự động tạo phòng hàng loạt', 'Automated bot room protection')}</span>
            <button
              type="button"
              onClick={onCancel}
              className="text-[#B5BAC1] hover:text-white underline underline-offset-2"
            >
              {t('Hủy', 'Cancel')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
