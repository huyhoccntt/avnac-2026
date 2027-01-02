import React from 'react';
import { RIFT_PORTAL_X, RIFT_PORTAL_Y } from '../types/rift';
import { useLanguage } from '../i18n/LanguageContext';

interface SpatialRiftPortalProps {
  /** 0 (far / cloaked) .. 1 (right next to the rift) */
  proximity: number;
  dialogOpen: boolean;
  onToggleDialog: () => void;
  onConfirmEnter: () => void;
  onDecline: () => void;
}

/**
 * Secret Spatial Rift ("Khe nứt không gian") embedded vertically along the right border
 * at ~5/6 down the 5000×5000 Public map (x=4948, y=4168; width=104 -> right edge flush on x=5000,
 * sitting directly ON TOP OF the right border line with 0px protruding outside).
 *
 * Stealth mechanics:
 * - Invisible by default when far away, except for a periodic GPU glitch-fade discovery hint
 *   (briefly flickers in with Endfield chromatic glitch slices and fades out).
 * - Smoothly materializes into glowing Endfield crimson-red when a player approaches and
 *   opens a crisp Anva World confirmation dialog cleanly inside the map to the left.
 */
export const SpatialRiftPortal: React.FC<SpatialRiftPortalProps> = ({
  proximity,
  dialogOpen,
  onToggleDialog,
  onConfirmEnter,
  onDecline,
}) => {
  const { t } = useLanguage();
  const clampedProx = Math.max(0, Math.min(1, proximity));
  const isRevealed = dialogOpen || clampedProx > 0.08;
  const revealOpacity = dialogOpen ? 1 : Math.min(1, 0.24 + clampedProx * 0.92);

  return (
    <div
      data-rift-portal="true"
      data-testid="spatial-rift-wrapper"
      data-rift-proximity={clampedProx.toFixed(2)}
      data-rift-revealed={isRevealed ? 'true' : 'false'}
      className={`absolute select-none ${isRevealed ? 'pointer-events-auto' : 'pointer-events-none'}`}
      style={{
        left: RIFT_PORTAL_X,
        top: RIFT_PORTAL_Y,
        transform: 'translate(-50%, -50%)',
        zIndex: 5250,
      }}
      onPointerDown={(e) => {
        if (isRevealed) e.stopPropagation();
      }}
      onClick={(e) => {
        if (isRevealed) e.stopPropagation();
      }}
    >
      {/* Ambient Endfield Crimson Floor Aura — contained strictly inside right border, only visible when near */}
      {isRevealed && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 rounded-l-full transition-opacity duration-300"
          style={{
            width: `${118 + clampedProx * 86}px`,
            height: `${248 + clampedProx * 120}px`,
            opacity: revealOpacity,
            background: `radial-gradient(ellipse at 92% 50%, rgba(220, 38, 38, ${(0.28 + clampedProx * 0.44).toFixed(3)}) 0%, rgba(239, 68, 68, ${(0.12 + clampedProx * 0.2).toFixed(3)}) 44%, rgba(37, 99, 235, 0.06) 72%, transparent 100%)`,
            filter: 'blur(12px)',
          }}
        />
      )}

      {/* Vertical Rift Fracture along Right Border (104×244 anchored flush to x=5000) */}
      <button
        type="button"
        data-rift-portal="true"
        data-testid="spatial-rift-portal"
        tabIndex={isRevealed ? 0 : -1}
        aria-hidden={!isRevealed}
        onClick={(e) => {
          if (!isRevealed) return;
          e.stopPropagation();
          onToggleDialog();
        }}
        aria-label={t('Khe nứt không gian bí mật', 'Secret Spatial Rift')}
        className={`group relative block w-[104px] h-[244px] focus:outline-none transition-opacity duration-300 ${
          isRevealed ? 'cursor-pointer pointer-events-auto' : 'pointer-events-none anva-rift-stealth-hint'
        }`}
        style={isRevealed ? { opacity: revealOpacity } : undefined}
      >
        {/* Chromatic Glitch Echo Layer (flashes during periodic stealth hint) */}
        {!isRevealed && (
          <svg
            viewBox="0 0 104 244"
            fill="none"
            className="pointer-events-none absolute inset-0 w-full h-full anva-rift-glitch-echo"
            aria-hidden="true"
          >
            <path
              d="M100 10 L76 42 L88 68 L62 104 L82 136 L58 172 L86 202 L100 234 L102 184 L88 152 L101 116 L84 82 L101 48 Z"
              fill="rgba(56, 189, 248, 0.34)"
              stroke="#EF4444"
              strokeWidth="1.6"
              strokeDasharray="6 4"
            />
            <rect x="44" y="76" width="46" height="3" fill="#EF4444" opacity="0.82" />
            <rect x="52" y="156" width="42" height="2.5" fill="#38BDF8" opacity="0.82" />
          </svg>
        )}

        {/* Endfield Precision Telemetry Corner Brackets */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-2 left-3 h-3.5 w-3.5 border-t-2 border-l-2 transition-colors duration-200"
          style={{
            borderColor: '#EF4444',
            opacity: isRevealed ? 0.55 + clampedProx * 0.45 : 0.75,
          }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-2 right-0.5 h-3.5 w-3.5 border-t-2 border-r-2 transition-colors duration-200"
          style={{
            borderColor: '#FACC15',
            opacity: isRevealed ? 0.65 + clampedProx * 0.35 : 0.85,
          }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2 left-3 h-3.5 w-3.5 border-b-2 border-l-2 transition-colors duration-200"
          style={{
            borderColor: '#FACC15',
            opacity: isRevealed ? 0.55 + clampedProx * 0.45 : 0.65,
          }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2 right-0.5 h-3.5 w-3.5 border-b-2 border-r-2 transition-colors duration-200"
          style={{
            borderColor: '#EF4444',
            opacity: isRevealed ? 0.75 + clampedProx * 0.25 : 0.9,
          }}
        />

        {/* Vertical Dimensional Tear SVG — rips vertically right ON TOP OF the right border line inward */}
        <svg
          viewBox="0 0 104 244"
          fill="none"
          className="w-full h-full drop-shadow-[0_0_16px_rgba(220,38,38,0.5)] transition-transform duration-200 group-hover:scale-[1.03]"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="anva-rift-void" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#020617" />
              <stop offset="50%" stopColor="#09152E" />
              <stop offset="100%" stopColor="#1B0A14" />
            </linearGradient>
            <linearGradient id="anva-rift-edge" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="48%" stopColor="#DC2626" />
              <stop offset="100%" stopColor="#FACC15" />
            </linearGradient>
          </defs>

          {/* Outer Vertical Fracture Aura Silhouette hugging the right border */}
          <path
            d="M102 8 L82 36 L66 60 L78 90 L52 122 L76 154 L60 184 L82 212 L102 236 Z"
            fill="rgba(220, 38, 38, 0.28)"
          />

          {/* Vertical Border-Seam Breach Highlight sitting right ON TOP OF the x=5000 border line */}
          <path
            d="M101.5 14 L101.5 230"
            stroke="#EF4444"
            strokeWidth="5"
            strokeLinecap="square"
            opacity="0.94"
          />
          <path
            d="M101.5 34 L101.5 210"
            stroke="#FACC15"
            strokeWidth="1.8"
            strokeDasharray="8 5"
            opacity="0.95"
          />

          {/* Inner Vertical Starry Cosmic Rift Cavity tearing inward from right border */}
          <path
            d="M100 18 L86 46 L74 68 L84 96 L64 122 L82 149 L70 178 L88 202 L100 226 L98 188 L92 156 L99 122 L90 88 L98 54 Z"
            fill="url(#anva-rift-void)"
            stroke="url(#anva-rift-edge)"
            strokeWidth="2.8"
            strokeLinejoin="miter"
          />

          {/* Sharp Inner Vertical Glitch Crack Spine */}
          <path
            d="M95 30 L85 72 L91 112 L79 152 L89 188 L94 214"
            stroke="#FCA5A5"
            strokeWidth="1.5"
            strokeDasharray="6 4"
            opacity="0.92"
          />

          {/* Tiny Cosmic Stars Peeking Out Inside the Void */}
          <rect x="86" y="58" width="2.4" height="2.4" fill="#FFFFFF" opacity="0.92" />
          <rect x="82" y="96" width="2.2" height="2.2" fill="#38BDF8" opacity="0.95" />
          <rect x="74" y="124" width="2.6" height="2.6" fill="#FACC15" opacity="0.95" />
          <rect x="84" y="154" width="2.2" height="2.2" fill="#FFFFFF" opacity="0.88" />
          <rect x="88" y="186" width="2" height="2" fill="#FCA5A5" opacity="0.9" />

          {/* Floating Endfield Geometric Reality Shards inward to the left */}
          <polygon points="40,78 48,73 51,81 43,85" fill="#EF4444" opacity="0.85" />
          <polygon points="34,132 43,128 44,137 36,140" fill="#FACC15" opacity="0.85" />
          <polygon points="46,184 55,179 54,189 45,190" fill="#EF4444" opacity="0.8" />
          <rect
            x="54"
            y="42"
            width="6"
            height="6"
            transform="rotate(45 57 45)"
            fill="#60A5FA"
            opacity="0.85"
          />
        </svg>

        {/* Subtle Pulsing Endfield Signal Diamond Indicator */}
        <div
          className={`pointer-events-none absolute -top-2.5 right-3 flex items-center justify-center transition-all duration-200 ${
            isRevealed ? 'scale-110 opacity-100' : 'scale-95 opacity-85'
          }`}
        >
          <span className="h-3.5 w-3.5 rotate-45 border-2 border-[#DC2626] flex items-center justify-center bg-white">
            <span className="h-1.5 w-1.5 animate-pulse bg-[#DC2626]" />
          </span>
        </div>
      </button>

      {/* Anchored Tactical Confirmation Dialog — opens cleanly to the LEFT inside the 5000×5000 map */}
      {dialogOpen && (
        <div
          data-rift-portal="true"
          data-testid="spatial-rift-dialog"
          role="dialog"
          aria-modal="false"
          className="absolute right-[114px] top-1/2 -translate-y-1/2 w-[272px] bg-white/95 backdrop-blur-sm border border-[#111827] shadow-2xl overflow-hidden"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Crisp Anva World × Endfield Corner Ticks */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-2 left-2 h-2 w-2 border-t border-l border-[#2563EB]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-2 right-2 h-2 w-2 border-b border-r border-[#DC2626]"
          />

          {/* Signature Anva World Top Accent Rail */}
          <div className="h-1.5 w-full bg-[#111827] flex">
            <div className="w-16 bg-[#2563EB]" />
            <div className="w-10 bg-[#DC2626]" />
            <div className="w-5 bg-[#FACC15]" />
          </div>

          <div className="px-4 py-4 flex flex-col items-center text-center space-y-3">
            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 border border-slate-200 bg-slate-50">
              <span
                aria-hidden="true"
                className="h-2 w-2 rotate-45 bg-[#DC2626] shrink-0"
              />
              <span className="font-mono-tech text-[9.5px] font-bold tracking-[0.2em] text-slate-500 uppercase">
                ANVA // RIFT SECTOR
              </span>
            </div>

            <div className="space-y-1">
              <p className="font-display text-[13px] font-extrabold text-[#111827] leading-snug">
                {t('Phát hiện Khe nứt không gian.', 'Spatial Rift detected.')}
              </p>
              <p className="text-xs font-medium text-slate-600 leading-snug">
                {t('Tiến hành thăm dò ngay?', 'Proceed with exploration now?')}
              </p>
            </div>

            <div className="w-full grid grid-cols-2 gap-2 pt-1 border-t border-slate-200/80">
              <button
                type="button"
                data-testid="rift-confirm-enter-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onConfirmEnter();
                }}
                className="h-8.5 px-3 bg-[#2563EB] hover:bg-[#1D4ED8] border border-[#1D4ED8] text-white text-xs font-display font-bold tracking-wide transition-colors cursor-pointer"
              >
                {t('Đồng ý', 'Accept')}
              </button>
              <button
                type="button"
                data-testid="rift-cancel-enter-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onDecline();
                }}
                className="h-8.5 px-3 bg-white hover:bg-slate-50 border border-slate-300 hover:border-[#111827] text-[#111827] text-xs font-display font-semibold tracking-wide transition-colors cursor-pointer"
              >
                {t('Từ chối', 'Decline')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
