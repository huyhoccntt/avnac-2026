import React, { useEffect, useState } from 'react';
import { Lock, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

export interface RoomPasswordPromptState {
  roomId: string;
  reason: 'required' | 'invalid' | 'locked';
  remainingAttempts?: number;
  retryAfterSec?: number;
}

interface RoomPasswordModalProps {
  prompt: RoomPasswordPromptState | null;
  onSubmit: (roomId: string, password: string) => void;
  onCancel: () => void;
}

export const RoomPasswordModal: React.FC<RoomPasswordModalProps> = ({
  prompt,
  onSubmit,
  onCancel,
}) => {
  const { t } = useLanguage();
  const [password, setPassword] = useState('');
  const [lockSecondsLeft, setLockSecondsLeft] = useState(0);

  useEffect(() => {
    if (!prompt) {
      setPassword('');
      setLockSecondsLeft(0);
      return;
    }
    if (prompt.reason === 'locked' && prompt.retryAfterSec) {
      setLockSecondsLeft(prompt.retryAfterSec);
    } else {
      setLockSecondsLeft(0);
    }
  }, [prompt]);

  useEffect(() => {
    if (lockSecondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setLockSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [lockSecondsLeft]);

  if (!prompt) return null;

  const isLocked = prompt.reason === 'locked' && lockSecondsLeft > 0;

  return (
    <div
      data-testid="room-password-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="room-password-title"
      className="fixed inset-0 z-[9600] flex items-center justify-center p-4 bg-slate-950/55"
    >
      <div className="w-full max-w-sm bg-white border border-slate-200 shadow-2xl overflow-hidden">
        <div className="h-1 w-full bg-[#2563EB]" />

        <div className="px-6 pt-5 pb-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-[#2563EB]" />
            <h2 id="room-password-title" className="font-display text-base font-bold text-[#111827]">
              {t('Nhập mật khẩu phòng', 'Enter Room Password')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t('Đóng', 'Close')}
            className="p-1 text-slate-400 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (isLocked || !password.trim()) return;
            onSubmit(prompt.roomId, password.trim());
            setPassword('');
          }}
          className="px-6 pb-6 space-y-4"
        >
          <div className="text-xs text-slate-600">
            {t('Phòng', 'Room')}{' '}
            <span className="font-mono-tech font-bold text-[#111827]">{prompt.roomId}</span>
          </div>

          {prompt.reason === 'invalid' && (
            <div
              role="alert"
              data-testid="room-password-error"
              className="p-2.5 bg-red-50 border border-red-200 text-xs text-red-700"
            >
              {t('Mật khẩu không chính xác.', 'Incorrect password.')}
              {typeof prompt.remainingAttempts === 'number' && prompt.remainingAttempts > 0
                ? ` ${t('Còn lại', 'Remaining')}: ${prompt.remainingAttempts}.`
                : ''}
            </div>
          )}

          {isLocked && (
            <div
              role="alert"
              data-testid="room-password-locked"
              className="p-2.5 bg-amber-50 border border-amber-200 text-xs text-amber-800"
            >
              {t(
                `Nhập sai quá số lần cho phép. Thử lại sau ${lockSecondsLeft}s.`,
                `Too many attempts. Try again in ${lockSecondsLeft}s.`
              )}
            </div>
          )}

          <div>
            <label
              htmlFor="room-password-modal-input"
              className="block text-xs font-medium text-slate-700"
            >
              {t('Mật khẩu', 'Password')}
            </label>
            <input
              id="room-password-modal-input"
              data-testid="room-password-modal-input"
              type="password"
              autoFocus
              required
              disabled={isLocked}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 focus:border-[#2563EB] focus:bg-white focus:outline-none disabled:opacity-50"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              data-testid="room-password-modal-cancel"
              onClick={onCancel}
              className="h-9 px-3.5 text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200"
            >
              {t('Hủy', 'Cancel')}
            </button>
            <button
              type="submit"
              data-testid="room-password-modal-submit"
              disabled={isLocked || !password.trim()}
              className="h-9 px-4 text-xs font-semibold bg-[#2563EB] text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {t('Vào phòng', 'Join')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
