import { assetUrl } from '../utils/assetUrl';
import React, { useCallback, useEffect, useState } from 'react';
import { CHIBI_ROSTER } from '../data/chibiRoster';
import { useLanguage } from '../i18n/LanguageContext';
import { getTransparentSpriteUrl } from '../utils/spriteCutout';
import { ANVA_LOGO_SRC, AnvaLogo } from './AnvaLogo';
import { EndfieldAudioToggle } from './HeaderAudioAndNotri';

interface SplashLoaderScreenProps {
  onLoaded: () => void;
  onStartGesture?: () => void;
  isBgmMuted?: boolean;
  isBgmPlaying?: boolean;
  onToggleBgmMute?: () => void;
}

const STATIC_PRELOAD_ASSETS = [
  ANVA_LOGO_SRC,
  assetUrl('/sprites/app/intro_circle_b.png'),
  assetUrl('/sprites/app/intro_circle_a.png'),
  assetUrl('/sprites/app/intro_circle_c.png'),
];

// Preload ONLY each character's single base card sprite during boot so the splash screen opens
// rapidly; walk sheets & pose sprites are loaded lazily for the chosen character and room peers.
const CHARACTER_PREVIEW_ASSETS = Array.from(new Set(CHIBI_ROSTER.map((c) => c.image)));

const LOADING_LABELS_EN = [
  'INITIALIZING ANVA WORLD',
  'LOADING INFO CENTER & MAP 5000×5000',
  'PREPARING TRANSPARENT CHIBI ASSETS',
  'SYSTEM READY',
];

const LOADING_LABELS_VI = [
  'ĐANG KHỞI TẠO ANVA WORLD',
  'ĐANG TẢI INFO CENTER & BẢN ĐỒ 5000×5000',
  'ĐANG CHUẨN BỊ NHÂN VẬT CHIBI',
  'HỆ THỐNG SẴN SÀNG',
];

/**
 * Stage 1 Full-Screen White Boot Loader:
 * Loads all core artwork & pre-cuts transparent character sprites (including Femme Soule and future
 * roster additions) to 100%, then pauses and waits for the user to click "Nhấp chuột để bắt đầu..."
 * before launching the blurred circle intro transition.
 */
export const SplashLoaderScreen: React.FC<SplashLoaderScreenProps> = ({
  onLoaded,
  onStartGesture,
  isBgmMuted = false,
  isBgmPlaying = false,
  onToggleBgmMute,
}) => {
  const { lang, setLang, isEn, t } = useLanguage();
  const [progress, setProgress] = useState(8);
  const [readyToStart, setReadyToStart] = useState(false);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let completedUnits = 0;
    const totalUnits = STATIC_PRELOAD_ASSETS.length + CHARACTER_PREVIEW_ASSETS.length;

    const markDone = () => {
      completedUnits += 1;
    };

    STATIC_PRELOAD_ASSETS.forEach((src) => {
      const img = new Image();
      img.onload = markDone;
      img.onerror = markDone;
      img.src = src;
    });

    // Pre-cut only base roster card previews into transparent PNGs for instant character select
    CHARACTER_PREVIEW_ASSETS.forEach((src) => {
      getTransparentSpriteUrl(src).then(markDone, markDone);
    });

    const startTime = performance.now();
    const minDurationMs = 550;
    let rafId = 0;

    const tick = (now: number) => {
      if (cancelled) return;
      const elapsedRatio = Math.min(1, (now - startTime) / minDurationMs);
      const assetRatio = completedUnits / Math.max(1, totalUnits);
      const easedTime = 1 - Math.pow(1 - elapsedRatio, 2.2);
      const combined = Math.min(99, Math.round((easedTime * 0.62 + assetRatio * 0.38) * 100));

      const allReady = elapsedRatio >= 1 && (assetRatio >= 1 || now - startTime > 2000);
      if (allReady) {
        setProgress(100);
        setReadyToStart(true);
        return;
      }

      setProgress((prev) => Math.max(prev, combined));
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  const handleStart = useCallback(() => {
    if (!readyToStart || starting) return;
    onStartGesture?.();
    setStarting(true);
    window.setTimeout(() => {
      onLoaded();
    }, 180);
  }, [onLoaded, onStartGesture, readyToStart, starting]);

  useEffect(() => {
    if (!readyToStart || starting) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleStart();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleStart, readyToStart, starting]);

  const stageIndex =
    readyToStart ? 3 : progress < 32 ? 0 : progress < 68 ? 1 : 2;
  const loadingLabels = isEn ? LOADING_LABELS_EN : LOADING_LABELS_VI;

  return (
    <div
      data-testid="splash-loader-screen"
      data-loading-progress={progress}
      data-ready-to-start={readyToStart ? 'true' : 'false'}
      data-lang={lang}
      onClick={readyToStart ? handleStart : undefined}
      className={`fixed inset-0 z-[60] bg-white flex flex-col items-center justify-center px-6 select-none transition-opacity duration-200 ${
        starting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      } ${readyToStart ? 'cursor-pointer' : ''}`}
    >
      {/* Subtle architectural corner registration lines */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-7 left-7 flex items-center gap-2 font-mono-tech text-[10px] tracking-[0.22em] text-slate-400 uppercase"
      >
        <span className="h-2 w-2 bg-[#111827]" />
        <span>ANVA // CREATING WORLDS</span>
      </div>
      {onToggleBgmMute && (
        <div
          className="absolute top-6 right-6 z-20"
          onClick={(e) => e.stopPropagation()}
        >
          <EndfieldAudioToggle
            muted={isBgmMuted}
            isPlaying={isBgmPlaying}
            onToggle={onToggleBgmMute}
            testId="splash-audio-toggle-btn"
          />
        </div>
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-7 right-7 font-mono-tech text-[10px] tracking-[0.2em] text-slate-400 uppercase"
      >
        Designed by TrutAnh. ©2026 HiepHoiWibu. All rights reserved.
      </div>

      {/* Centered Full-Scale Brand Logo */}
      <div className="flex flex-col items-center w-full max-w-md">
        <div className="w-64 sm:w-80 h-28 sm:h-32 flex items-center justify-center">
          <AnvaLogo size="xl" />
        </div>

        {/* Industrial Dark-Gray/Black + Electric-Blue Loading Bar */}
        <div className="mt-10 w-full max-w-sm">
          <div className="flex items-end justify-between mb-2">
            <span className="font-mono-tech text-[10px] tracking-[0.18em] text-slate-500 uppercase">
              {loadingLabels[stageIndex]}
            </span>
            <span className="font-numeric text-sm font-bold text-[#111827]">
              {progress}%
            </span>
          </div>

          <div
            role="progressbar"
            aria-label={t('Đang tải dữ liệu Anva World', 'Loading Anva World assets')}
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
            className="relative h-2.5 w-full bg-slate-200 border border-slate-300 overflow-hidden"
          >
            {/* Dark gray-black base + electric blue leading segment */}
            <div
              className="relative h-full transition-[width] duration-150 ease-out flex overflow-hidden"
              style={{ width: `${progress}%` }}
            >
              <div
                className="h-full w-full"
                style={{
                  background:
                    'linear-gradient(90deg, #111827 0%, #334155 48%, #1E40AF 76%, #2563EB 100%)',
                }}
              />
              {!readyToStart && (
                <div
                  aria-hidden="true"
                  className="animate-splash-shimmer absolute inset-y-0 w-16 bg-gradient-to-r from-transparent via-white/35 to-transparent"
                />
              )}
            </div>
          </div>

          {/* Subtle black/gray/blue segmented micro-bar + Interactive EN / VI Language Switcher */}
          <div className="mt-2 flex items-center justify-between text-[10px] font-mono-tech text-slate-400">
            <div className="flex items-center gap-1" aria-hidden="true">
              <span className="h-1 w-6 bg-[#111827]" />
              <span className="h-1 w-4 bg-slate-400" />
              <span className="h-1 w-8 bg-[#2563EB]" />
            </div>

            <div
              role="group"
              aria-label={t('Chọn ngôn ngữ giao diện', 'Switch interface language')}
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 select-none"
            >
              <button
                type="button"
                data-testid="splash-lang-en-btn"
                aria-pressed={lang === 'en'}
                onClick={(e) => {
                  e.stopPropagation();
                  setLang('en');
                }}
                className={`px-1 py-0.5 transition-colors cursor-pointer ${
                  lang === 'en'
                    ? 'text-[#2563EB] font-bold underline underline-offset-2'
                    : 'text-slate-400 hover:text-[#111827]'
                }`}
              >
                EN
              </button>
              <span aria-hidden="true" className="text-slate-300">
                /
              </span>
              <button
                type="button"
                data-testid="splash-lang-vi-btn"
                aria-pressed={lang === 'vi'}
                onClick={(e) => {
                  e.stopPropagation();
                  setLang('vi');
                }}
                className={`px-1 py-0.5 transition-colors cursor-pointer ${
                  lang === 'vi'
                    ? 'text-[#2563EB] font-bold underline underline-offset-2'
                    : 'text-slate-400 hover:text-[#111827]'
                }`}
              >
                VI
              </button>
            </div>
          </div>
        </div>

        {/* Click-to-Start Prompt with slow-fading border blink (appears once 100% loaded) */}
        <div className="mt-9 h-14 flex items-center justify-center">
          {readyToStart ? (
            <button
              type="button"
              data-testid="splash-click-to-start-btn"
              onClick={(e) => {
                e.stopPropagation();
                handleStart();
              }}
              className="group relative px-7 py-3 bg-white border border-slate-200/70 hover:border-[#2563EB] text-[#111827] hover:text-[#2563EB] transition-colors shadow-xs cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
            >
              {/* Slow fading blinking perimeter border */}
              <span
                aria-hidden="true"
                data-testid="splash-start-border-pulse"
                className="animate-start-border-fade pointer-events-none absolute -inset-[1px] border border-[#2563EB]/85 shadow-[0_0_12px_rgba(37,99,235,0.18)]"
              />
              {/* 4 Slow-Fading Animated ANVA Blue Corner Accents */}
              <span
                aria-hidden="true"
                className="animate-start-border-fade pointer-events-none absolute -top-[1px] -left-[1px] h-2.5 w-2.5 border-t-2 border-l-2 border-[#2563EB]"
              />
              <span
                aria-hidden="true"
                className="animate-start-border-fade pointer-events-none absolute -top-[1px] -right-[1px] h-2.5 w-2.5 border-t-2 border-r-2 border-[#2563EB]"
              />
              <span
                aria-hidden="true"
                className="animate-start-border-fade pointer-events-none absolute -bottom-[1px] -left-[1px] h-2.5 w-2.5 border-b-2 border-l-2 border-[#2563EB]"
              />
              <span
                aria-hidden="true"
                className="animate-start-border-fade pointer-events-none absolute -bottom-[1px] -right-[1px] h-2.5 w-2.5 border-b-2 border-r-2 border-[#2563EB]"
              />
              <span className="relative flex items-center gap-2.5 font-display text-sm font-semibold tracking-wide">
                <span className="h-2 w-2 bg-[#2563EB] animate-start-border-fade" aria-hidden="true" />
                <span>{t('Nhấp chuột để bắt đầu...', 'Click to start...')}</span>
              </span>
            </button>
          ) : (
            <span className="font-mono-tech text-[10px] tracking-[0.18em] text-slate-400 uppercase">
              {t('ĐANG CHUẨN BỊ DỮ LIỆU THẾ GIỚI...', 'PREPARING WORLD DATA...')}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
