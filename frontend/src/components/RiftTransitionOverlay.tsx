import React, { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext';

interface RiftTransitionOverlayProps {
  direction: 'enter' | 'exit';
  isReadyToReveal: boolean;
  loadProgress: number;
  statusText?: string;
  onRevealStart?: () => void;
  onComplete: () => void;
}

type LoaderPhase = 'enter' | 'loading' | 'complete' | 'reveal';

const SCALE_TICKS = Array.from({ length: 11 }, (_, idx) => idx * 10);

/**
 * Endfield × Anva World Split-Shutter Spatial Rift Transition (modeled on Transition 2).
 * Loads live Rift arena state & avatar resources while sweeping 00% -> 100%, then
 * triggers a crimson-blue seam flash and parts upper/lower architectural shutters.
 */
export const RiftTransitionOverlay: React.FC<RiftTransitionOverlayProps> = ({
  direction,
  isReadyToReveal,
  loadProgress,
  statusText = '',
  onRevealStart,
  onComplete,
}) => {
  const { t } = useLanguage();
  const [phase, setPhase] = useState<LoaderPhase>('enter');
  const [displayProgress, setDisplayProgress] = useState(0);
  const completedRef = useRef(false);
  const revealTriggeredRef = useRef(false);
  const isReadyRef = useRef(isReadyToReveal);
  const targetProgressRef = useRef(loadProgress);
  const onCompleteRef = useRef(onComplete);
  const onRevealStartRef = useRef(onRevealStart);

  isReadyRef.current = isReadyToReveal;
  targetProgressRef.current = Math.max(0, Math.min(100, Math.round(loadProgress)));
  onCompleteRef.current = onComplete;
  onRevealStartRef.current = onRevealStart;

  useEffect(() => {
    const tLoading = window.setTimeout(() => setPhase('loading'), 90);
    const startTime = performance.now();
    const minSweepMs = direction === 'enter' ? 920 : 680;
    let rafId = 0;
    let completeTimer: number | null = null;
    let endTimer: number | null = null;
    let current = 0;

    const triggerReveal = () => {
      if (revealTriggeredRef.current) return;
      revealTriggeredRef.current = true;
      setDisplayProgress(100);
      setPhase('complete');

      completeTimer = window.setTimeout(() => {
        onRevealStartRef.current?.();
        setPhase('reveal');
        endTimer = window.setTimeout(() => {
          if (completedRef.current) return;
          completedRef.current = true;
          onCompleteRef.current();
        }, 520);
      }, 210);
    };

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const timeRatio = Math.min(1, elapsed / minSweepMs);
      const easedTimePct = (1 - Math.pow(1 - timeRatio, 2.35)) * 100;
      const realTarget = isReadyRef.current
        ? 100
        : Math.min(96, Math.max(22, targetProgressRef.current));
      const desired = isReadyRef.current
        ? easedTimePct
        : Math.min(realTarget, easedTimePct * 0.96);

      current = current + (desired - current) * 0.22;
      const rounded = Math.min(100, Math.max(0, Math.round(current)));
      setDisplayProgress(rounded);

      if (isReadyRef.current && timeRatio >= 1 && rounded >= 99) {
        triggerReveal();
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.clearTimeout(tLoading);
      window.cancelAnimationFrame(rafId);
      if (completeTimer !== null) window.clearTimeout(completeTimer);
      if (endTimer !== null) window.clearTimeout(endTimer);
    };
  }, [direction]);

  const isEntering = direction === 'enter';
  const isRevealing = phase === 'reveal';
  const isComplete = phase === 'complete' || isRevealing;
  const formattedPct = String(displayProgress).padStart(2, '0');

  const headline = isEntering
    ? t('Đang tiến vào Không gian bên trong Khe nứt', 'Entering Spatial Rift Dimension')
    : t('Đang thoát Khe nứt, quay lại khu vực', 'Exiting Rift, returning to Public sector');

  const subStatus = isComplete
    ? isEntering
      ? t('Đồng bộ không gian hoàn tất', 'Rift sync complete')
      : t('Đã định vị điểm trở về', 'Return coordinates locked')
    : statusText.trim() ||
      (isEntering
        ? t('Đang tải dữ liệu bản đồ & tài nguyên...', 'Loading arena telemetry & assets...')
        : t('Đang đồng bộ lại Room Public...', 'Re-syncing Public room...'));

  const accentPrimary = isEntering ? '#EF4444' : '#2563EB';
  const accentSecondary = isEntering ? '#38BDF8' : '#FACC15';

  return (
    <div
      data-testid="rift-transition-overlay"
      data-rift-direction={direction}
      data-rift-phase={phase}
      role="status"
      aria-live="polite"
      className={`fixed inset-0 z-[85] overflow-hidden select-none ${
        isRevealing ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
    >
      {/* Upper Cosmic Architectural Shutter */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-1/2 will-change-transform transition-transform duration-[500ms] ease-[cubic-bezier(0.76,0,0.24,1)]"
        style={{
          background:
            'linear-gradient(180deg, #030712 0%, #071226 68%, #0B1B38 100%)',
          backgroundImage:
            'linear-gradient(to right, rgba(96,165,250,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(96,165,250,0.06) 1px, transparent 1px), linear-gradient(180deg, #030712 0%, #071226 68%, #0B1B38 100%)',
          backgroundSize: '48px 48px, 48px 48px, 100% 100%',
          transform: isRevealing ? 'translate3d(0, -104%, 0)' : 'translate3d(0, 0, 0)',
        }}
      >
        <div
          className="absolute inset-0"
          style={{
            background: isEntering
              ? 'radial-gradient(ellipse 68% 90% at 50% 100%, rgba(239,68,68,0.16) 0%, rgba(37,99,235,0.08) 42%, transparent 75%)'
              : 'radial-gradient(ellipse 68% 90% at 50% 100%, rgba(37,99,235,0.18) 0%, transparent 75%)',
          }}
        />
        <div className="absolute inset-x-0 top-0 h-1 bg-slate-900 flex">
          <div className="h-full w-28 sm:w-44" style={{ backgroundColor: accentPrimary }} />
          <div className="h-full w-10 bg-[#2563EB]" />
          <div className="h-full w-6 bg-[#FACC15]" />
        </div>
        <div
          className="absolute inset-x-0 bottom-0 h-[2px] transition-opacity duration-200"
          style={{
            backgroundColor: accentPrimary,
            opacity: isComplete ? 1 : 0.35,
          }}
        />
      </div>

      {/* Lower Cosmic Architectural Shutter */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-1/2 will-change-transform transition-transform duration-[500ms] ease-[cubic-bezier(0.76,0,0.24,1)]"
        style={{
          background:
            'linear-gradient(0deg, #030712 0%, #071226 68%, #0B1B38 100%)',
          backgroundImage:
            'linear-gradient(to right, rgba(96,165,250,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(96,165,250,0.06) 1px, transparent 1px), linear-gradient(0deg, #030712 0%, #071226 68%, #0B1B38 100%)',
          backgroundSize: '48px 48px, 48px 48px, 100% 100%',
          transform: isRevealing ? 'translate3d(0, 104%, 0)' : 'translate3d(0, 0, 0)',
        }}
      >
        <div
          className="absolute inset-0"
          style={{
            background: isEntering
              ? 'radial-gradient(ellipse 68% 90% at 50% 0%, rgba(56,189,248,0.14) 0%, rgba(239,68,68,0.07) 45%, transparent 75%)'
              : 'radial-gradient(ellipse 68% 90% at 50% 0%, rgba(56,189,248,0.14) 0%, transparent 75%)',
          }}
        />
        <div
          className="absolute inset-x-0 top-0 h-[1px] transition-opacity duration-200"
          style={{
            backgroundColor: accentSecondary,
            opacity: isComplete ? 1 : 0.25,
          }}
        />
        <div className="absolute inset-x-0 bottom-0 h-1 bg-slate-800 flex justify-end">
          <div className="h-full w-10 bg-[#FACC15]" />
          <div className="h-full w-24 sm:w-36 bg-[#2563EB]" />
        </div>
      </div>

      {/* Center Seam Rift Flash */}
      {isComplete && (
        <div
          aria-hidden="true"
          className="animate-endfield-seam-flash pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 z-30 h-[3px] flex items-center justify-center"
        >
          <div
            className="h-full w-full"
            style={{
              background: isEntering
                ? 'linear-gradient(90deg, transparent 0%, #EF4444 35%, #38BDF8 65%, transparent 100%)'
                : 'linear-gradient(90deg, transparent 0%, #2563EB 50%, transparent 100%)',
            }}
          />
          <div className="absolute h-[5px] w-40 bg-[#FACC15] shadow-[0_0_22px_rgba(239,68,68,0.6)]" />
        </div>
      )}

      {/* Corner Calibration Marks */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 z-10 transition-opacity duration-250 ${
          isRevealing ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <div className="absolute top-5 left-5 sm:top-8 sm:left-10 flex items-center gap-2.5">
          <span
            className="h-4 w-4 border-t-2 border-l-2"
            style={{ borderColor: accentPrimary }}
          />
          <span className="font-mono-tech text-[11px] tracking-[0.2em] text-slate-300/80">
            {isEntering ? 'ANVA // RIFT SECTOR' : 'ANVA // PUBLIC SECTOR'}
          </span>
        </div>
        <div className="absolute top-5 right-5 sm:top-8 sm:right-10 flex items-center gap-2.5">
          <span className="hidden sm:inline font-mono-tech text-xs tracking-[0.16em] text-blue-300/60">
            {isEntering ? '10000 × 20000' : '5000 × 5000'}
          </span>
          <span className="h-4 w-4 border-t-2 border-r-2 border-[#38BDF8]" />
        </div>
        <div className="absolute bottom-5 left-5 sm:bottom-8 sm:left-10 flex items-center gap-2">
          <span className="h-4 w-4 border-b-2 border-l-2 border-[#38BDF8]" />
          <span className="h-1.5 w-8 bg-slate-600" />
          <span className="h-1.5 w-4" style={{ backgroundColor: accentPrimary }} />
        </div>
        <div className="absolute bottom-5 right-5 sm:bottom-8 sm:right-10 flex items-center gap-2">
          <span className="font-mono-tech text-[11px] text-slate-400">ONLINE SYNC</span>
          <span className="h-4 w-4 border-b-2 border-r-2 border-[#FACC15]" />
        </div>
      </div>

      {/* Centered Endfield Loader Stage */}
      <div
        className={`relative z-20 h-full w-full flex flex-col items-center justify-center px-6 sm:px-12 transition-all duration-300 ${
          isRevealing ? 'opacity-0 scale-[1.03]' : 'opacity-100 scale-100'
        }`}
      >
        <div className="w-full max-w-md sm:max-w-xl md:max-w-2xl flex flex-col items-center">
          {/* Crisp White RIFT ARENA Title */}
          <div className="relative flex items-center justify-center px-10 py-6">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-0 h-4 w-4 border-t-2 border-l-2"
              style={{ borderColor: accentPrimary }}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 right-0 h-4 w-4 border-t-2 border-r-2 border-[#38BDF8]"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 h-4 w-4 border-b-2 border-l-2 border-[#38BDF8]"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 right-0 h-4 w-4 border-b-2 border-r-2 border-[#FACC15]"
            />
            <div
              data-testid="rift-transition-title"
              className="relative z-10 font-display text-4xl sm:text-5xl md:text-6xl font-black tracking-[0.2em] text-white uppercase select-none"
            >
              RIFT ARENA
            </div>
          </div>

          <p
            data-testid="rift-transition-headline"
            className="mt-3 text-center font-display text-sm sm:text-base md:text-lg font-semibold text-slate-100 tracking-wide"
          >
            {headline}
          </p>

          {/* Precision Horizontal Loading Block */}
          <div className="mt-8 w-full max-w-sm sm:max-w-lg md:max-w-xl">
            <div className="flex items-end justify-between gap-4 mb-3">
              <div className="min-w-0 flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="inline-block h-2 w-2 rotate-45 shrink-0"
                  style={{ backgroundColor: accentPrimary }}
                />
                <span className="font-display text-xs sm:text-sm font-medium text-slate-300 truncate">
                  {subStatus}
                </span>
              </div>
              <div className="shrink-0 flex items-baseline gap-0.5 leading-none">
                <span className="font-numeric text-4xl sm:text-5xl font-bold text-white tabular-nums tracking-tight">
                  {formattedPct}
                </span>
                <span
                  className="font-numeric text-lg sm:text-xl font-bold"
                  style={{ color: accentSecondary }}
                >
                  %
                </span>
              </div>
            </div>

            <div
              role="progressbar"
              aria-valuenow={displayProgress}
              aria-valuemin={0}
              aria-valuemax={100}
              className="relative h-2.5 sm:h-3 w-full bg-slate-900/90 border border-blue-400/30 overflow-hidden"
            >
              <div
                className="relative h-full will-change-transform origin-left transition-transform duration-100 ease-out"
                style={{
                  transform: `scaleX(${Math.max(0.01, displayProgress / 100)})`,
                  background: isEntering
                    ? 'linear-gradient(90deg, #DC2626 0%, #2563EB 58%, #38BDF8 100%)'
                    : 'linear-gradient(90deg, #1E3A8A 0%, #2563EB 65%, #FACC15 100%)',
                }}
              >
                {!isComplete && (
                  <div
                    aria-hidden="true"
                    className="animate-endfield-scan-beam absolute inset-y-0 w-24 bg-gradient-to-r from-transparent via-white/60 to-transparent"
                  />
                )}
              </div>
            </div>

            <div className="mt-2.5 flex items-center justify-between" aria-hidden="true">
              {SCALE_TICKS.map((tick) => {
                const passed = displayProgress >= tick;
                const major = tick % 50 === 0;
                return (
                  <div key={tick} className="flex flex-col items-center gap-1">
                    <span
                      className={`w-px ${major ? 'h-2.5' : 'h-1.5'} ${
                        passed ? 'bg-[#38BDF8]' : 'bg-slate-700'
                      }`}
                    />
                    {major && (
                      <span
                        className={`font-mono-tech text-[10px] tabular-nums ${
                          passed ? 'text-slate-200 font-semibold' : 'text-slate-600'
                        }`}
                      >
                        {tick}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
