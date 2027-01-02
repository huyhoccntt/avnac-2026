import React, { useEffect, useState } from 'react';
import { Eye, Swords, Wine, X } from 'lucide-react';
import {
  FEMME_SOULE_REFLUX_SPRITES,
  PANDEMONIUM_PORTAL_X,
  PANDEMONIUM_PORTAL_Y,
  type RefluxEntryIntent,
  type RefluxLiveSummary,
} from '../game/drunkenRefluxTypes';
import { useLanguage } from '../i18n/LanguageContext';
import { getTransparentSpriteUrl } from '../utils/spriteCutout';
import { computeDepthZIndex } from '../utils/worldCollision';

export interface PandemoniumPortalProps {
  liveSummary?: RefluxLiveSummary | null;
  onEnter?: (intent: RefluxEntryIntent) => void;
}

/**
 * Visible 2.5D Gothic Neon "Pandemonium Bar · Reflux" archway portal on the main map.
 * Allows any player in the room to jump straight into:
 * - Solo (vs Femme Soule)
 * - 2v2 / 3v3 Team Battle Lobby
 * - Live Spectate mode (with pulsing LIVE badge when a match is active)
 */
export const PandemoniumPortal: React.FC<PandemoniumPortalProps> = React.memo(
  ({ liveSummary = null, onEnter }) => {
    const { t } = useLanguage();
    const [dialogOpen, setDialogOpen] = useState(false);
    const [femmeSprite, setFemmeSprite] = useState<string>(FEMME_SOULE_REFLUX_SPRITES.toast);

    useEffect(() => {
      let cancelled = false;
      void getTransparentSpriteUrl(FEMME_SOULE_REFLUX_SPRITES.toast).then((url) => {
        if (!cancelled) setFemmeSprite(url);
      });
      return () => {
        cancelled = true;
      };
    }, []);

    useEffect(() => {
      if (!dialogOpen) return;
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          setDialogOpen(false);
        }
      };
      window.addEventListener('keydown', onKey, true);
      return () => window.removeEventListener('keydown', onKey, true);
    }, [dialogOpen]);

    const isLive = Boolean(liveSummary && !liveSummary.ended);
    const depthZ = computeDepthZIndex(PANDEMONIUM_PORTAL_Y + 90);

    const handleLaunch = (intent: RefluxEntryIntent) => {
      setDialogOpen(false);
      onEnter?.(intent);
    };

    return (
      <div
        data-testid="pandemonium-portal-wrapper"
        data-board-interactive="true"
        className="absolute select-none pointer-events-auto flex flex-col items-center"
        style={{
          left: PANDEMONIUM_PORTAL_X,
          top: PANDEMONIUM_PORTAL_Y,
          transform: 'translate(-50%, -50%)',
          zIndex: depthZ,
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Floating Live Status Pill */}
        <div
          className={`mb-1.5 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-bold tracking-wider uppercase shadow-lg border backdrop-blur-sm transition-all ${
            isLive
              ? 'bg-[#2a080d]/95 border-rose-500 text-rose-100 animate-pulse'
              : 'bg-[#160a0b]/94 border-amber-500/60 text-amber-100'
          }`}
          data-testid="pandemonium-status-pill"
        >
          {isLive && liveSummary ? (
            <>
              <span className="h-2 w-2 rounded-full bg-rose-500 shadow-[0_0_8px_#F43F5E]" />
              <span>
                LIVE · {liveSummary.mode.toUpperCase()} · {liveSummary.playerCount}P ·{' '}
                {liveSummary.spectatorCount}👁
              </span>
            </>
          ) : (
            <>
              <span className="h-2 w-2 rotate-45 bg-amber-400" />
              <span>SOLO · 2v2 · 3v3 · SPECTATE</span>
            </>
          )}
        </div>

        {/* Clickable 2.5D Gothic Mahogany & Brass Archway */}
        <button
          type="button"
          data-testid="pandemonium-portal-btn"
          onClick={() => setDialogOpen((v) => !v)}
          className="group relative flex flex-col items-center cursor-pointer focus:outline-none"
          aria-label={t('Cổng Pandemonium Bar · Drunken Goddess Reflux', 'Pandemonium Bar · Drunken Goddess Reflux Portal')}
        >
          {/* Ambient floor glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-3 h-10 w-52 rounded-full blur-md transition-transform duration-300 group-hover:scale-110"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(217,119,6,0.52) 0%, rgba(159,18,57,0.38) 50%, transparent 78%)',
            }}
          />

          {/* Archway SVG + Femme Soule Cameo */}
          <div className="relative h-[182px] w-[190px] transition-transform duration-200 group-hover:scale-[1.04]">
            <svg
              viewBox="0 0 190 182"
              fill="none"
              className="h-full w-full drop-shadow-[0_12px_24px_rgba(120,25,20,0.55)]"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="pand-arch-stone" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#2A120F" />
                  <stop offset="50%" stopColor="#120708" />
                  <stop offset="100%" stopColor="#240A0E" />
                </linearGradient>
                <radialGradient id="pand-vortex" cx="50%" cy="55%" r="55%">
                  <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.88" />
                  <stop offset="40%" stopColor="#9F1239" stopOpacity="0.9" />
                  <stop offset="76%" stopColor="#26090E" stopOpacity="0.97" />
                  <stop offset="100%" stopColor="#090406" stopOpacity="1" />
                </radialGradient>
                <linearGradient id="pand-neon-rim" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#FDE68A" />
                  <stop offset="45%" stopColor="#D97706" />
                  <stop offset="100%" stopColor="#BE123C" />
                </linearGradient>
              </defs>

              {/* Base mahogany & brass plinth */}
              <polygon points="8,176 182,176 172,160 18,160" fill="#230E0C" stroke="#D97706" strokeWidth="1.5" />
              <rect x="26" y="164" width="138" height="4" fill="#F59E0B" opacity="0.65" />

              {/* Gothic archway outer pillars */}
              <path
                d="M22 162 L22 86 C22 36 56 12 95 12 C134 12 168 36 168 86 L168 162 Z"
                fill="url(#pand-arch-stone)"
                stroke="url(#pand-neon-rim)"
                strokeWidth="3.5"
              />
              {/* Side gothic spires */}
              <polygon points="18,62 6,34 30,48" fill="#260D0D" stroke="#D97706" strokeWidth="1.5" />
              <polygon points="172,62 184,34 160,48" fill="#260D0D" stroke="#BE123C" strokeWidth="1.5" />

              {/* Inner portal glow */}
              <path
                d="M40 160 L40 90 C40 50 64 30 95 30 C126 30 150 50 150 90 L150 160 Z"
                fill="url(#pand-vortex)"
                stroke="#FDE68A"
                strokeWidth="1.5"
                strokeDasharray="6 4"
              />

              {/* Swirling candle-lit rings */}
              <ellipse cx="95" cy="98" rx="42" ry="48" stroke="#F59E0B" strokeWidth="1.2" opacity="0.55" />
              <ellipse cx="95" cy="98" rx="28" ry="34" stroke="#FB7185" strokeWidth="1.4" strokeDasharray="5 5" opacity="0.7" />
              <circle cx="62" cy="70" r="2.2" fill="#FDE68A" opacity="0.9" />
              <circle cx="128" cy="84" r="2" fill="#FCD34D" opacity="0.9" />
              <circle cx="72" cy="128" r="1.8" fill="#FDA4AF" opacity="0.9" />

              {/* Top antique brass marquee plaque */}
              <rect
                x="14"
                y="14"
                width="162"
                height="24"
                rx="4"
                fill="#120708"
                stroke="#D97706"
                strokeWidth="2"
              />
              <text
                x="95"
                y="30"
                textAnchor="middle"
                fill="#FDE68A"
                fontSize="8.8"
                fontWeight="800"
                letterSpacing="1"
                fontFamily="Georgia, serif"
              >
                DRUNKEN GODDESS
              </text>
            </svg>

            {/* Femme Soule Chibi Cameo inside the portal */}
            <img
              src={femmeSprite}
              alt="Femme Soule"
              draggable={false}
              className="animate-npc-breathe pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 h-[106px] w-[106px] object-contain drop-shadow-[0_4px_14px_rgba(217,119,6,0.55)]"
            />

            {/* Floating mini wine glass emblem */}
            <span className="absolute -right-1 top-10 flex h-8 w-8 items-center justify-center rounded-full border-2 border-amber-400 bg-[#1e0b0d] text-sm shadow-lg">
              🍷
            </span>
          </div>

          <span className="mt-0.5 rounded-full border border-amber-400/50 bg-gradient-to-r from-[#7F1D1D] via-[#451A03] to-[#9F1239] px-3 py-0.5 text-[10px] font-extrabold tracking-wide text-amber-100 shadow-md">
            PANDEMONIUM · REFLUX
          </span>
        </button>

        {/* Anchored Entry Popup */}
        {dialogOpen && (
          <div
            data-testid="pandemonium-portal-dialog"
            role="dialog"
            aria-modal="false"
            className="absolute top-4 right-[calc(100%+14px)] w-[294px] overflow-hidden rounded-2xl border-2 border-amber-500/60 bg-[#14080a]/98 text-amber-50 shadow-[0_22px_54px_rgba(0,0,0,0.88)] backdrop-blur-md"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Brass-Crimson Accent Bar */}
            <div className="h-1.5 w-full bg-gradient-to-r from-amber-500 via-rose-700 to-amber-500" />

            <div className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono-tech text-[9px] font-bold tracking-[0.18em] text-amber-300 uppercase">
                    PANDEMONIUM BAR // DRUNKEN GODDESS REFLUX
                  </p>
                  <h4 className="reflux-font-display mt-0.5 text-sm font-black text-amber-100">
                    {t('Đấu Rượu Địa Ngục · Femme Soule', 'Hell-Bar Shot Trick')}
                  </h4>
                  <p className="mt-0.5 text-[11px] leading-snug text-amber-100/75">
                    {t(
                      '3 ly rượu, 10 lá Drunken Deception, Solo đối đầu Femme Soule hoặc 2v2 / 3v3!',
                      '3 shots, 10 Drunken Deception cards, Solo vs Femme Soule or 2v2 / 3v3!'
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDialogOpen(false)}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-amber-400/35 bg-white/5 text-amber-100 hover:bg-white/15 cursor-pointer"
                  aria-label={t('Đóng', 'Close')}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  data-testid="pandemonium-enter-solo-btn"
                  onClick={() => handleLaunch('solo')}
                  className="w-full h-9 px-3 flex items-center justify-center gap-2 rounded-xl border border-amber-300/45 bg-gradient-to-r from-[#9F1239] via-[#7F1D1D] to-[#B45309] hover:brightness-110 text-xs font-black text-amber-50 shadow-md transition-all cursor-pointer"
                >
                  <Wine className="h-4 w-4 shrink-0" />
                  <span>{t('Chơi Solo (vs Femme Soule)', 'Play Solo (vs Femme Soule)')}</span>
                </button>

                <button
                  type="button"
                  data-testid="pandemonium-enter-lobby-btn"
                  onClick={() => handleLaunch('lobby')}
                  className="w-full h-9 px-3 flex items-center justify-center gap-2 rounded-xl border border-amber-500/50 bg-[#26120f] hover:bg-[#361a15] text-xs font-bold text-amber-200 transition-colors cursor-pointer"
                >
                  <Swords className="h-4 w-4 shrink-0" />
                  <span>{t('Phòng 2v2 / 3v3 (Đấu Đội)', '2v2 / 3v3 Team Lobby')}</span>
                </button>

                <button
                  type="button"
                  data-testid="pandemonium-enter-spectate-btn"
                  onClick={() => handleLaunch('spectate')}
                  className={`w-full h-9 px-3 flex items-center justify-center gap-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    isLive
                      ? 'border-rose-400 bg-rose-900/45 hover:bg-rose-800/60 text-rose-100 shadow-[0_0_16px_rgba(225,29,72,0.35)]'
                      : 'border-amber-500/25 bg-black/35 hover:bg-white/10 text-amber-100/80'
                  }`}
                >
                  <Eye className="h-4 w-4 shrink-0" />
                  <span>
                    {isLive && liveSummary
                      ? t(
                          `Xem trực tiếp (${liveSummary.mode.toUpperCase()} · ${liveSummary.spectatorCount}👁)`,
                          `Watch Live (${liveSummary.mode.toUpperCase()} · ${liveSummary.spectatorCount}👁)`
                        )
                      : t('Xem trực tiếp (Spectate)', 'Watch Live (Spectate)')}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
);

PandemoniumPortal.displayName = 'PandemoniumPortal';
