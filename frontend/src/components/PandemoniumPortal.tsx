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
              ? 'bg-[#2A0618]/95 border-[#F43F5E] text-rose-100 animate-pulse'
              : 'bg-[#12071F]/92 border-violet-400/60 text-violet-100'
          }`}
          data-testid="pandemonium-status-pill"
        >
          {isLive && liveSummary ? (
            <>
              <span className="h-2 w-2 rounded-full bg-[#F43F5E] shadow-[0_0_8px_#F43F5E]" />
              <span>
                LIVE · {liveSummary.mode.toUpperCase()} · {liveSummary.playerCount}P ·{' '}
                {liveSummary.spectatorCount}👁
              </span>
            </>
          ) : (
            <>
              <span className="h-2 w-2 rotate-45 bg-[#F59E0B]" />
              <span>SOLO · 2v2 · 3v3 · SPECTATE</span>
            </>
          )}
        </div>

        {/* Clickable 2.5D Gothic Neon Archway */}
        <button
          type="button"
          data-testid="pandemonium-portal-btn"
          onClick={() => setDialogOpen((v) => !v)}
          className="group relative flex flex-col items-center cursor-pointer focus:outline-none"
          aria-label={t('Cổng Tửu Quán Pandemonium · Reflux', 'Pandemonium Bar Portal · Reflux')}
        >
          {/* Ambient floor glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-3 h-10 w-52 rounded-full blur-md transition-transform duration-300 group-hover:scale-110"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(244,63,94,0.52) 0%, rgba(168,85,247,0.34) 48%, transparent 78%)',
            }}
          />

          {/* Archway SVG + Femme Soule Cameo */}
          <div className="relative h-[182px] w-[190px] transition-transform duration-200 group-hover:scale-[1.04]">
            <svg
              viewBox="0 0 190 182"
              fill="none"
              className="h-full w-full drop-shadow-[0_10px_22px_rgba(126,34,206,0.45)]"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="pand-arch-stone" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#1E102E" />
                  <stop offset="50%" stopColor="#0F0718" />
                  <stop offset="100%" stopColor="#260A1F" />
                </linearGradient>
                <radialGradient id="pand-vortex" cx="50%" cy="55%" r="55%">
                  <stop offset="0%" stopColor="#FB7185" stopOpacity="0.92" />
                  <stop offset="38%" stopColor="#9333EA" stopOpacity="0.88" />
                  <stop offset="76%" stopColor="#1E082D" stopOpacity="0.96" />
                  <stop offset="100%" stopColor="#09030F" stopOpacity="1" />
                </radialGradient>
                <linearGradient id="pand-neon-rim" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#F59E0B" />
                  <stop offset="45%" stopColor="#F43F5E" />
                  <stop offset="100%" stopColor="#A855F7" />
                </linearGradient>
              </defs>

              {/* Base stone plinth */}
              <polygon points="8,176 182,176 172,160 18,160" fill="#1C0C2A" stroke="#F43F5E" strokeWidth="1.5" />
              <rect x="26" y="164" width="138" height="4" fill="#F59E0B" opacity="0.55" />

              {/* Gothic archway outer pillars */}
              <path
                d="M22 162 L22 86 C22 36 56 12 95 12 C134 12 168 36 168 86 L168 162 Z"
                fill="url(#pand-arch-stone)"
                stroke="url(#pand-neon-rim)"
                strokeWidth="3.5"
              />
              {/* Side gothic horns/spires */}
              <polygon points="18,62 6,34 30,48" fill="#2A0B24" stroke="#F43F5E" strokeWidth="1.5" />
              <polygon points="172,62 184,34 160,48" fill="#2A0B24" stroke="#A855F7" strokeWidth="1.5" />

              {/* Inner portal vortex */}
              <path
                d="M40 160 L40 90 C40 50 64 30 95 30 C126 30 150 50 150 90 L150 160 Z"
                fill="url(#pand-vortex)"
                stroke="#FDE68A"
                strokeWidth="1.5"
                strokeDasharray="6 4"
              />

              {/* Swirling rings */}
              <ellipse cx="95" cy="98" rx="42" ry="48" stroke="#FB7185" strokeWidth="1.2" opacity="0.55" />
              <ellipse cx="95" cy="98" rx="28" ry="34" stroke="#E879F9" strokeWidth="1.4" strokeDasharray="5 5" opacity="0.7" />
              <circle cx="62" cy="70" r="2.2" fill="#FDE68A" opacity="0.9" />
              <circle cx="128" cy="84" r="2" fill="#FDA4AF" opacity="0.9" />
              <circle cx="72" cy="128" r="1.8" fill="#C084FC" opacity="0.9" />

              {/* Top marquee banner */}
              <rect
                x="14"
                y="14"
                width="162"
                height="24"
                rx="4"
                fill="#0D0516"
                stroke="#F59E0B"
                strokeWidth="2"
              />
              <text
                x="95"
                y="30"
                textAnchor="middle"
                fill="#FDE68A"
                fontSize="9.5"
                fontWeight="800"
                letterSpacing="1.1"
                fontFamily="ui-monospace, SFMono-Regular, monospace"
              >
                PANDEMONIUM · REFLUX
              </text>
            </svg>

            {/* Femme Soule Chibi Cameo inside the portal */}
            <img
              src={femmeSprite}
              alt="Femme Soule"
              draggable={false}
              className="animate-npc-breathe pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 h-[106px] w-[106px] object-contain drop-shadow-[0_4px_14px_rgba(244,63,94,0.6)]"
            />

            {/* Floating mini wine glass emblem */}
            <span className="absolute -right-1 top-10 flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#F59E0B] bg-[#1E082D] text-sm shadow-lg">
              🍷
            </span>
          </div>

          <span className="mt-0.5 rounded-full bg-gradient-to-r from-[#BE123C] via-[#9333EA] to-[#D97706] px-3 py-0.5 text-[10px] font-extrabold tracking-wide text-white shadow-md">
            {t('Tửu Quán Reflux', 'Reflux Tavern')}
          </span>
        </button>

        {/* Anchored Entry Popup */}
        {dialogOpen && (
          <div
            data-testid="pandemonium-portal-dialog"
            role="dialog"
            aria-modal="false"
            className="absolute bottom-[calc(100%+10px)] left-1/2 -translate-x-1/2 w-[290px] overflow-hidden rounded-2xl border border-rose-500/50 bg-[#12071F]/97 text-white shadow-[0_20px_50px_rgba(9,3,15,0.85)] backdrop-blur-md"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Neon Accent Bar */}
            <div className="h-1.5 w-full bg-gradient-to-r from-[#F59E0B] via-[#F43F5E] to-[#9333EA]" />

            <div className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono-tech text-[9.5px] font-bold tracking-[0.2em] text-amber-300 uppercase">
                    PANDEMONIUM BAR // REFLUX
                  </p>
                  <h4 className="mt-0.5 text-sm font-extrabold text-white">
                    {t('Đấu Rượu Cò Quay Nga', 'Shot Glass Roulette')}
                  </h4>
                  <p className="mt-0.5 text-[11px] leading-snug text-violet-200/80">
                    {t(
                      '3 ly rượu, 10 lá bài gian lận, Solo với Femme Soule hoặc đấu đội 2v2 / 3v3!',
                      '3 shots, 10 deception cards, Solo vs Femme Soule or 2v2 / 3v3 teams!'
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDialogOpen(false)}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white hover:bg-white/20 cursor-pointer"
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
                  className="w-full h-9 px-3 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#E11D48] to-[#9333EA] hover:brightness-110 text-xs font-bold text-white shadow-md transition-all cursor-pointer"
                >
                  <Wine className="h-4 w-4 shrink-0" />
                  <span>{t('Chơi Solo (vs Femme Soule)', 'Play Solo (vs Femme Soule)')}</span>
                </button>

                <button
                  type="button"
                  data-testid="pandemonium-enter-lobby-btn"
                  onClick={() => handleLaunch('lobby')}
                  className="w-full h-9 px-3 flex items-center justify-center gap-2 rounded-xl border border-amber-400/50 bg-[#25103B] hover:bg-[#321550] text-xs font-bold text-amber-200 transition-colors cursor-pointer"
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
                      ? 'border-rose-400 bg-rose-600/30 hover:bg-rose-600/50 text-rose-100 shadow-[0_0_16px_rgba(244,63,94,0.35)]'
                      : 'border-white/20 bg-white/5 hover:bg-white/15 text-slate-200'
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
