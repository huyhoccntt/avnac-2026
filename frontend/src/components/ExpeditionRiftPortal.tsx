import React from 'react';
import { EXPEDITION_RIFT_PORTAL_X, EXPEDITION_RIFT_PORTAL_Y } from '../types/rift';

interface ExpeditionRiftPortalProps {
  /** 0 (far / cloaked) .. 1 (right next to the rift) */
  proximity: number;
  dialogOpen: boolean;
  onToggleDialog: () => void;
  onCloseDialog: () => void;
}

/**
 * Secret Spatial Rift for RIFT Expedition Protocol embedded horizontally along the bottom border
 * at ~5/6 across the 5000×5000 Public map (x=4168, y=4948; height=104 -> bottom edge flush on y=5000,
 * sitting directly ON TOP OF the bottom border line with 0px protruding outside).
 *
 * Stealth mechanics match SpatialRiftPortal (`rift-arena`):
 * - Invisible when far away except for a periodic GPU glitch-fade discovery hint.
 * - Materializes into glowing Endfield crimson-red as a player approaches.
 * - Clicking opens the standby dispatch notice cleanly above the bottom border.
 */
export const ExpeditionRiftPortal: React.FC<ExpeditionRiftPortalProps> = ({
  proximity,
  dialogOpen,
  onToggleDialog,
  onCloseDialog,
}) => {
  const clampedProx = Math.max(0, Math.min(1, proximity));
  const isRevealed = dialogOpen || clampedProx > 0.08;
  const revealOpacity = dialogOpen ? 1 : Math.min(1, 0.24 + clampedProx * 0.92);

  return (
    <div
      data-rift-portal="true"
      data-testid="expedition-rift-wrapper"
      data-rift-proximity={clampedProx.toFixed(2)}
      data-rift-revealed={isRevealed ? 'true' : 'false'}
      className={`absolute select-none ${isRevealed ? 'pointer-events-auto' : 'pointer-events-none'}`}
      style={{
        left: EXPEDITION_RIFT_PORTAL_X,
        top: EXPEDITION_RIFT_PORTAL_Y,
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
      {/* Ambient Endfield Crimson Floor Aura — contained strictly inside bottom border */}
      {isRevealed && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 rounded-t-full transition-opacity duration-300"
          style={{
            width: `${248 + clampedProx * 120}px`,
            height: `${118 + clampedProx * 86}px`,
            opacity: revealOpacity,
            background: `radial-gradient(ellipse at 50% 92%, rgba(220, 38, 38, ${(0.28 + clampedProx * 0.44).toFixed(3)}) 0%, rgba(239, 68, 68, ${(0.12 + clampedProx * 0.2).toFixed(3)}) 44%, rgba(37, 99, 235, 0.06) 72%, transparent 100%)`,
            filter: 'blur(12px)',
          }}
        />
      )}

      {/* Horizontal Rift Fracture along Bottom Border (244×104 anchored flush to y=5000) */}
      <button
        type="button"
        data-rift-portal="true"
        data-testid="expedition-rift-portal"
        tabIndex={isRevealed ? 0 : -1}
        aria-hidden={!isRevealed}
        onClick={(e) => {
          if (!isRevealed) return;
          e.stopPropagation();
          onToggleDialog();
        }}
        aria-label="Khe nứt RIFT Expedition Protocol"
        className={`group relative block w-[244px] h-[104px] focus:outline-none transition-opacity duration-300 ${
          isRevealed ? 'cursor-pointer pointer-events-auto' : 'pointer-events-none anva-rift-stealth-hint'
        }`}
        style={isRevealed ? { opacity: revealOpacity } : undefined}
      >
        {/* Chromatic Glitch Echo Layer (flashes during periodic stealth hint) */}
        {!isRevealed && (
          <svg
            viewBox="0 0 244 104"
            fill="none"
            className="pointer-events-none absolute inset-0 w-full h-full anva-rift-glitch-echo"
            aria-hidden="true"
          >
            <path
              d="M10 100 L42 76 L68 88 L104 62 L136 82 L172 58 L202 86 L234 100 L184 102 L152 88 L116 101 L82 84 L48 101 Z"
              fill="rgba(56, 189, 248, 0.34)"
              stroke="#EF4444"
              strokeWidth="1.6"
              strokeDasharray="6 4"
            />
            <rect x="76" y="44" width="3" height="46" fill="#EF4444" opacity="0.82" />
            <rect x="156" y="52" width="2.5" height="42" fill="#38BDF8" opacity="0.82" />
          </svg>
        )}

        {/* Endfield Precision Telemetry Corner Brackets */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-3 left-2 h-3.5 w-3.5 border-t-2 border-l-2 transition-colors duration-200"
          style={{
            borderColor: '#EF4444',
            opacity: isRevealed ? 0.55 + clampedProx * 0.45 : 0.75,
          }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-3 right-2 h-3.5 w-3.5 border-t-2 border-r-2 transition-colors duration-200"
          style={{
            borderColor: '#FACC15',
            opacity: isRevealed ? 0.65 + clampedProx * 0.35 : 0.85,
          }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0.5 left-2 h-3.5 w-3.5 border-b-2 border-l-2 transition-colors duration-200"
          style={{
            borderColor: '#FACC15',
            opacity: isRevealed ? 0.55 + clampedProx * 0.45 : 0.65,
          }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0.5 right-2 h-3.5 w-3.5 border-b-2 border-r-2 transition-colors duration-200"
          style={{
            borderColor: '#EF4444',
            opacity: isRevealed ? 0.75 + clampedProx * 0.25 : 0.9,
          }}
        />

        {/* Horizontal Dimensional Tear SVG — flush ON TOP OF the y=5000 border line upward */}
        <svg
          viewBox="0 0 244 104"
          fill="none"
          className="w-full h-full drop-shadow-[0_0_16px_rgba(220,38,38,0.5)] transition-transform duration-200 group-hover:scale-[1.03]"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="anva-exp-rift-void" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#020617" />
              <stop offset="50%" stopColor="#09152E" />
              <stop offset="100%" stopColor="#1B0A14" />
            </linearGradient>
            <linearGradient id="anva-exp-rift-edge" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="48%" stopColor="#DC2626" />
              <stop offset="100%" stopColor="#FACC15" />
            </linearGradient>
          </defs>

          {/* Outer Horizontal Fracture Aura Silhouette hugging the bottom border */}
          <path
            d="M8 102 L36 82 L60 66 L90 78 L122 52 L154 76 L184 60 L212 82 L236 102 Z"
            fill="rgba(220, 38, 38, 0.28)"
          />

          {/* Horizontal Border-Seam Breach Highlight sitting right ON TOP OF y=5000 */}
          <path
            d="M14 101.5 L230 101.5"
            stroke="#EF4444"
            strokeWidth="5"
            strokeLinecap="square"
            opacity="0.94"
          />
          <path
            d="M34 101.5 L210 101.5"
            stroke="#FACC15"
            strokeWidth="1.8"
            strokeDasharray="8 5"
            opacity="0.95"
          />

          {/* Inner Horizontal Starry Cosmic Rift Cavity tearing upward from bottom border */}
          <path
            d="M18 100 L46 86 L68 74 L96 84 L122 64 L149 82 L178 70 L202 88 L226 100 L188 98 L156 92 L122 99 L88 90 L54 98 Z"
            fill="url(#anva-exp-rift-void)"
            stroke="url(#anva-exp-rift-edge)"
            strokeWidth="2.8"
            strokeLinejoin="miter"
          />

          {/* Sharp Inner Horizontal Glitch Crack Spine */}
          <path
            d="M30 95 L72 85 L112 91 L152 79 L188 89 L214 94"
            stroke="#FCA5A5"
            strokeWidth="1.5"
            strokeDasharray="6 4"
            opacity="0.92"
          />

          {/* Tiny Cosmic Stars Peeking Out Inside the Void */}
          <rect x="58" y="86" width="2.4" height="2.4" fill="#FFFFFF" opacity="0.92" />
          <rect x="96" y="82" width="2.2" height="2.2" fill="#38BDF8" opacity="0.95" />
          <rect x="124" y="74" width="2.6" height="2.6" fill="#FACC15" opacity="0.95" />
          <rect x="154" y="84" width="2.2" height="2.2" fill="#FFFFFF" opacity="0.88" />
          <rect x="186" y="88" width="2" height="2" fill="#FCA5A5" opacity="0.9" />

          {/* Floating Endfield Geometric Reality Shards upward into the map */}
          <polygon points="78,40 73,48 81,51 85,43" fill="#EF4444" opacity="0.85" />
          <polygon points="132,34 128,43 137,44 140,36" fill="#FACC15" opacity="0.85" />
          <polygon points="184,46 179,55 189,54 190,45" fill="#EF4444" opacity="0.8" />
          <rect
            x="42"
            y="54"
            width="6"
            height="6"
            transform="rotate(45 45 57)"
            fill="#60A5FA"
            opacity="0.85"
          />
        </svg>

        {/* Subtle Pulsing Endfield Signal Diamond Indicator */}
        <div
          className={`pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 flex items-center justify-center transition-all duration-200 ${
            isRevealed ? 'scale-110 opacity-100' : 'scale-95 opacity-85'
          }`}
        >
          <span className="h-3.5 w-3.5 rotate-45 border-2 border-[#DC2626] flex items-center justify-center bg-white">
            <span className="h-1.5 w-1.5 animate-pulse bg-[#DC2626]" />
          </span>
        </div>
      </button>

      {/* Anchored Tactical Standby Notice Dialog — opens cleanly ABOVE the bottom border inside the map */}
      {dialogOpen && (
        <div
          data-rift-portal="true"
          data-testid="expedition-rift-dialog"
          role="dialog"
          aria-modal="false"
          className="absolute bottom-[114px] left-1/2 -translate-x-1/2 w-[292px] bg-white/95 backdrop-blur-sm border border-[#111827] shadow-2xl overflow-hidden"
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
              <span className="font-mono-tech text-[9.5px] font-bold tracking-[0.16em] text-slate-500 uppercase">
                ANVA // RIFT EXPEDITION PROTOCOL
              </span>
            </div>

            <p className="font-display text-[13px] font-bold text-[#111827] leading-relaxed">
              Phát hiện Khe nứt, Đội Thăm dò của ANVA đang được cử đến, vui lòng đợi.
            </p>

            <div className="w-full pt-1 border-t border-slate-200/80">
              <button
                type="button"
                data-testid="expedition-rift-close-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseDialog();
                }}
                className="w-full h-8.5 px-3 bg-white hover:bg-slate-50 border border-slate-300 hover:border-[#111827] text-[#111827] text-xs font-display font-semibold tracking-wide transition-colors cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
