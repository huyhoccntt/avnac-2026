import React, { useEffect } from 'react';
import {
  Camera,
  Globe,
  Moon,
  RotateCcw,
  Settings,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { playCuteSound, setSoundEnabled } from '../utils/soundFx';

export type AppThemeMode = 'light' | 'dark';

export interface AppSettingsState {
  theme: AppThemeMode;
  soundEnabled: boolean;
  reducedMotion: boolean;
  cameraFollowSelf: boolean;
}

const SETTINGS_STORAGE_KEY = 'ancav_app_settings_v1';

export const DEFAULT_APP_SETTINGS: AppSettingsState = {
  theme: 'light',
  soundEnabled: true,
  reducedMotion: false,
  cameraFollowSelf: true,
};

export function loadAppSettings(): AppSettingsState {
  if (typeof window === 'undefined') return DEFAULT_APP_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_APP_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettingsState>;
    return {
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      soundEnabled: parsed.soundEnabled !== false,
      reducedMotion: Boolean(parsed.reducedMotion),
      cameraFollowSelf: parsed.cameraFollowSelf !== false,
    };
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

export function applyAppSettingsToDom(settings: AppSettingsState): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = settings.theme;
  document.documentElement.dataset.reducedMotion = settings.reducedMotion ? 'true' : 'false';
  setSoundEnabled(settings.soundEnabled);
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

interface SettingsModalProps {
  open: boolean;
  settings: AppSettingsState;
  onUpdateSettings: (next: AppSettingsState) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  onUpdateSettings,
  onClose,
}) => {
  const { lang, setLang, t } = useLanguage();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const update = (patch: Partial<AppSettingsState>) => {
    const next = { ...settings, ...patch };
    applyAppSettingsToDom(next);
    onUpdateSettings(next);
  };

  return (
    <div
      data-board-interactive="true"
      data-testid="settings-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[2px] animate-backdrop-fade"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-md max-h-[88vh] overflow-y-auto bg-white border border-slate-200 shadow-2xl animate-modal-pop-in"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="h-1.5 w-full bg-[#111827] flex">
          <div className="w-20 bg-[#2563EB]" />
          <div className="w-12 bg-[#FACC15]" />
          <div className="w-8 bg-[#EC4899]" />
        </div>

        <div className="px-5 pt-4 pb-3 border-b border-slate-100 flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 font-mono-tech text-[10px] font-bold tracking-[0.18em] text-[#2563EB] uppercase">
              <Settings className="h-3 w-3" />
              <span>ANCAV // PREFERENCES</span>
            </span>
            <h2 id="settings-modal-title" className="mt-0.5 font-display text-lg font-bold text-[#111827]">
              {t('Cài đặt ANCAV World', 'ANCAV World Settings')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cài đặt"
            className="p-1.5 text-slate-400 hover:text-slate-900 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* 1. Theme Mode (Light / Dark — Đổi màu Trắng / Đen) */}
          <div>
            <p className="text-xs font-bold text-slate-700 mb-2">
              {t('Chế độ màu giao diện (Trắng / Đen)', 'Appearance Theme (Light / Dark)')}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="settings-theme-light"
                onClick={() => update({ theme: 'light' })}
                className={`p-3 border text-left transition-all flex items-center gap-2.5 ${
                  settings.theme === 'light'
                    ? 'border-[#2563EB] bg-blue-50/70 ring-1 ring-[#2563EB]'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="w-8 h-8 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
                  <Sun className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-[#111827]">{t('Sáng (Trắng)', 'Light')}</p>
                  <p className="text-[10px] text-slate-500">{t('Mặc định rõ nét', 'Crisp studio')}</p>
                </div>
              </button>

              <button
                type="button"
                data-testid="settings-theme-dark"
                onClick={() => update({ theme: 'dark' })}
                className={`p-3 border text-left transition-all flex items-center gap-2.5 ${
                  settings.theme === 'dark'
                    ? 'border-[#2563EB] bg-slate-900 text-white ring-1 ring-[#2563EB]'
                    : 'border-slate-200 bg-slate-900/90 text-white hover:bg-slate-900'
                }`}
              >
                <div className="w-8 h-8 rounded-full bg-indigo-500/30 text-indigo-200 flex items-center justify-center shrink-0">
                  <Moon className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-white">{t('Tối (Đen)', 'Dark')}</p>
                  <p className="text-[10px] text-slate-300">{t('Dịu mắt ban đêm', 'Night mode')}</p>
                </div>
              </button>
            </div>
          </div>

          {/* 2. Essential Toggles */}
          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            <label className="flex items-center justify-between p-2.5 bg-slate-50 border border-slate-200 cursor-pointer">
              <div className="flex items-center gap-2.5">
                {settings.soundEnabled ? (
                  <Volume2 className="h-4 w-4 text-[#2563EB]" />
                ) : (
                  <VolumeX className="h-4 w-4 text-slate-400" />
                )}
                <div>
                  <p className="text-xs font-semibold text-[#111827]">
                    {t('Âm thanh Emote & Hiệu ứng', 'Emote & UI Sound FX')}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {t('Tiếng còi tàu, thả tim, chuông Pomodoro', 'Train whistle, hearts, Pomodoro bell')}
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.soundEnabled}
                onChange={(e) => {
                  const nextVal = e.target.checked;
                  update({ soundEnabled: nextVal });
                  if (nextVal) playCuteSound('spark');
                }}
                className="h-4 w-4 accent-[#2563EB]"
              />
            </label>

            <label className="flex items-center justify-between p-2.5 bg-slate-50 border border-slate-200 cursor-pointer">
              <div className="flex items-center gap-2.5">
                <Sparkles className="h-4 w-4 text-pink-600" />
                <div>
                  <p className="text-xs font-semibold text-[#111827]">
                    {t('Giảm chuyển động (Chế độ máy nhẹ)', 'Reduced Motion (Battery Saver)')}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {t('Tắt bớt hiệu ứng rung/lơ lửng để mượt hơn', 'Disables extra CSS motion for older devices')}
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.reducedMotion}
                onChange={(e) => update({ reducedMotion: e.target.checked })}
                className="h-4 w-4 accent-[#2563EB]"
              />
            </label>

            <label className="flex items-center justify-between p-2.5 bg-slate-50 border border-slate-200 cursor-pointer">
              <div className="flex items-center gap-2.5">
                <Camera className="h-4 w-4 text-emerald-600" />
                <div>
                  <p className="text-xs font-semibold text-[#111827]">
                    {t('Camera tự động bám theo Chibi', 'Auto-Follow Chibi Camera')}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {t('Giữ nhân vật ở giữa màn hình khi di chuyển', 'Keeps your character centered while walking')}
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.cameraFollowSelf}
                onChange={(e) => update({ cameraFollowSelf: e.target.checked })}
                className="h-4 w-4 accent-[#2563EB]"
              />
            </label>
          </div>

          {/* 3. Language Switcher */}
          <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <Globe className="h-4 w-4 text-[#2563EB]" />
              <span>{t('Ngôn ngữ hiển thị', 'Display Language')}</span>
            </div>
            <div className="flex border border-slate-200 bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setLang('vi')}
                className={`px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  lang === 'vi' ? 'bg-white text-[#111827] shadow-2xs' : 'text-slate-500'
                }`}
              >
                Tiếng Việt
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  lang === 'en' ? 'bg-white text-[#111827] shadow-2xs' : 'text-slate-500'
                }`}
              >
                English
              </button>
            </div>
          </div>

          {/* 4. Reset defaults */}
          <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                applyAppSettingsToDom(DEFAULT_APP_SETTINGS);
                onUpdateSettings(DEFAULT_APP_SETTINGS);
              }}
              className="text-xs font-semibold text-slate-500 hover:text-slate-900 inline-flex items-center gap-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t('Đặt lại mặc định', 'Reset defaults')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 bg-[#111827] hover:bg-slate-800 text-white text-xs font-semibold"
            >
              {t('Xong', 'Done')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
