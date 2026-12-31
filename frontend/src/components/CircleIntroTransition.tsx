import React, { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import { AnvaLogo } from './AnvaLogo';

interface CircleIntroTransitionProps {
  onComplete: () => void;
  /**
   * Called the moment the split-shutter reveal opens so the background blur veil
   * clears synchronously behind the parting architectural shutters.
   */
  onRevealStart?: () => void;
  mode?: 'opener' | 'world-load';
  playerName?: string;
  isRoomSwitch?: boolean;
  targetRoomId?: string;
  isReadyToReveal?: boolean;
  loadProgress?: number;
  statusText?: string;
}

type LoaderPhase = 'enter' | 'loading' | 'complete' | 'reveal';

const SCALE_TICKS = Array.from({ length: 11 }, (_, idx) => idx * 10);

const OPENER_SPARKS = [
  { top: '26%', left: '34%', size: 12, color: '#2563EB', delay: '0ms' },
  { top: '22%', left: '64%', size: 9, color: '#FACC15', delay: '60ms' },
  { top: '68%', left: '28%', size: 10, color: '#60A5FA', delay: '90ms' },
  { top: '72%', left: '68%', size: 13, color: '#2563EB', delay: '40ms' },
  { top: '44%', left: '20%', size: 8, color: '#FACC15', delay: '110ms' },
  { top: '48%', left: '78%', size: 9, color: '#60A5FA', delay: '80ms' },
];

/**
 * Classic Circular Opener Transition (Stage 1 — right after Cloudflare verification / page entry):
 * Pure-white converging circular wave -> Anva transparent logo -> Anva Electric Blue double-ring sweep
 * -> crisp white circular exit revealing the Character Selection screen smoothly underneath.
 */
const ClassicCircularOpener: React.FC<{
  onComplete: () => void;
  onRevealStart?: () => void;
}> = ({ onComplete, onRevealStart }) => {
  const { t } = useLanguage();
  const [phase, setPhase] = useState<'sweep' | 'reveal'>('sweep');
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  const onRevealStartRef = useRef(onRevealStart);

  onCompleteRef.current = onComplete;
  onRevealStartRef.current = onRevealStart;

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const revealMs = prefersReduced ? 120 : 820;
    const doneMs = prefersReduced ? 360 : 1680;

    const tReveal = window.setTimeout(() => {
      onRevealStartRef.current?.();
      setPhase('reveal');
    }, revealMs);

    const tDone = window.setTimeout(() => {
      if (completedRef.current) return;
      completedRef.current = true;
      onCompleteRef.current();
    }, doneMs);

    return () => {
      window.clearTimeout(tReveal);
      window.clearTimeout(tDone);
    };
  }, []);

  const isRevealing = phase === 'reveal';

  return (
    <div
      data-testid="circle-intro-overlay"
      data-intro-mode="opener"
      data-intro-phase={phase}
      role="status"
      aria-live="polite"
      aria-label={t('Đang mở Anva World', 'Opening Anva World')}
      className={`fixed inset-0 z-[80] overflow-hidden select-none flex items-center justify-center ${
        isRevealing ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
    >
      {/* Clean initial white canvas that fades away seamlessly while the blue circle fills the screen */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 bg-white transition-opacity duration-300 ease-out ${
          isRevealing ? 'opacity-0' : 'opacity-100'
        }`}
      />

      {/* Converging white circular wave */}
      <div
        aria-hidden="true"
        className="animate-opener-white-wave motion-reduce:hidden pointer-events-none absolute h-[38vmax] w-[38vmax] rounded-full bg-white shadow-[0_0_80px_rgba(37,99,235,0.12)] will-change-transform"
      />

      {/* Converging white double-ring accent */}
      <div
        aria-hidden="true"
        className="animate-opener-white-ring motion-reduce:hidden pointer-events-none absolute h-[36vmax] w-[36vmax] rounded-full border-[6px] border-slate-200/90 ring-4 ring-white/80 will-change-transform"
      />

      {/* Expanding solid Anva Electric Blue sweep circle */}
      <div
        aria-hidden="true"
        className="animate-opener-blue-solid motion-reduce:hidden pointer-events-none absolute h-[38vmax] w-[38vmax] rounded-full bg-[#2563EB] will-change-transform"
      />

      {/* Expanding Anva Electric Blue double-ring halo */}
      <div
        aria-hidden="true"
        className="animate-opener-blue-ring motion-reduce:hidden pointer-events-none absolute h-[42vmax] w-[42vmax] rounded-full border-[5px] sm:border-[7px] border-[#60A5FA]/90 will-change-transform"
      >
        <div className="absolute inset-2.5 sm:inset-3.5 rounded-full border-[2px] border-white/75" />
      </div>

      {/* Delicate geometric sparks radiating from the blue circle */}
      <div
        aria-hidden="true"
        className="animate-klee-sparks motion-reduce:hidden pointer-events-none absolute inset-0 flex items-center justify-center will-change-transform"
      >
        <div className="relative h-[46vmin] w-[46vmin] max-h-[380px] max-w-[380px]">
          {OPENER_SPARKS.map((spark, idx) => (
            <span
              key={idx}
              className="absolute rotate-45"
              style={{
                top: spark.top,
                left: spark.left,
                width: `${spark.size}px`,
                height: `${spark.size}px`,
                backgroundColor: spark.color,
              }}
            />
          ))}
        </div>
      </div>

      {/* Final crisp white circular exit wave unveiling the Character Selection modal */}
      <div
        aria-hidden="true"
        className="animate-opener-white-exit motion-reduce:hidden pointer-events-none absolute h-[38vmax] w-[38vmax] rounded-full bg-[#F8FAFC] will-change-transform"
      />

      {/* Centered Transparent Anva Brand Logo vanishing cleanly into the circular sweep */}
      <div className="animate-opener-logo-vanish relative z-10 flex items-center justify-center will-change-transform">
        <AnvaLogo imgClassName="h-24 sm:h-32 md:h-40 lg:h-44 drop-shadow-[0_8px_20px_rgba(37,99,235,0.16)]" />
      </div>
    </div>
  );
};

/**
 * Dual-Mode Anva World Transition System:
 * - mode="opener": Classic circular white -> Anva Electric Blue sweep right after entry / Cloudflare verification.
 * - mode="world-load": Endfield-inspired architectural second loader styled in Anva World's light palette,
 *   ending with a razor-thin center seam flash and split-shutter reveal into the live world.
 */
export const CircleIntroTransition: React.FC<CircleIntroTransitionProps> = (props) => {
  if (props.mode === 'opener') {
    return (
      <ClassicCircularOpener
        onComplete={props.onComplete}
        onRevealStart={props.onRevealStart}
      />
    );
  }
  return <EndfieldWorldLoader {...props} />;
};

const EndfieldWorldLoader: React.FC<CircleIntroTransitionProps> = ({
  onComplete,
  onRevealStart,
  mode = 'world-load',
  playerName = '',
  isRoomSwitch = false,
  targetRoomId = '',
  isReadyToReveal = true,
  loadProgress = 100,
  statusText = '',
}) => {
  const { t } = useLanguage();
  const [phase, setPhase] = useState<LoaderPhase>('enter');
  const [displayProgress, setDisplayProgress] = useState<number>(0);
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

  const finishOnce = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    onCompleteRef.current();
  };

  useEffect(() => {
    const tLoading = window.setTimeout(() => setPhase('loading'), 110);

    const startTime = performance.now();
    const minSweepMs = 820;
    let rafId = 0;
    let completeTimer: number | null = null;
    let endTimer: number | null = null;
    let current = 0;

    const triggerRevealSequence = () => {
      if (revealTriggeredRef.current) return;
      revealTriggeredRef.current = true;
      setDisplayProgress(100);
      setPhase('complete');

      completeTimer = window.setTimeout(() => {
        onRevealStartRef.current?.();
        setPhase('reveal');
        endTimer = window.setTimeout(() => {
          finishOnce();
        }, 560);
      }, 240);
    };

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const timeRatio = Math.min(1, elapsed / minSweepMs);
      // Fast initial acceleration, crisp precision easing near 90-100% like Endfield's loader
      const easedTimePct = (1 - Math.pow(1 - timeRatio, 2.4)) * 100;

      const realTarget = isReadyRef.current ? 100 : Math.min(97, Math.max(24, targetProgressRef.current));
      const desired = isReadyRef.current
        ? easedTimePct
        : Math.min(realTarget, easedTimePct * 0.96);

      current = current + (desired - current) * 0.22;
      const rounded = Math.min(100, Math.max(0, Math.round(current)));
      setDisplayProgress(rounded);

      if (isReadyRef.current && timeRatio >= 1 && rounded >= 99) {
        triggerRevealSequence();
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
  }, [mode]);

  const isRevealing = phase === 'reveal';
  const isComplete = phase === 'complete' || isRevealing;
  const formattedPct = String(displayProgress).padStart(2, '0');
  const trimmedName = playerName.trim();

  const resolvedStatus = isComplete
    ? isRoomSwitch
      ? t('Khu vực đã sẵn sàng', 'Area ready')
      : t('Bản đồ đã sẵn sàng', 'World ready')
    : statusText.trim() ||
      (isRoomSwitch
        ? t('Đang đổi khu vực, vui lòng chờ một lát...', 'Switching area, please wait a moment...')
        : t('Đang nạp không gian Anva World...', 'Loading Anva World space...'));

  return (
    <div
      data-testid="circle-intro-overlay"
      data-intro-mode={mode}
      data-intro-phase={phase}
      data-load-progress={displayProgress}
      role="status"
      aria-live="polite"
      aria-label={t('Đang tải thế giới Anva World', 'Loading Anva World')}
      className={`fixed inset-0 z-[70] overflow-hidden select-none ${
        isRevealing ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
    >
      {/* Upper Architectural Shutter Panel */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-1/2 bg-[#F8FAFC] anva-endfield-grid will-change-transform transition-transform duration-[540ms] ease-[cubic-bezier(0.76,0,0.24,1)]"
        style={{
          transform: isRevealing ? 'translate3d(0, -104%, 0)' : 'translate3d(0, 0, 0)',
        }}
      >
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 70% 90% at 50% 100%, rgba(37, 99, 235, 0.06) 0%, rgba(248, 250, 252, 0) 72%)',
          }}
        />
        {/* Crisp Architectural Top Framing Bar */}
        <div className="absolute inset-x-0 top-0 h-1 bg-[#111827] flex">
          <div className="h-full w-28 sm:w-44 bg-[#2563EB]" />
          <div className="h-full w-8 sm:w-12 bg-[#FACC15]" />
        </div>
        {/* Bottom Seam Edge of Top Shutter */}
        <div
          className={`absolute inset-x-0 bottom-0 h-[2px] transition-opacity duration-200 ${
            isComplete ? 'opacity-100 bg-[#2563EB]' : 'opacity-20 bg-slate-300'
          }`}
        />
      </div>

      {/* Lower Architectural Shutter Panel */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-1/2 bg-[#F8FAFC] anva-endfield-grid will-change-transform transition-transform duration-[540ms] ease-[cubic-bezier(0.76,0,0.24,1)]"
        style={{
          transform: isRevealing ? 'translate3d(0, 104%, 0)' : 'translate3d(0, 0, 0)',
        }}
      >
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 70% 90% at 50% 0%, rgba(37, 99, 235, 0.05) 0%, rgba(248, 250, 252, 0) 72%)',
          }}
        />
        {/* Top Seam Edge of Bottom Shutter */}
        <div
          className={`absolute inset-x-0 top-0 h-[1px] transition-opacity duration-200 ${
            isComplete ? 'opacity-100 bg-[#FACC15]' : 'opacity-15 bg-slate-300'
          }`}
        />
        {/* Crisp Bottom Accent Rail */}
        <div className="absolute inset-x-0 bottom-0 h-1 bg-slate-200 flex justify-end">
          <div className="h-full w-10 bg-[#FACC15]" />
          <div className="h-full w-24 sm:w-36 bg-[#111827]" />
        </div>
      </div>

      {/* Center Seam Flash Sweep right before shutters part */}
      {isComplete && (
        <div
          aria-hidden="true"
          className="animate-endfield-seam-flash pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 z-30 h-[3px] flex items-center justify-center"
        >
          <div className="h-full w-full bg-gradient-to-r from-transparent via-[#2563EB] to-transparent" />
          <div className="absolute h-[5px] w-36 bg-[#FACC15] shadow-[0_0_18px_rgba(37,99,235,0.45)]" />
        </div>
      )}

      {/* Precision Optical Corner Registration Marks & Hairline Axes */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 z-10 transition-opacity duration-250 ${
          isRevealing ? 'opacity-0' : 'opacity-100'
        }`}
      >
        {/* Horizontal & Vertical Hairline Cross Guides */}
        <div className="animate-endfield-axis-x absolute inset-x-10 sm:inset-x-16 top-1/2 h-px bg-slate-900/[0.06] origin-center" />
        <div className="animate-endfield-axis-y absolute inset-y-10 sm:inset-y-14 left-1/2 w-px bg-slate-900/[0.06] origin-center" />

        {/* Four Calibrated Corner Brackets */}
        <div className="absolute top-4 left-4 sm:top-7 sm:left-8 lg:top-10 lg:left-12 flex items-center gap-2.5 sm:gap-3">
          <span className="h-3.5 w-3.5 sm:h-4 sm:w-4 lg:h-5 lg:w-5 border-t-2 border-l-2 border-[#111827]" />
          <span className="font-mono-tech text-[10px] sm:text-xs lg:text-sm tracking-[0.18em] text-slate-500">
            ANVA WORLD
          </span>
        </div>

        <div className="absolute top-4 right-4 sm:top-7 sm:right-8 lg:top-10 lg:right-12 flex items-center gap-2.5 sm:gap-3">
          <span className="hidden sm:inline font-mono-tech text-xs lg:text-sm tracking-[0.16em] text-slate-400">
            5000 × 5000
          </span>
          <span className="h-3.5 w-3.5 sm:h-4 sm:w-4 lg:h-5 lg:w-5 border-t-2 border-r-2 border-[#2563EB]" />
        </div>

        <div className="absolute bottom-4 left-4 sm:bottom-7 sm:left-8 lg:bottom-10 lg:left-12 flex items-center gap-2 sm:gap-2.5">
          <span className="h-3.5 w-3.5 sm:h-4 sm:w-4 lg:h-5 lg:w-5 border-b-2 border-l-2 border-[#2563EB]" />
          <span className="h-1.5 w-7 sm:w-10 bg-slate-300" />
          <span className="h-1.5 w-3 sm:w-4 bg-[#2563EB]" />
        </div>

        <div className="absolute bottom-4 right-4 sm:bottom-7 sm:right-8 lg:bottom-10 lg:right-12 flex items-center gap-2.5 sm:gap-3">
          <span className="font-mono-tech text-[10px] sm:text-xs lg:text-sm text-slate-400">
            © Anva World
          </span>
          <span className="h-3.5 w-3.5 sm:h-4 sm:w-4 lg:h-5 lg:w-5 border-b-2 border-r-2 border-[#111827]" />
        </div>
      </div>

      {/* Centered Endfield × Anva World Loader Stage */}
      <div
        className={`relative z-20 h-full w-full flex flex-col items-center justify-center px-5 sm:px-10 md:px-12 lg:px-16 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isRevealing
            ? 'opacity-0 scale-[1.03]'
            : isComplete
            ? 'opacity-95 scale-[0.99]'
            : 'opacity-100 scale-100'
        }`}
      >
        <div className="animate-endfield-emblem-in w-full max-w-md sm:max-w-xl md:max-w-2xl lg:max-w-3xl xl:max-w-4xl flex flex-col items-center">
          {/* Geometric Emblem Lockup with Precision Diamond Reticle & Transparent Floating Logo */}
          <div className="relative flex items-center justify-center px-8 py-5 sm:px-14 sm:py-7 md:px-20 md:py-9 lg:px-24 lg:py-10">
            {/* Outer Precision Calibration Corners around Logo */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-0 h-3.5 w-3.5 sm:h-4 sm:w-4 md:h-5 md:w-5 border-t-2 border-l-2 border-[#111827]"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 right-0 h-3.5 w-3.5 sm:h-4 sm:w-4 md:h-5 md:w-5 border-t-2 border-r-2 border-[#2563EB]"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 h-3.5 w-3.5 sm:h-4 sm:w-4 md:h-5 md:w-5 border-b-2 border-l-2 border-[#2563EB]"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 right-0 h-3.5 w-3.5 sm:h-4 sm:w-4 md:h-5 md:w-5 border-b-2 border-r-2 border-[#111827]"
            />

            <div className="relative z-10">
              <AnvaLogo
                imgClassName="h-28 sm:h-36 md:h-44 lg:h-52 xl:h-56 drop-shadow-[0_8px_22px_rgba(37,99,235,0.14)]"
              />
            </div>
          </div>

          {/* Warm Human Welcome Line OR Room Switch Headline */}
          {isRoomSwitch ? (
            <p
              data-testid="room-switch-headline"
              className="mt-3 sm:mt-4 text-center font-display text-sm sm:text-base md:text-lg lg:text-xl font-medium text-slate-600"
            >
              {t(
                'Đang đổi khu vực, vui lòng chờ một lát',
                'Switching area, please wait a moment'
              )}
              {targetRoomId ? (
                <span className="ml-2 font-mono-tech font-bold text-[#2563EB]">
                  {targetRoomId}
                </span>
              ) : null}
            </p>
          ) : (
            trimmedName && (
              <p className="mt-3 sm:mt-4 text-center font-display text-sm sm:text-base md:text-lg lg:text-xl font-medium text-slate-600">
                {t(
                  `Chào mừng ${trimmedName} bước vào Anva World`,
                  `Welcome ${trimmedName} to Anva World`
                )}
              </p>
            )
          )}

          {/* Endfield-Style Full-Precision Horizontal Loading Block */}
          <div className="mt-8 sm:mt-11 md:mt-12 lg:mt-14 w-full max-w-sm sm:max-w-lg md:max-w-2xl lg:max-w-3xl">
            {/* Top Row: Clean Status Text + Oversized Tabular Percentage */}
            <div className="flex items-end justify-between gap-4 mb-3 sm:mb-4">
              <div className="min-w-0 flex flex-col gap-1 sm:gap-1.5">
                <div className="flex items-center gap-2 sm:gap-2.5">
                  <span
                    aria-hidden="true"
                    className="inline-block h-2 w-2 sm:h-2.5 sm:w-2.5 rotate-45 bg-[#2563EB] shrink-0"
                  />
                  <span className="font-display text-xs sm:text-sm md:text-base lg:text-lg font-semibold text-[#111827] truncate">
                    {resolvedStatus}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[11px] sm:text-xs md:text-sm text-slate-400">
                  <span>{t('Đồng bộ không gian vẽ', 'Syncing collaborative canvas')}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tech tabular-nums">
                    {isComplete ? t('Hoàn tất', 'Complete') : `${formattedPct}/100`}
                  </span>
                </div>
              </div>

              <div className="shrink-0 flex items-baseline gap-0.5 sm:gap-1 leading-none">
                <span
                  data-testid="world-load-percent"
                  className="font-numeric text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-bold text-[#111827] tabular-nums tracking-tight"
                >
                  {formattedPct}
                </span>
                <span className="font-numeric text-base sm:text-xl md:text-2xl lg:text-3xl font-bold text-[#2563EB]">
                  %
                </span>
              </div>
            </div>

            {/* Precision Rail with Leading Beam & Diamond Cursor */}
            <div
              role="progressbar"
              aria-label={t('Tiến độ vào thế giới Anva World', 'Anva World loading progress')}
              aria-valuenow={displayProgress}
              aria-valuemin={0}
              aria-valuemax={100}
              className="relative h-2.5 sm:h-3 md:h-3.5 lg:h-4 w-full bg-slate-200/90 border border-slate-300/80 overflow-hidden"
            >
              {/* Active Progress Fill */}
              <div
                className="relative h-full will-change-transform origin-left transition-transform duration-100 ease-out"
                style={{
                  transform: `scaleX(${Math.max(0.01, displayProgress / 100)})`,
                  background:
                    'linear-gradient(90deg, #111827 0%, #1E3A8A 42%, #2563EB 84%, #38BDF8 100%)',
                }}
              >
                {!isComplete && (
                  <div
                    aria-hidden="true"
                    className="animate-endfield-scan-beam absolute inset-y-0 w-24 sm:w-32 bg-gradient-to-r from-transparent via-white/55 to-transparent"
                  />
                )}
              </div>
            </div>

            {/* Ruler Calibration Ticks */}
            <div className="relative mt-2.5 sm:mt-3 pt-1">
              <div className="flex items-center justify-between" aria-hidden="true">
                {SCALE_TICKS.map((tick) => {
                  const passed = displayProgress >= tick;
                  const major = tick % 50 === 0;
                  return (
                    <div key={tick} className="flex flex-col items-center gap-1 sm:gap-1.5">
                      <span
                        className={`w-px transition-colors duration-150 ${
                          major ? 'h-2.5 sm:h-3 lg:h-3.5' : 'h-1.5 sm:h-2'
                        } ${passed ? 'bg-[#2563EB]' : 'bg-slate-300'}`}
                      />
                      {major && (
                        <span
                          className={`font-mono-tech text-[10px] sm:text-xs lg:text-sm tabular-nums transition-colors duration-150 ${
                            passed ? 'text-[#111827] font-semibold' : 'text-slate-400'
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

            {/* Kinetic Endfield-Style White & Gray Diagonal Stripe Foot Strip */}
            <div className="mt-5 sm:mt-6 lg:mt-7 flex items-center justify-between gap-4 border-t border-slate-200 pt-3.5 sm:pt-4">
              <div className="relative h-2.5 w-32 sm:h-3 sm:w-40 md:h-3.5 md:w-52 lg:h-4 lg:w-64 overflow-hidden border border-slate-300/90 bg-white">
                <div
                  aria-hidden="true"
                  className="animate-endfield-stripe-slide anva-endfield-hatch absolute inset-y-0 -left-6 right-0 w-[calc(100%+48px)]"
                />
              </div>

              <div className="flex items-center gap-2 text-[11px] sm:text-xs md:text-sm font-mono-tech text-slate-400">
                <span className="h-1.5 w-1.5 sm:h-2 sm:w-2 bg-[#2563EB]" aria-hidden="true" />
                <span>{t('Anva Studio', 'Anva Studio')}</span>
                <span aria-hidden="true">/</span>
                <span className="hidden sm:inline">
                  {t('Không gian trực tuyến', 'Live Workspace')}
                </span>
                <span className="sm:hidden">Live</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
