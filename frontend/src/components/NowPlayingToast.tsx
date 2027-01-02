import React, { useEffect, useRef, useState } from 'react';
import { Disc3 } from 'lucide-react';

export interface NowPlayingInfo {
  trackKey: string;
  title: string;
  artist: string;
  sourceLabel?: string;
}

interface NowPlayingToastProps {
  track: NowPlayingInfo | null;
  durationMs?: number;
}

type ToastPhase = 'hidden' | 'entering' | 'visible' | 'exiting';

export const NowPlayingToast: React.FC<NowPlayingToastProps> = ({
  track,
  durationMs = 10_000,
}) => {
  const [renderedTrack, setRenderedTrack] = useState<NowPlayingInfo | null>(null);
  const [phase, setPhase] = useState<ToastPhase>('hidden');
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];

    if (!track) {
      setPhase('exiting');
      const unmountTimer = window.setTimeout(() => {
        setRenderedTrack(null);
        setPhase('hidden');
      }, 420);
      timersRef.current.push(unmountTimer);
      return;
    }

    setRenderedTrack(track);
    setPhase('entering');

    let rafId = 0;
    rafId = window.requestAnimationFrame(() => {
      setPhase('visible');
    });

    const exitTimer = window.setTimeout(() => {
      setPhase('exiting');
      const unmountTimer = window.setTimeout(() => {
        setRenderedTrack(null);
        setPhase('hidden');
      }, 480);
      timersRef.current.push(unmountTimer);
    }, durationMs);

    timersRef.current.push(exitTimer);

    return () => {
      window.cancelAnimationFrame(rafId);
      for (const id of timersRef.current) window.clearTimeout(id);
      timersRef.current = [];
    };
  }, [track?.trackKey, durationMs]);

  if (!renderedTrack || phase === 'hidden') return null;

  const isVisible = phase === 'visible';
  const motionClass =
    phase === 'entering'
      ? 'translate-y-4 opacity-0'
      : isVisible
      ? 'translate-y-0 opacity-100'
      : 'translate-y-5 opacity-0';

  return (
    <div
      data-testid="now-playing-toast"
      role="status"
      aria-live="polite"
      className={`fixed bottom-4 left-4 z-[9350] pointer-events-none max-w-[min(320px,calc(100vw-32px))] transition-all duration-[420ms] ${
        isVisible ? 'ease-out' : 'ease-in'
      } ${motionClass}`}
    >
      <div className="bg-white/95 backdrop-blur-md border border-slate-200 shadow-[0_14px_34px_rgba(15,23,42,0.16)] overflow-hidden">
        <div className="flex items-center gap-3 px-3 py-2.5">
          {/* Spotify-inspired dark vinyl / equalizer emblem */}
          <div className="relative h-10 w-10 bg-[#111827] border border-slate-800 flex items-center justify-center shrink-0 overflow-hidden">
            <Disc3 className="h-5 w-5 text-white/30 animate-spin" style={{ animationDuration: '5s' }} />
            <div className="absolute bottom-1.5 flex items-end gap-[2px] h-3.5">
              <span className="w-[2px] h-full bg-[#1DB954] animate-endfield-eq-a" style={{ transformOrigin: 'bottom' }} />
              <span className="w-[2px] h-full bg-[#2563EB] animate-endfield-eq-b" style={{ transformOrigin: 'bottom' }} />
              <span className="w-[2px] h-full bg-[#1DB954] animate-endfield-eq-c" style={{ transformOrigin: 'bottom' }} />
            </div>
          </div>

          {/* Track Details */}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 mb-0.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#1DB954] animate-pulse shrink-0" />
              <span className="font-mono-tech text-[9.5px] font-bold tracking-[0.16em] text-[#1D4ED8] uppercase whitespace-nowrap">
                NOW PLAYING
              </span>
              {renderedTrack.sourceLabel && (
                <span className="px-1 py-[1px] bg-[#EFF6FF] border border-[#BFDBFE] font-mono-tech text-[8.5px] font-bold text-[#1D4ED8] uppercase shrink-0">
                  {renderedTrack.sourceLabel}
                </span>
              )}
            </div>
            <div className="font-display text-xs font-bold text-[#111827] truncate leading-tight">
              {renderedTrack.title}
            </div>
            <div className="text-[11px] text-slate-500 truncate leading-tight mt-0.5">
              {renderedTrack.artist}
            </div>
          </div>
        </div>

        {/* Hairline countdown bar matching toast display duration */}
        <div className="h-[2px] w-full bg-slate-100 overflow-hidden">
          <div
            key={renderedTrack.trackKey}
            className="h-full w-full bg-gradient-to-r from-[#2563EB] to-[#1DB954] origin-left"
            style={{
              animation: `now-playing-progress ${durationMs}ms linear forwards`,
            }}
          />
        </div>
      </div>
    </div>
  );
};
