import React, { useCallback, useEffect, useState } from 'react';
import { CHIBI_ROSTER, getAllCharacterSpriteUrls } from '../data/chibiRoster';
import { useLanguage } from '../i18n/LanguageContext';
import { assetUrl } from '../utils/assetUrl';
import { getTransparentSpriteUrl } from '../utils/spriteCutout';
import { AnvaLogo } from './AnvaLogo';

interface SplashLoaderScreenProps {
  onLoaded: () => void;
}

const STATIC_PRELOAD_ASSETS = [
  assetUrl('/assets/aistudio/image_ca612ea9.png'),
  assetUrl('/assets/aistudio/Circle_B_a0889f2c.png'),
  assetUrl('/assets/aistudio/Circle_A_1485c390.png'),
  assetUrl('/assets/aistudio/Circle_C_1c1539a5.png'),
];

const CHARACTER_SPRITE_ASSETS = Array.from(
  new Set(CHIBI_ROSTER.flatMap((c) => getAllCharacterSpriteUrls(c)))
);

const LOADING_LABELS_EN = [
  'INITIALIZING ANCAV WORLD',
  'LOADING INFO CENTER & MAP 5000×5000',
  'PREPARING TRANSPARENT CHIBI ASSETS',
  'SYSTEM READY',
];

const LOADING_LABELS_VI = [
  'ĐANG KHỞI TẠO ANCAV WORLD',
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
export const SplashLoaderScreen: React.FC<SplashLoaderScreenProps> = ({ onLoaded }) => {
  const { lang, setLang, isEn, t } = useLanguage();
  const [progress, setProgress] = useState(8);
  const [readyToStart, setReadyToStart] = useState(false);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let completedUnits = 0;
    const totalUnits = STATIC_PRELOAD_ASSETS.length + CHARACTER_SPRITE_ASSETS.length;

    const markDone = () => {
      completedUnits += 1;
    };

    STATIC_PRELOAD_ASSETS.forEach((src) => {
      const img = new Image();
      img.onload = markDone;
      img.onerror = markDone;
      img.src = src;
    });

    // Pre-cut every character sprite into a true transparent PNG during boot loading
    CHARACTER_SPRITE_ASSETS.forEach((src) => {
      getTransparentSpriteUrl(src).then(markDone, markDone);
    });

    const startTime = performance.now();
    const minDurationMs = 1100;
    let rafId = 0;

    const tick = (now: number) => {
      if (cancelled) return;
      const elapsedRatio = Math.min(1, (now - startTime) / minDurationMs);
      const assetRatio = completedUnits / Math.max(1, totalUnits);
      const easedTime = 1 - Math.pow(1 - elapsedRatio, 2.2);
      const combined = Math.min(99, Math.round((easedTime * 0.62 + assetRatio * 0.38) * 100));

      const allReady = elapsedRatio >= 1 && (assetRatio >= 1 || now - startTime > 3600);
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
    setStarting(true);
    window.setTimeout(() => {
      onLoaded();
    }, 180);
  }, [onLoaded, readyToStart, starting]);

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
        <span className="h-2 w-2 bg-[#2563EB]" />
        <span>ANCAV // CREATING WORLDS</span>
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-7 right-7 font-mono-tech text-[10px] tracking-[0.2em] text-slate-400 uppercase"
      >
        ANCAV WORLD · ©2026
      </div>

      {/* Centered Full-Scale Brand Logo with Ambient Halo & Kinetic Orbit Ring */}
      <div className="relative flex flex-col items-center w-full max-w-md">
        <div
          aria-hidden="true"
          className="animate-ancav-halo-breathe pointer-events-none absolute -top-12 h-56 w-56 rounded-full bg-[radial-gradient(circle,rgba(37,99,235,0.16)_0%,rgba(56,189,248,0.08)_45%,transparent_72%)] blur-xl"
        />
        <div
          aria-hidden="true"
          className="animate-ancav-orbit-slow pointer-events-none absolute -top-10 h-52 w-52 rounded-full border border-dashed border-[#2563EB]/20"
        >
          <span className="absolute -top-1 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-[#2563EB]" />
          <span className="absolute -bottom-1 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-sky-400" />
        </div>

        <div className="animate-ancav-logo-rise relative z-10 w-64 sm:w-80 h-28 sm:h-32 flex items-center justify-center">
          <AnvaLogo size="xl" />
        </div>

        {/* Industrial Dark-Gray/Black + Electric-Blue Loading Bar */}
        <div className="relative z-10 mt-10 w-full max-w-sm">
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
            aria-label={t('Đang tải dữ liệu ANCAV World', 'Loading ANCAV World assets')}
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
                  className="animate-splash-shimmer absolute inset-y-0 w-16 bg-gradient-to-r from-transparent via-white/40 to-transparent"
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

        {/* Click-to-Start Prompt with smooth spring entrance & border pulse */}
        <div className="relative z-10 mt-9 h-14 flex items-center justify-center">
          {readyToStart ? (
            <button
              type="button"
              data-testid="splash-click-to-start-btn"
              onClick={(e) => {
                e.stopPropagation();
                handleStart();
              }}
              className="animate-ancav-cta-enter group relative px-7 py-3 bg-white border border-slate-200/70 hover:border-[#2563EB] hover:-translate-y-0.5 text-[#111827] hover:text-[#2563EB] transition-all shadow-sm hover:shadow-md cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
            >
              {/* Slow fading blinking perimeter border */}
              <span
                aria-hidden="true"
                data-testid="splash-start-border-pulse"
                className="animate-start-border-fade pointer-events-none absolute -inset-[1px] border border-[#2563EB]/85 shadow-[0_0_16px_rgba(37,99,235,0.22)]"
              />
              {/* 4 Animated ANCAV Blue Corner Accents */}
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
                <span className="h-2 w-2 rounded-full bg-[#2563EB] animate-start-border-fade" aria-hidden="true" />
                <span>{t('Nhấp chuột để vào ANCAV World →', 'Click to enter ANCAV World →')}</span>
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
