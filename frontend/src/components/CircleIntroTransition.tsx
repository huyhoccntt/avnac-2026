import React, { useEffect, useState } from 'react';
import { assetUrl } from '../utils/assetUrl';
import { AnvaLogo } from './AnvaLogo';

interface CircleIntroTransitionProps {
  onComplete: () => void;
}

const CIRCLE_SOLID_SRC = assetUrl('/assets/aistudio/Circle_B_a0889f2c.png');
const CIRCLE_RING_RED_SRC = assetUrl('/assets/aistudio/Circle_A_1485c390.png');
const CIRCLE_RING_WHITE_SRC = assetUrl('/assets/aistudio/Circle_C_1c1539a5.png');

/**
 * Seamless 3-Beat Opener Transition right after the white fullscreen loader:
 * 1. White-wave contraction/pulse runs FIRST on the pure white stage around the frameless Anva logo (no white box!).
 * 2. Electric-blue circles (Circle_B & Circle_A) sweep outward OVER the logo so the logo cleanly vanishes beneath the blue wave.
 * 3. Blue & white rings expand off-screen to unveil the live whiteboard map & Stage 3 character selector.
 */
export const CircleIntroTransition: React.FC<CircleIntroTransitionProps> = ({ onComplete }) => {
  const [phase, setPhase] = useState<'white-lead' | 'blue-wipe' | 'reveal'>('white-lead');
  const [canSkip, setCanSkip] = useState(false);

  useEffect(() => {
    const tSkip = window.setTimeout(() => setCanSkip(true), 360);
    const t1 = window.setTimeout(() => setPhase('blue-wipe'), 360);
    const t2 = window.setTimeout(() => setPhase('reveal'), 1120);
    const t3 = window.setTimeout(onComplete, 1680);

    return () => {
      window.clearTimeout(tSkip);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [onComplete]);

  return (
    <div
      data-testid="circle-intro-overlay"
      data-intro-phase={phase}
      onClick={() => {
        if (canSkip) onComplete();
      }}
      role="presentation"
      className={`fixed inset-0 z-50 overflow-hidden flex items-center justify-center cursor-pointer select-none transition-opacity duration-400 ${
        phase === 'reveal' ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Exact SVG Color Matrix: turns crimson red (#CC3832) into Anva electric blue (#2563EB / #3B82F6) while keeping white #FFFFFF */}
      <svg width="0" height="0" className="absolute pointer-events-none" aria-hidden="true">
        <defs>
          <filter id="anva-red-to-blue" colorInterpolationFilters="sRGB">
            <feColorMatrix
              type="matrix"
              values="
                -0.13 1.13  0     0 0
                 0.29 0.71  0     0 0
                 1.20 0    -0.20  0 0
                 0    0     0     1 0
              "
            />
          </filter>
          <filter id="anva-red-to-sky" colorInterpolationFilters="sRGB">
            <feColorMatrix
              type="matrix"
              values="
                 0.06 0.94  0     0 0
                 0.46 0.54  0     0 0
                 1.18 0    -0.18  0 0
                 0    0     0     1 0
              "
            />
          </filter>
        </defs>
      </svg>

      {/* Pure White Seamless Backdrop matching Stage 1 SplashLoaderScreen (clears once blue wipe fills screen) */}
      <div
        className={`absolute inset-0 bg-white transition-opacity duration-300 ${
          phase === 'white-lead' ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Frameless Anva Logo sitting directly on white (NO white box!) — vanishes as blue circle sweeps over */}
      <div className="animate-opener-logo-vanish relative z-10 flex flex-col items-center pointer-events-none">
        <AnvaLogo size="lg" />
      </div>

      {/* Beat 1 (White Runs First): Crisp White/Ice Double-Ring Wave + Kinetic Shockwave */}
      <div
        aria-hidden="true"
        className="animate-ancav-shockwave pointer-events-none absolute z-20 h-[28vmax] w-[28vmax] rounded-full border-[4px] border-[#38BDF8]/80 shadow-[0_0_48px_rgba(37,99,235,0.45)]"
      />
      <div
        aria-hidden="true"
        className="animate-opener-white-wave pointer-events-none absolute z-20 w-[34vmax] h-[34vmax] rounded-full border-[14px] border-white shadow-[0_0_0_2px_rgba(226,232,240,0.85),inset_0_0_0_3px_rgba(37,99,235,0.14)] bg-white/70"
      />
      <img
        src={CIRCLE_RING_WHITE_SRC}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="animate-opener-white-ring pointer-events-none absolute z-20 w-[28vmax] h-[28vmax] max-w-none object-contain"
      />

      {/* Beat 2 (Blue Sweep Over Logo): Solid Electric-Blue Circle (Circle_B) rises above the logo and erases it */}
      <img
        src={CIRCLE_SOLID_SRC}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="animate-opener-blue-solid pointer-events-none absolute z-30 w-[38vmax] h-[38vmax] max-w-none object-contain"
        style={{ filter: 'url(#anva-red-to-blue)' }}
      />

      {/* Beat 2B: Vibrant Sky-Blue Double-Ring Circle (Circle_A) sweeping outward */}
      <img
        src={CIRCLE_RING_RED_SRC}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="animate-opener-blue-ring pointer-events-none absolute z-30 w-[32vmax] h-[32vmax] max-w-none object-contain"
        style={{ filter: 'url(#anva-red-to-sky)' }}
      />

      {/* Beat 3: Clean Trailing White Ring + Geometric Sparkles unveiling the map & character select layer */}
      <img
        src={CIRCLE_RING_WHITE_SRC}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="animate-opener-white-exit pointer-events-none absolute z-40 w-[26vmax] h-[26vmax] max-w-none object-contain"
      />

      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center">
        <svg
          width="380"
          height="380"
          viewBox="0 0 380 380"
          fill="none"
          className="animate-klee-sparks overflow-visible"
        >
          <path d="M58 84L65 102L83 109L65 116L58 134L51 116L33 109L51 102L58 84Z" fill="#FACC15" />
          <path d="M322 92L328 107L343 113L328 119L322 134L316 119L301 113L316 107L322 92Z" fill="#FFFFFF" />
          <path d="M296 286L302 300L316 306L302 312L296 326L290 312L276 306L290 300L296 286Z" fill="#93C5FD" />
          <path d="M84 268L89 280L101 285L89 290L84 302L79 290L67 285L79 280L84 268Z" fill="#FFFFFF" />
          <circle cx="136" cy="54" r="5.5" fill="#93C5FD" />
          <circle cx="256" cy="62" r="4.5" fill="#FACC15" />
          <circle cx="122" cy="320" r="5" fill="#FACC15" />
        </svg>
      </div>
    </div>
  );
};
